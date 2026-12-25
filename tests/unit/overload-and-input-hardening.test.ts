import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  chargedAddress,
  CONSOLE_SOURCE_HEADER,
  signConsoleSource,
} from '../../src/api/console-exchange-source.js';
import { renderAutoForwardPage } from '../../src/api/auto-forward-page.js';
import { sendFrameworkError } from '../../src/api/errors.js';
import { toOriginForm } from '../../src/api/server.js';
import { loadEnvironment } from '../../src/config/environment.js';
import { loadOAuthCredentials } from '../../src/config/oauth-credentials.js';
import { resolveDeveloperIdentifier } from '../../src/developers/developer-identifier.js';
import { containsOnlyDisplayCharacters } from '../../src/developers/display-text.js';
import { createPublicFetch } from '../../src/infrastructure/public-fetch.js';
import { SourceShare, WorkBudgetExceededError } from '../../src/infrastructure/work-budget.js';
import { createLogger } from '../../src/logging/logger.js';
import { MemoryMinecraftCache } from '../../src/mojang/cache.js';
import { HttpMojangClient, MinecraftUnavailableError } from '../../src/mojang/client.js';
import { hashClientSecret } from '../../src/oauth/client-secret.js';
import { createCraftLoginProvider } from '../../src/oauth/provider.js';
import { createSigningKey, createTestAdapter, redirectUri } from './support/oauth-flow-harness.js';

const playerUuid = '123e4567-e89b-42d3-a456-426614174000';

describe('client secret overload', (): void => {
  let server: FastifyInstance | undefined;
  afterEach(async (): Promise<void> => {
    await server?.close();
    server = undefined;
  });

  it('answers 503 to a busy source while other sources are still served', async (): Promise<void> => {
    const provider = createCraftLoginProvider({
      adapter: createTestAdapter({
        victim: {
          application_type: 'web',
          client_id: 'victim',
          client_secret: await hashClientSecret('right-secret'),
          grant_types: ['authorization_code', 'refresh_token'],
          redirect_uris: [redirectUri],
          response_types: ['code'],
          token_endpoint_auth_method: 'client_secret_basic',
        },
      }),
      cookieKeys: ['a'.repeat(32), 'b'.repeat(32)],
      findAccount: () => Promise.resolve(undefined),
      issuer: 'https://login.example',
      jwks: { keys: [createSigningKey()] },
      renderError: (): void => undefined,
      skinSessions: { allowsSkinSession: () => Promise.resolve(false) },
    });
    provider.proxy = true;
    const active = Fastify();
    server = active;
    const handler = provider.callback();
    active.all(
      '/oauth2/*',
      {
        onRequest: async (request, reply) => {
          reply.hijack();
          await handler(request.raw, reply.raw);
        },
      },
      (): void => undefined,
    );
    await active.listen({ host: '127.0.0.1', port: 0 });
    const address = active.server.address();
    if (address === null || typeof address === 'string') throw new Error('Expected a listener');
    const refresh = async (
      source: string,
      secret: string,
    ): Promise<{ error: unknown; status: number }> => {
      const response = await fetch(`http://127.0.0.1:${address.port.toString()}/oauth2/token`, {
        body: 'grant_type=refresh_token&refresh_token=unknown',
        headers: {
          authorization: `Basic ${Buffer.from(`victim:${secret}`).toString('base64')}`,
          'content-type': 'application/x-www-form-urlencoded',
          'x-forwarded-for': source,
          'x-forwarded-proto': 'https',
        },
        method: 'POST',
      });
      const body: unknown = await response.json();
      return {
        error:
          typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined,
        status: response.status,
      };
    };

    const flood = Array.from({ length: 24 }, () => refresh('203.0.113.7', 'wrong-secret'));
    const [results, victim] = await Promise.all([
      Promise.all(flood),
      refresh('198.51.100.9', 'right-secret'),
    ]);

    // invalid_grant means the client authenticated and only the token was unknown.
    expect(victim).toEqual({ error: 'invalid_grant', status: 400 });
    const rejected = results.filter((result): boolean => result.status === 503);
    expect(rejected.length).toBeGreaterThan(0);
    expect(rejected[0]?.error).toBe('temporarily_unavailable');
    expect(new Set(results.map((result): number => result.status))).toEqual(new Set([401, 503]));
  }, 30_000);

  it('releases a source share when its work ends', async (): Promise<void> => {
    const share = new SourceShare(1);
    let finish = (): void => undefined;
    const running = share.run(
      'a',
      () =>
        new Promise<void>((resolve): void => {
          finish = resolve;
        }),
    );
    await expect(share.run('a', () => Promise.resolve())).rejects.toBeInstanceOf(
      WorkBudgetExceededError,
    );
    await expect(share.run('b', () => Promise.resolve('served'))).resolves.toBe('served');
    finish();
    await running;
    await expect(share.run('a', () => Promise.resolve('served'))).resolves.toBe('served');
  });
});

describe('console exchange accounting', (): void => {
  it('charges the visitor only for headers this process signed', (): void => {
    const signed = signConsoleSource('2001:db8::1');
    const request = (header?: string): Parameters<typeof chargedAddress>[0] => ({
      headers: header === undefined ? {} : { [CONSOLE_SOURCE_HEADER]: header },
      ip: '127.0.0.1',
    });
    expect(chargedAddress(request(signed))).toBe('2001:db8::1');
    expect(chargedAddress(request())).toBe('127.0.0.1');
    expect(chargedAddress(request(signed.replace('2001:db8::1', '2001:db8::2')))).toBe('127.0.0.1');
    expect(chargedAddress(request('203.0.113.7'))).toBe('127.0.0.1');
  });
});

describe('request targets and router errors', (): void => {
  it('reduces a full-URL target to its path and query', (): void => {
    expect(toOriginForm({ url: 'https://evil.example/oauth2/userinfo?x=1' })).toBe(
      '/oauth2/userinfo?x=1',
    );
    expect(toOriginForm({ url: '/oauth2/jwks?next=https://a.example' })).toBe(
      '/oauth2/jwks?next=https://a.example',
    );
    expect(toOriginForm({ url: '*' })).toBe('/');
  });

  it('answers an undecodable URL with the shared envelope and without echoing it', async (): Promise<void> => {
    const server = Fastify({ frameworkErrors: sendFrameworkError });
    server.get('/x/:id', (): string => 'ok');
    const response = await server.inject({ method: 'GET', url: '/x/%zz' });
    await server.close();

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'bad_request' } });
    expect(response.body).not.toContain('%zz');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('never forwards to a backslash host', (): void => {
    expect(renderAutoForwardPage('/\\evil.example')).not.toContain('evil.example');
    expect(renderAutoForwardPage('/oauth2/authorize/abc')).toContain('/oauth2/authorize/abc');
  });
});

describe('configuration', (): void => {
  it('refuses the public development cookie keys on a real host name', (): void => {
    expect((): void => {
      loadOAuthCredentials({ OIDC_ISSUER: 'https://login.example' }, 'development');
    }).toThrow('OIDC_COOKIE_KEYS');
    expect(
      loadOAuthCredentials({ OIDC_ISSUER: 'http://localhost:3000' }, 'development').cookieKeys,
    ).toHaveLength(2);
  });

  it('treats an omitted Redis port as 6379 when it checks for separate servers', (): void => {
    const production = {
      CACHE_REDIS_URL: 'redis://redis:6379',
      DATABASE_URL: 'postgresql://craftlogin:secret@postgres/craftlogin',
      NODE_ENV: 'production',
      OIDC_ISSUER: 'https://login.example',
      REDIS_URL: 'redis://redis',
    };
    expect((): void => {
      loadEnvironment(production);
    }).toThrow('separate Redis server');
    expect(loadEnvironment({ ...production, CACHE_REDIS_URL: 'redis://redis:6380' })).toBeDefined();
  });
});

describe('display text and logs', (): void => {
  it('rejects invisible and reordering characters', (): void => {
    expect(containsOnlyDisplayCharacters('Mapa světa 🗺')).toBe(true);
    for (const hidden of ['\u200b', '\u202e', '\u2066', '\ufeff']) {
      expect(containsOnlyDisplayCharacters(`Developer${hidden} Console`)).toBe(false);
    }
  });

  it('redacts the raw packet of HTTP parser errors', (): void => {
    let output = '';
    const logger = createLogger('trace', {
      write: (line: string): void => {
        output += line;
      },
    });
    const error = Object.assign(new Error('Parse Error'), { rawPacket: 'cookie: secret-session' });
    logger.trace({ err: error }, 'client error');
    expect(output).not.toContain('secret-session');
  });
});

describe('upstream isolation', (): void => {
  it('caps requests per minute for each origin', async (): Promise<void> => {
    let calls = 0;
    const limited = createPublicFetch(
      () => {
        calls += 1;
        return Promise.resolve(new Response('ok'));
      },
      { requestsPerMinute: 2 },
    );
    await limited('https://a.example/1');
    await limited('https://a.example/2');
    await expect(limited('https://a.example/3')).rejects.toBeInstanceOf(WorkBudgetExceededError);
    await expect(limited('https://b.example/1')).resolves.toBeDefined();
    expect(calls).toBe(3);
  });

  it('does not blame the upstream for a deadline spent in the queue', async (): Promise<void> => {
    const publicFetch = createPublicFetch((_input, init) =>
      init?.signal?.aborted === true
        ? Promise.reject(new DOMException('Aborted', 'AbortError'))
        : Promise.resolve(new Response('ok')),
    );
    await expect(
      publicFetch('https://a.example/1', { signal: AbortSignal.abort() }),
    ).rejects.toThrow('Aborted');
    await expect(publicFetch('https://a.example/2')).resolves.toBeDefined();
  });

  it('rejects a Mojang profile that is not the requested one', async (): Promise<void> => {
    const client = new HttpMojangClient({
      cache: new MemoryMinecraftCache(),
      fetch: (): Promise<Response> =>
        Promise.resolve(
          Response.json({ id: 'ffffffffffff4fff8fffffffffffffff', name: 'SomeoneElse' }),
        ),
    });
    await expect(client.findProfileById(playerUuid)).rejects.toBeInstanceOf(
      MinecraftUnavailableError,
    );
  });

  it('replaces a cached name with the one a fresh lookup returned', async (): Promise<void> => {
    let name = 'OldName';
    const client = new HttpMojangClient({
      cache: new MemoryMinecraftCache(),
      fetch: (): Promise<Response> =>
        Promise.resolve(Response.json({ id: playerUuid.replaceAll('-', ''), name })),
    });
    await client.findProfileById(playerUuid);
    name = 'NewName';
    await client.findFreshProfileById(playerUuid);
    await expect(client.findProfileById(playerUuid)).resolves.toMatchObject({
      username: 'NewName',
    });
  });

  it('resolves an access grant by name without the cache', async (): Promise<void> => {
    await expect(
      resolveDeveloperIdentifier('Renamed', {
        findFreshProfileByName: () => Promise.resolve({ username: 'Renamed', uuid: playerUuid }),
        findProfileById: () => Promise.resolve(undefined),
        findProfileByName: () => Promise.resolve({ username: 'Renamed', uuid: 'previous-holder' }),
      }),
    ).resolves.toEqual({ username: 'Renamed', uuid: playerUuid });
  });
});
