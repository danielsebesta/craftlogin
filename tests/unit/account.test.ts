import { createHash, createHmac } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  accountDeleteToken,
  accountRevokeToken,
  OIDC_INTERACTION_COOKIE,
  OIDC_INTERACTION_SIGNATURE_COOKIE,
  OIDC_RESUME_COOKIE,
  OIDC_RESUME_SIGNATURE_COOKIE,
  OIDC_SESSION_COOKIE,
  OIDC_SESSION_SIGNATURE_COOKIE,
  revokeTokenMatches,
  signSessionCookieValue,
  verifiedSessionId,
} from '../../src/api/account-session.js';
import { CONSOLE_SOURCE_HEADER } from '../../src/api/console-exchange-source.js';
import type { CurrentUser } from '../../src/api/current-user.js';
import { ACCOUNT_OAUTH_COOKIE } from '../../src/api/developer-cookies.js';
import {
  accountCallbackRateLimit,
  accountRevokeRateLimit,
  accountSignInRateLimit,
} from '../../src/api/rate-limit.js';
import { createApiServer } from '../../src/api/server.js';
import { ACCOUNT_CLIENT_ID, CONSOLE_CLIENT_ID } from '../../src/developers/console-client.js';
import type {
  AccountDeletionPreview,
  DeletedAccount,
} from '../../src/developers/developer-repository.js';
import { english } from '../../src/locales/en.js';
import { createLogger } from '../../src/logging/logger.js';
import {
  MINECRAFT_ONLINE_MODE_ACR,
  MINECRAFT_PROFILE_SKIN_ACR,
} from '../../src/oauth/constants.js';

const cookieKeys = ['a'.repeat(32), 'b'.repeat(32)];
const signingKey = cookieKeys[0] ?? 'key';
const accountUuid = '123e4567-e89b-42d3-a456-426614174000';
const sessionId = 'op-session-uid-1';
const clientId = `cl_${'c'.repeat(32)}`;
const otherClientId = `cl_${'d'.repeat(32)}`;

function digest(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** The exact Redis surface the OIDC adapters use; grant revokes are recorded. */
class FakeRedis {
  public readonly entries = new Map<string, string>();
  /** A write whose key contains this text fails, as during an outage. */
  public failingKey: string | undefined;
  public readonly grantRevokes: string[] = [];

  public eval(...args: readonly unknown[]): Promise<unknown> {
    const keyCount = typeof args[1] === 'number' ? args[1] : 0;
    const keys = args.slice(2, 2 + keyCount).map(String);
    const { failingKey } = this;
    if (failingKey !== undefined && keys.some((key): boolean => key.includes(failingKey))) {
      return Promise.reject(new Error('connect ECONNREFUSED redis-internal:6379'));
    }
    this.grantRevokes.push(...keys);
    for (const key of keys) {
      if (String(args[0]).startsWith("redis.call('SET'")) this.entries.set(key, '1');
      else this.entries.delete(key);
    }
    return Promise.resolve(1);
  }

  public get(key: unknown): Promise<string | null> {
    return Promise.resolve(this.entries.get(String(key)) ?? null);
  }

  // The signed session cookie carries the session's adapter record id (jti);
  // Session.get resolves it through adapter.find(), so the artifact is keyed
  // directly by that id — matching RedisOidcAdapter.artifactKey.
  public seedSession(jti: string, payload: Record<string, unknown>): void {
    const artifactKey = `craftlogin:oidc:artifact:Session:${digest(jti)}`;
    this.entries.set(
      artifactKey,
      JSON.stringify({
        grantKey: null,
        indexValue: null,
        payload,
        uidKey: null,
        userCodeKey: null,
      }),
    );
  }
}

interface StoredTokenRow {
  readonly adapterPayload: Record<string, unknown>;
  readonly app: {
    iconHash: string | null;
    name: string;
    owner: { blockedAt: Date | null } | null;
    verifiedAt: Date | null;
  };
  readonly clientId: string;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly grantIdHash: string;
  readonly userUuid: string;
}

interface FindManyCall {
  readonly where: {
    readonly clientId: { readonly not: string };
    readonly expiresAt: { readonly gt: Date };
    readonly revokedAt: null;
    readonly userUuid: string;
  };
}

interface UpdateManyCall {
  readonly where: {
    readonly clientId?: string;
    readonly revokedAt: null;
    readonly userUuid: string;
  };
  readonly data: { readonly revokedAt: Date };
}

class FakeTokenStore {
  public readonly updateManyCalls: UpdateManyCall[] = [];
  public readonly findManyCalls: FindManyCall[] = [];
  public readonly rows: StoredTokenRow[] = [];

  public findMany(query: FindManyCall): Promise<readonly StoredTokenRow[]> {
    this.findManyCalls.push(query);
    const { where } = query;
    return Promise.resolve(
      this.rows.filter(
        (row): boolean =>
          row.userUuid === where.userUuid &&
          row.revokedAt === null &&
          row.expiresAt > where.expiresAt.gt &&
          row.clientId !== where.clientId.not,
      ),
    );
  }

  public updateMany(query: UpdateManyCall): Promise<{ count: number }> {
    this.updateManyCalls.push(query);
    let count = 0;
    this.rows.splice(
      0,
      this.rows.length,
      ...this.rows.map((row): StoredTokenRow => {
        if (
          row.userUuid === query.where.userUuid &&
          row.revokedAt === null &&
          (query.where.clientId === undefined || row.clientId === query.where.clientId)
        ) {
          count += 1;
          return { ...row, revokedAt: query.data.revokedAt };
        }
        return row;
      }),
    );
    return Promise.resolve({ count });
  }
}

/** The two stores that account deletion asks, with their calls in order. */
class FakeAccountDeletion {
  public readonly calls: string[] = [];
  /** How many calls of `deleteAccount` fail before one works. */
  public failures = 0;
  /** The same for ending the console sessions. */
  public sessionFailures = 0;
  public preview: AccountDeletionPreview = { deletedApps: 0, keptApps: 0 };
  public result: DeletedAccount = { deletedApps: [] };

  public deleteAccount(uuid: string): Promise<DeletedAccount> {
    this.calls.push(`delete ${uuid}`);
    if (this.failures > 0) {
      this.failures -= 1;
      return Promise.reject(new Error('connect ECONNREFUSED postgres-internal:5432'));
    }
    return Promise.resolve(this.result);
  }

  public endConsoleSessions(uuid: string): Promise<void> {
    if (this.sessionFailures > 0) {
      this.sessionFailures -= 1;
      return Promise.reject(new Error('connect ECONNREFUSED redis-internal:6379'));
    }
    this.calls.push(`end console sessions ${uuid}`);
    return Promise.resolve();
  }
}

function tokenRow(overrides: Partial<StoredTokenRow> = {}): StoredTokenRow {
  return {
    adapterPayload: { grantId: 'grant-one', iat: 1_757_000_000, scope: 'openid offline_access' },
    app: {
      iconHash: 'f'.repeat(64),
      name: 'Local map client',
      owner: { blockedAt: null },
      verifiedAt: new Date('2026-09-01T00:00:00Z'),
    },
    clientId,
    expiresAt: new Date(Date.now() + 3_600_000),
    revokedAt: null,
    grantIdHash: 'a'.repeat(64),
    userUuid: accountUuid,
    ...overrides,
  };
}

// Independent reimplementation of the keygrip signature (sha1 over the full
// "name=value" pair, matching koa/cookies) so the tests do not simply
// round-trip the implementation under test.
function sessionCookies(uid: string, key: string): Record<string, string> {
  const signature = createHmac('sha1', key)
    .update(`${OIDC_SESSION_COOKIE}=${uid}`, 'utf8')
    .digest('base64')
    .replaceAll('/', '_')
    .replaceAll('+', '-')
    .replace(/=+$/u, '');
  return {
    [OIDC_SESSION_COOKIE]: uid,
    [OIDC_SESSION_SIGNATURE_COOKIE]: signature,
  };
}

describe('account session cookie', (): void => {
  it('computes the exact keygrip signature a koa client would send', (): void => {
    // Pinned to the output of `new Keygrip([key]).sign('__Host-craftlogin_session=session-uid')`
    // — keygrip signs the whole "name=value" pair with HMAC-SHA1, base64url.
    const signature = signSessionCookieValue('session-uid', signingKey);
    expect(signature).toBe('fu2oWSAsFJsgydP5X6YAmzxhjBw');
    expect(signature).toMatch(/^[A-Za-z0-9_-]{27}$/u);
  });

  it('accepts a cookie signed by any configured rotation key', (): void => {
    for (const key of cookieKeys) {
      const request = { cookies: sessionCookies(sessionId, key) };
      expect(verifiedSessionId(request, cookieKeys)).toBe(sessionId);
    }
  });

  it('rejects a signature from an unknown key and missing cookies', (): void => {
    const forged = { cookies: sessionCookies(sessionId, 'not-a-configured-key') };
    expect(verifiedSessionId(forged, cookieKeys)).toBeUndefined();
    expect(verifiedSessionId({ cookies: {} }, cookieKeys)).toBeUndefined();
    expect(
      verifiedSessionId({ cookies: { [OIDC_SESSION_COOKIE]: sessionId } }, cookieKeys),
    ).toBeUndefined();
    expect(
      verifiedSessionId(
        { cookies: { [OIDC_SESSION_SIGNATURE_COOKIE]: 'x'.repeat(43) } },
        cookieKeys,
      ),
    ).toBeUndefined();
  });

  it('rejects a signature for a different cookie value', (): void => {
    const signed = sessionCookies(sessionId, signingKey);
    const tampered = {
      cookies: { ...signed, [OIDC_SESSION_COOKIE]: 'different-uid' },
    };
    expect(verifiedSessionId(tampered, cookieKeys)).toBeUndefined();
  });
});

describe('revoke token', (): void => {
  it('is bound to the session uid and client and compares in constant time', (): void => {
    const token = accountRevokeToken(signingKey, 'session-a', 'cl_client-a');
    expect(token).toMatch(/^[0-9a-f]{64}$/u);
    expect(
      revokeTokenMatches(token, accountRevokeToken(signingKey, 'session-a', 'cl_client-a')),
    ).toBe(true);
    expect(
      revokeTokenMatches(token, accountRevokeToken(signingKey, 'session-b', 'cl_client-a')),
    ).toBe(false);
    expect(
      revokeTokenMatches(token, accountRevokeToken(signingKey, 'session-a', 'cl_client-b')),
    ).toBe(false);
    expect(revokeTokenMatches(token, token.slice(0, -1))).toBe(false);
  });
});

describe('account page', (): void => {
  const servers: FastifyInstance[] = [];

  afterEach(async (): Promise<void> => {
    await Promise.all(
      servers.splice(0).map(async (server): Promise<void> => {
        await server.close();
      }),
    );
  });

  it('offers a sign-in when there is no session cookie', async (): Promise<void> => {
    const server = await buildServer(servers);
    const response = await server.inject({ method: 'GET', url: '/account' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    expect(response.body).toContain(english.account.signIn.heading);
    expect(response.body).toMatch(/<a class="button" href="\/account\/login">/u);
    expect(response.body).toContain(english.account.signIn.action);
    expect(response.body).not.toContain(english.account.signIn.failed);
    expect(response.body).not.toContain(english.account.connectedHeading);
  });

  it('shows the sign-in prompt for missing, malformed, or expired session state', async (): Promise<void> => {
    const redis = new FakeRedis();
    const server = await buildServer(servers, { redis });

    const unsigned = await server.inject({
      cookies: { [OIDC_SESSION_COOKIE]: sessionId },
      method: 'GET',
      url: '/account',
    });
    expect(unsigned.statusCode).toBe(200);
    expect(unsigned.body).toContain(english.account.signIn.heading);

    const forged = await server.inject({
      cookies: sessionCookies(sessionId, 'not-a-configured-key'),
      method: 'GET',
      url: '/account',
    });
    expect(forged.body).toContain(english.account.signIn.heading);

    // Valid signature but no Redis record: the session expired server-side.
    const expired = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account',
    });
    expect(expired.body).toContain(english.account.signIn.heading);

    // A record that does not satisfy the session payload shape.
    redis.seedSession('weird-session', { kind: 'Session' });
    const malformed = await server.inject({
      cookies: sessionCookies('weird-session', signingKey),
      method: 'GET',
      url: '/account',
    });
    expect(malformed.body).toContain(english.account.signIn.heading);
  });

  it.each([MINECRAFT_PROFILE_SKIN_ACR, undefined])(
    'gives a session verified with %s no access to the account',
    async (acr): Promise<void> => {
      const redis = new FakeRedis();
      redis.seedSession(sessionId, {
        accountId: accountUuid,
        ...(acr === undefined ? {} : { acr }),
        iat: Math.floor(Date.now() / 1000) - 60,
        kind: 'Session',
      });
      const tokens = new FakeTokenStore();
      tokens.rows.push(tokenRow());
      const server = await buildServer(servers, { redis, tokens });
      const cookies = sessionCookies(sessionId, signingKey);

      const page = await server.inject({ cookies, method: 'GET', url: '/account' });
      expect(page.body).toContain(english.account.signIn.heading);
      expect(page.body).not.toContain('Local map client');

      // Correctly signed tokens: only the sign-in method is refused.
      for (const [url, payload] of [
        ['/account/delete', { token: accountDeleteToken(signingKey, sessionId) }],
        [
          '/account/revoke',
          { client: clientId, token: accountRevokeToken(signingKey, sessionId, clientId) },
        ],
      ] as const) {
        const response = await server.inject({
          cookies,
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          method: 'POST',
          payload: new URLSearchParams(payload).toString(),
          url,
        });
        expect(response.headers.location).toBe('/account');
      }
      expect(tokens.updateManyCalls).toEqual([]);
    },
  );

  it('renders the Minecraft identity and connected apps grouped by client', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const tokens = new FakeTokenStore();
    tokens.rows.push(
      tokenRow(),
      tokenRow({
        adapterPayload: { grantId: 'grant-two', iat: 1_757_100_000, scope: 'openid profile' },
        grantIdHash: 'b'.repeat(64),
      }),
      tokenRow({
        adapterPayload: { grantId: 'grant-three', iat: 1_757_200_000, scope: 'openid' },
        app: { iconHash: null, name: 'Other app', owner: null, verifiedAt: null },
        clientId: otherClientId,
        expiresAt: new Date(Date.now() + 7_200_000),
        grantIdHash: 'c'.repeat(64),
      }),
      // The sign-in of this page itself is not a connected application.
      tokenRow({
        app: { iconHash: null, name: 'Own sign-in client', owner: null, verifiedAt: new Date() },
        clientId: ACCOUNT_CLIENT_ID,
        grantIdHash: '8'.repeat(64),
      }),
      // Expired and revoked rows never surface.
      tokenRow({
        clientId: `cl_${'e'.repeat(32)}`,
        expiresAt: new Date(Date.now() - 1_000),
        grantIdHash: 'd'.repeat(64),
      }),
      tokenRow({
        clientId: `cl_${'f'.repeat(32)}`,
        revokedAt: new Date(),
        grantIdHash: 'e'.repeat(64),
      }),
      // Another user's rows are invisible.
      tokenRow({
        app: { iconHash: null, name: 'Hidden app', owner: null, verifiedAt: null },
        clientId: `cl_${'0'.repeat(32)}`,
        grantIdHash: '9'.repeat(64),
        userUuid: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      }),
    );
    const server = await buildServer(servers, { redis, tokens });

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account',
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(english.account.heading);
    expect(response.body).toContain('VerifiedPlayer');
    expect(response.body).toContain(`<code>${accountUuid}</code>`);
    expect(response.body).toContain(`/api/avatars/${accountUuid}/face?size=64`);
    expect(response.body).toContain(english.account.connectedHeading);
    expect(response.body).toContain('Local map client');
    expect(response.body).toContain('Other app');
    expect(response.body).not.toContain('Hidden app');
    expect(response.body).toContain('verification-badge-verified');
    expect(response.body).toContain(`/api/apps/${clientId}/icon?v=${'f'.repeat(64)}`);
    expect(response.body).not.toContain(`/api/apps/${otherClientId}/icon`);
    expect(response.body).not.toContain('Own sign-in client');
    // Two token rows for the first client collapse into one row.
    expect(response.body.match(/<h3 class="row-list-title">/g)).toHaveLength(2);
    expect(response.body).toContain(english.account.activeSignIns(2));
    // Permissions are words, and the scopes of both rows are listed once.
    expect(response.body).toContain(
      '<span>Minecraft UUID</span><span>Username and avatar</span><span>Stays connected after you sign out</span>',
    );
    expect(response.body).not.toContain('offline_access');
    expect(response.body).toContain('aria-current="page"');
    expect(response.body).toContain('href="/oauth2/logout"');
    // Every row carries its own revoke form bound to this session.
    expect(response.body).toContain('action="/account/revoke"');
    expect(response.body).toContain(`name="client" value="${clientId}"`);
    expect(response.body).toContain(`name="client" value="${otherClientId}"`);
    expect(response.body).toMatch(/name="token" value="[0-9a-f]{64}"/u);
    // Earliest iat of the group wins.
    const [, connected] = /Connected (<time [^>]+>[^<]+<\/time>)/u.exec(response.body) ?? [];
    expect(connected).toContain(`datetime="${new Date(1_757_000_000 * 1_000).toISOString()}"`);
    expect(connected).toMatch(/>4 Sept? 2025</u);
  });

  it('renders an empty state when nothing stays signed in', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const server = await buildServer(servers, { redis, tokens: new FakeTokenStore() });

    const response = await server.inject({
      // Signed under the rotated key: cookie-key rotation keeps sessions valid.
      cookies: sessionCookies(sessionId, cookieKeys[1] ?? 'key'),
      method: 'GET',
      url: '/account',
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(english.account.connectedEmpty);
    expect(response.body).not.toContain(english.account.connectedLead);
    expect(response.body).not.toContain('action="/account/revoke"');
  });

  it('shows a monogram for an application that a block has stopped', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const tokens = new FakeTokenStore();
    const app = {
      iconHash: 'f'.repeat(64),
      name: 'Stopped app',
      owner: { blockedAt: new Date() },
      verifiedAt: null,
    };
    tokens.rows.push(
      tokenRow({ app }),
      // A block never stops a first-party client.
      tokenRow({ app, clientId: CONSOLE_CLIENT_ID, grantIdHash: 'b'.repeat(64) }),
    );
    const server = await buildServer(servers, { redis, tokens });

    const { body } = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account',
    });

    expect(body).not.toContain(`/api/apps/${clientId}/icon`);
    expect(body).toContain('app-tile-monogram" aria-hidden="true">S</span>');
    expect(body).toContain(`/api/apps/${CONSOLE_CLIENT_ID}/icon?v=`);
  });

  it('escapes application names', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const tokens = new FakeTokenStore();
    tokens.rows.push(
      tokenRow({
        app: { iconHash: null, name: '<script>alert(1)</script>', owner: null, verifiedAt: null },
      }),
    );
    const server = await buildServer(servers, { redis, tokens });

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account',
    });

    expect(response.body).not.toContain('<script>alert(1)</script>');
    expect(response.body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('still shows the UUID when the user record is missing', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const server = await buildServer(servers, { redis, user: 'missing' });

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account',
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(`<code>${accountUuid}</code>`);
    expect(response.body).not.toContain('account-identity-name');
  });

  it('shows the revoked notice after a redirect', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const server = await buildServer(servers, { redis, tokens: new FakeTokenStore() });

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account?revoked=1',
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(english.account.notices.revoked);
    expect(response.body).not.toContain(english.account.notices.stale);
  });

  it('explains a form that belonged to an earlier session', async (): Promise<void> => {
    const server = await buildServer(servers, { redis: signedInRedis() });

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account?stale=1',
    });

    expect(response.body).toContain(
      `<p class="notice" role="status">${english.account.notices.stale}</p>`,
    );
  });
});

describe('account sign-in', (): void => {
  const servers: FastifyInstance[] = [];

  afterEach(async (): Promise<void> => {
    await Promise.all(
      servers.splice(0).map(async (server): Promise<void> => {
        await server.close();
      }),
    );
  });

  interface ExchangeRequest {
    readonly body: string;
    readonly source: string | null;
    readonly url: string;
  }

  interface ExchangeStub {
    readonly fetchImplementation: typeof fetch;
    readonly requests: ExchangeRequest[];
  }

  /** Answers the token and userinfo calls the callback makes over loopback. */
  function exchangeStub(
    claims: { readonly amr?: readonly string[]; readonly sub?: string } = {},
    tokenStatus = 200,
  ): ExchangeStub {
    const requests: ExchangeRequest[] = [];
    const idToken = `header.${Buffer.from(
      JSON.stringify({ amr: ['minecraft_online_mode'], sub: accountUuid, ...claims }),
    ).toString('base64url')}.signature`;
    return {
      fetchImplementation: (input, init): Promise<Response> => {
        const url = input instanceof Request ? input.url : input.toString();
        requests.push({
          body: typeof init?.body === 'string' ? init.body : '',
          source: new Headers(init?.headers).get(CONSOLE_SOURCE_HEADER),
          url,
        });
        return Promise.resolve(
          url.endsWith('/oauth2/token')
            ? Response.json(
                { access_token: 'account-access-token', id_token: idToken },
                { status: tokenStatus },
              )
            : Response.json({ sub: accountUuid }),
        );
      },
      requests,
    };
  }

  async function startSignIn(
    server: FastifyInstance,
    path = '/account/login',
  ): Promise<{ readonly authorize: URL; readonly cookies: Record<string, string> }> {
    const response = await server.inject({ method: 'GET', url: path });
    expect(response.statusCode).toBe(303);
    return {
      authorize: new URL(response.headers.location ?? ''),
      cookies: Object.fromEntries(
        response.cookies.map(({ name, value }): [string, string] => [name, value]),
      ),
    };
  }

  function callbackUrl(path: string, state: string | null, extra = ''): string {
    return `${path}?code=authorization-code&state=${state ?? ''}${extra}`;
  }

  it('starts a standard authorization request for the account client', async (): Promise<void> => {
    const server = await buildServer(servers);

    const response = await server.inject({ method: 'GET', url: '/account/login' });

    expect(response.headers['cache-control']).toBe('no-store');
    const authorize = new URL(response.headers.location ?? '');
    expect(authorize.origin + authorize.pathname).toBe('https://craftlogin.com/oauth2/authorize');
    expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
      client_id: ACCOUNT_CLIENT_ID,
      code_challenge_method: 'S256',
      redirect_uri: 'https://craftlogin.com/account/callback',
      response_type: 'code',
      scope: 'openid profile',
    });
    const acrValues = authorize.searchParams.get('acr_values');
    expect(acrValues).toContain(MINECRAFT_ONLINE_MODE_ACR);
    expect(acrValues).not.toContain(MINECRAFT_PROFILE_SKIN_ACR);
    expect(response.cookies).toEqual([
      expect.objectContaining({
        httpOnly: true,
        name: ACCOUNT_OAUTH_COOKIE,
        path: '/account',
        sameSite: 'Lax',
        secure: true,
      }),
    ]);
    // The verifier stays in the cookie; the browser's address bar never sees it.
    const [, verifier] = /"verifier":"([^"]+)"/u.exec(response.cookies[0]?.value ?? '') ?? [];
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(response.headers.location).not.toContain(verifier);
  });

  it('sends a signed-in player to the account without a prompt', async (): Promise<void> => {
    const server = await buildServer(servers, { redis: signedInRedis() });

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account/login',
    });

    expect(response.headers.location).toBe('/account');
    expect(response.cookies).toEqual([]);
  });

  it('asks a skin session to verify again', async (): Promise<void> => {
    const server = await buildServer(servers, {
      redis: signedInRedis({ acr: MINECRAFT_PROFILE_SKIN_ACR }),
    });

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account/login',
    });

    expect(response.headers.location).toContain('/oauth2/authorize?');
  });

  it('redeems the code once and keeps nothing from the answer', async (): Promise<void> => {
    const exchange = exchangeStub();
    const server = await buildServer(servers, {
      fetchImplementation: exchange.fetchImplementation,
    });
    const { authorize, cookies } = await startSignIn(server);
    const url = callbackUrl('/account/callback', authorize.searchParams.get('state'));

    const response = await server.inject({
      cookies,
      method: 'GET',
      remoteAddress: '203.0.113.7',
      url,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/account');
    expect(response.headers['cache-control']).toBe('no-store');
    // The exchange is charged to the visitor, not to loopback.
    expect(exchange.requests.map((request) => request.source)).toEqual([
      expect.stringMatching(/^203\.0\.113\.7 /u),
      expect.stringMatching(/^203\.0\.113\.7 /u),
    ]);
    expect(exchange.requests.map((request) => request.url)).toEqual([
      'http://127.0.0.1:3000/oauth2/token',
      'http://127.0.0.1:3000/oauth2/userinfo',
    ]);
    const body = new URLSearchParams(exchange.requests[0]?.body);
    expect(body.get('client_id')).toBe(ACCOUNT_CLIENT_ID);
    expect(body.get('redirect_uri')).toBe('https://craftlogin.com/account/callback');
    expect(
      createHash('sha256')
        .update(body.get('code_verifier') ?? '', 'utf8')
        .digest('base64url'),
    ).toBe(authorize.searchParams.get('code_challenge'));
    // The only cookie is the used transaction, which is cleared.
    expect(response.cookies).toEqual([
      expect.objectContaining({ name: ACCOUNT_OAUTH_COOKIE, path: '/account', value: '' }),
    ]);

    const replay = await server.inject({ method: 'GET', url });
    expect(replay.headers.location).toBe('/account?signin=failed');
    expect(exchange.requests).toHaveLength(2);
  });

  it('rejects callbacks that do not belong to this browser and flow', async (): Promise<void> => {
    const exchange = exchangeStub();
    const server = await buildServer(servers, {
      fetchImplementation: exchange.fetchImplementation,
    });
    const { authorize, cookies } = await startSignIn(server);
    const state = authorize.searchParams.get('state');
    const attacker = await startSignIn(server);
    const attackerState = attacker.authorize.searchParams.get('state');
    const consoleFlow = await startSignIn(server, '/developers/login');
    const consoleState = consoleFlow.authorize.searchParams.get('state');
    const transaction = cookies[ACCOUNT_OAUTH_COOKIE] ?? '';

    for (const [name, url, sent] of [
      ['no transaction cookie', callbackUrl('/account/callback', state), {}],
      ['the state of another browser', callbackUrl('/account/callback', attackerState), cookies],
      ['no state', '/account/callback?code=authorization-code', cookies],
      ['no code', `/account/callback?state=${state ?? ''}`, cookies],
      [
        'another issuer',
        callbackUrl('/account/callback', state, '&iss=https://evil.example'),
        cookies,
      ],
      ['an error', `/account/callback?error=access_denied&state=${state ?? ''}`, cookies],
      [
        'a changed cookie',
        callbackUrl('/account/callback', state),
        { [ACCOUNT_OAUTH_COOKIE]: transaction.replace('state', 'State') },
      ],
      [
        'the console transaction',
        callbackUrl('/account/callback', consoleState),
        consoleFlow.cookies,
      ],
    ] as const) {
      const response = await server.inject({ cookies: sent, method: 'GET', url });
      expect(response.statusCode, name).toBe(303);
      expect(response.headers.location, name).toBe('/account?signin=failed');
    }
    // The console refuses the account transaction in the same way.
    const mixedUp = await server.inject({
      cookies,
      method: 'GET',
      url: callbackUrl('/developers/callback', state),
    });
    expect(mixedUp.statusCode).toBe(403);
    expect(mixedUp.body).toContain(english.developer.signInFailed.heading);
    expect(exchange.requests).toEqual([]);
  });

  it.each([
    ['a skin sign-in', exchangeStub({ amr: ['minecraft_profile_skin'] })],
    ['another subject', exchangeStub({ sub: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' })],
    ['a refused exchange', exchangeStub({}, 400)],
  ])('stops at a page after %s instead of trying again', async (_name, exchange): Promise<void> => {
    const server = await buildServer(servers, {
      fetchImplementation: exchange.fetchImplementation,
    });
    const { authorize, cookies } = await startSignIn(server);

    const response = await server.inject({
      cookies,
      method: 'GET',
      url: callbackUrl('/account/callback', authorize.searchParams.get('state')),
    });

    expect(response.headers.location).toBe('/account?signin=failed');
    const page = await server.inject({ method: 'GET', url: '/account?signin=failed' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(english.account.signIn.failed);
    expect(page.body).toContain('href="/account/login"');
  });

  it('limits sign-in starts and callbacks separately', async (): Promise<void> => {
    const server = await buildServer(servers);

    for (const [url, limit] of [
      ['/account/callback', accountCallbackRateLimit.max],
      ['/account/login', accountSignInRateLimit.max],
    ] as const) {
      for (let index = 0; index < limit; index += 1) {
        expect((await server.inject({ method: 'GET', url })).statusCode).toBe(303);
      }
      expect((await server.inject({ method: 'GET', url })).statusCode).toBe(429);
    }
  });
});

describe('account revoke', (): void => {
  const servers: FastifyInstance[] = [];

  afterEach(async (): Promise<void> => {
    await Promise.all(
      servers.splice(0).map(async (server): Promise<void> => {
        await server.close();
      }),
    );
  });

  it('redirects to the account page when the session is gone', async (): Promise<void> => {
    const tokens = new FakeTokenStore();
    const server = await buildServer(servers, { tokens });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `client=${clientId}&token=${'0'.repeat(64)}`,
      url: '/account/revoke',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/account');
    expect(tokens.updateManyCalls).toHaveLength(0);
  });

  it('sends a token that does not match this session and client back to the page', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const tokens = new FakeTokenStore();
    tokens.rows.push(tokenRow());
    const server = await buildServer(servers, { redis, tokens });
    const cookies = sessionCookies(sessionId, signingKey);

    for (const candidate of [
      '0'.repeat(64),
      accountRevokeToken(signingKey, 'other-session', clientId),
      accountRevokeToken(signingKey, sessionId, otherClientId),
    ]) {
      const response = await server.inject({
        cookies,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        method: 'POST',
        payload: `client=${clientId}&token=${candidate}`,
        url: '/account/revoke',
      });
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe('/account?stale=1');
    }
    expect(tokens.updateManyCalls).toHaveLength(0);
    expect(tokens.rows).toMatchObject([{ revokedAt: null }]);
  });

  it('rejects malformed bodies before touching storage', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const tokens = new FakeTokenStore();
    tokens.rows.push(tokenRow());
    const server = await buildServer(servers, { redis, tokens });

    for (const payload of [
      `client=not-a-client&token=${'0'.repeat(64)}`,
      `client=${clientId}&token=not-hex`,
      `client=${clientId}`,
    ]) {
      const response = await server.inject({
        cookies: sessionCookies(sessionId, signingKey),
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        method: 'POST',
        payload,
        url: '/account/revoke',
      });
      expect(response.statusCode).toBe(400);
    }
    expect(tokens.updateManyCalls).toHaveLength(0);
  });

  it('removes every active session for the selected client and revokes its grants', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const tokens = new FakeTokenStore();
    tokens.rows.push(
      tokenRow(),
      tokenRow({ adapterPayload: { grantId: 'grant-two' }, grantIdHash: 'b'.repeat(64) }),
      tokenRow({
        adapterPayload: { grantId: 'other-user-grant' },
        grantIdHash: 'c'.repeat(64),
        userUuid: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      }),
      tokenRow({ clientId: otherClientId, grantIdHash: 'd'.repeat(64) }),
      tokenRow({ expiresAt: new Date(Date.now() - 1_000), grantIdHash: 'e'.repeat(64) }),
      tokenRow({ revokedAt: new Date(), grantIdHash: 'f'.repeat(64) }),
    );
    const server = await buildServer(servers, { redis, tokens });
    const token = accountRevokeToken(signingKey, sessionId, clientId);

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `client=${clientId}&token=${token}`,
      url: '/account/revoke',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/account?revoked=1');
    expect(tokens.updateManyCalls).toHaveLength(1);
    const call = tokens.updateManyCalls[0];
    expect(call?.where.clientId).toBe(clientId);
    expect(call?.where.userUuid).toBe(accountUuid);
    expect(call?.where.revokedAt).toBeNull();
    // Revocation leaves tombstones and covers expired grants as well.
    expect(
      tokens.rows
        .filter((row) => row.revokedAt === null)
        .map((row) => row.grantIdHash)
        .sort(),
    ).toEqual(['c'.repeat(64), 'd'.repeat(64)]);
    expect(tokens.findManyCalls).toHaveLength(0);
    expect(redis.grantRevokes).toHaveLength(0);
  });

  it('returns 303 unchanged when nothing active matches', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const tokens = new FakeTokenStore();
    const server = await buildServer(servers, { redis, tokens });
    const token = accountRevokeToken(signingKey, sessionId, clientId);

    const response = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `client=${clientId}&token=${token}`,
      url: '/account/revoke',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/account?revoked=1');
    expect(tokens.updateManyCalls).toHaveLength(1);
    expect(redis.grantRevokes).toHaveLength(0);
  });

  it('rate-limits revoke attempts', async (): Promise<void> => {
    const redis = new FakeRedis();
    redis.seedSession(sessionId, {
      accountId: accountUuid,
      acr: MINECRAFT_ONLINE_MODE_ACR,
      iat: Math.floor(Date.now() / 1000) - 60,
      kind: 'Session',
    });
    const server = await buildServer(servers, { redis });
    const cookies = sessionCookies(sessionId, signingKey);
    const headers = { 'content-type': 'application/x-www-form-urlencoded' };
    const payload = `client=${clientId}&token=${'0'.repeat(64)}`;

    for (let index = 0; index < accountRevokeRateLimit.max; index += 1) {
      const response = await server.inject({
        cookies,
        headers,
        method: 'POST',
        payload,
        url: '/account/revoke',
      });
      expect(response.statusCode).toBe(303);
    }
    const limited = await server.inject({
      cookies,
      headers,
      method: 'POST',
      payload,
      url: '/account/revoke',
    });
    expect(limited.statusCode).toBe(429);
  });
});

describe('account deletion', (): void => {
  const servers: FastifyInstance[] = [];

  afterEach(async (): Promise<void> => {
    await Promise.all(
      servers.splice(0).map(async (server): Promise<void> => {
        await server.close();
      }),
    );
  });

  it('asks on a separate page and binds its form to this session', async (): Promise<void> => {
    const redis = signedInRedis();
    const tokens = new FakeTokenStore();
    tokens.rows.push(tokenRow());
    const deletion = new FakeAccountDeletion();
    const server = await buildServer(servers, { deletion, redis, tokens });
    const cookies = sessionCookies(sessionId, signingKey);
    const token = accountDeleteToken(signingKey, sessionId);

    const account = await server.inject({ cookies, method: 'GET', url: '/account' });
    expect(account.body).toContain('<a class="button button-danger" href="/account/delete">');
    expect(account.body).not.toContain('action="/account/delete"');
    expect(account.body).not.toContain(token);

    const page = await server.inject({ cookies, method: 'GET', url: '/account/delete' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['x-frame-options']).toBe('DENY');
    expect(page.body).toContain('VerifiedPlayer');
    expect(page.body).toContain(accountUuid);
    const { applications, developer, record } = english.account.deletePage.consequences;
    for (const consequence of [applications, developer, record]) {
      expect(page.body).toContain(`<span>${consequence}</span>`);
    }
    expect(page.body).toContain(
      `<form id="account-delete" action="/account/delete" method="post"><input type="hidden" name="token" value="${token}"></form>`,
    );
    expect(page.body).toContain(
      '<button type="submit" class="button button-danger" form="account-delete">',
    );
    expect(page.body).toContain('<a class="button button-secondary" href="/account">');

    // Only the POST deletes, whatever a prefetcher or a link sends.
    await server.inject({ cookies, method: 'HEAD', url: '/account/delete' });
    await server.inject({ cookies, method: 'GET', url: `/account/delete?token=${token}` });
    expect(deletion.calls).toEqual([]);
    expect(tokens.updateManyCalls).toEqual([]);
  });

  it('says how many applications go and how many stay', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    const server = await buildServer(servers, { deletion, redis: signedInRedis() });
    const cookies = sessionCookies(sessionId, signingKey);
    const consequence = async (preview: AccountDeletionPreview): Promise<string | undefined> => {
      deletion.preview = preview;
      const page = await server.inject({ cookies, method: 'GET', url: '/account/delete' });
      // The second of the three lines is about the applications the player created.
      return [...page.body.matchAll(/<li>.*?<span>(?<text>[^<]*)<\/span><\/li>/gu)][1]?.groups?.[
        'text'
      ];
    };
    const { developer, retained } = english.account.deletePage.consequences;

    expect(await consequence({ deletedApps: 0, keptApps: 0 })).toBe(developer);
    expect(await consequence({ deletedApps: 1, keptApps: 0 })).toBe(
      `${developer} 1 application will be deleted.`,
    );
    expect(await consequence({ deletedApps: 3, keptApps: 2 })).toBe(
      `${developer} 3 applications will be deleted. 2 verified applications will keep running.`,
    );
    // Nothing the general line says is true for these two.
    for (const reason of ['administrator', 'blocked'] as const) {
      expect(await consequence({ deletedApps: 0, keptApps: 0, retained: reason })).toBe(
        retained[reason],
      );
    }
  });

  it('opens the confirmation page only for a signed-in player', async (): Promise<void> => {
    const redis = signedInRedis({ acr: MINECRAFT_PROFILE_SKIN_ACR });
    const server = await buildServer(servers, { redis });

    for (const cookies of [{}, sessionCookies(sessionId, signingKey)]) {
      const response = await server.inject({ cookies, method: 'GET', url: '/account/delete' });
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe('/account');
    }
  });

  it('says that the account was deleted only while signed out', async (): Promise<void> => {
    const server = await buildServer(servers, { redis: signedInRedis() });
    const url = '/account?deleted=1';

    const signedOut = await server.inject({ method: 'GET', url });
    expect(signedOut.body).toContain(english.account.deleted.heading);
    expect(signedOut.body).not.toContain(english.account.signIn.heading);

    const signedIn = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url,
    });
    expect(signedIn.body).not.toContain(english.account.deleted.heading);
    expect(signedIn.body).toContain(english.account.connectedHeading);
  });

  it('redirects to the account page when the session is gone', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    const server = await buildServer(servers, { deletion });
    const response = await server.inject(deleteRequest('0'.repeat(64), {}));

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/account');
    expect(deletion.calls).toEqual([]);
  });

  it('sends foreign and revoke-scoped tokens back to the page', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    const redis = signedInRedis();
    const server = await buildServer(servers, { deletion, redis });

    for (const candidate of [
      '0'.repeat(64),
      accountDeleteToken(signingKey, 'other-session'),
      // A service-revoke token must never authorize identity deletion.
      accountRevokeToken(signingKey, sessionId, clientId),
    ]) {
      const response = await server.inject(deleteRequest(candidate));
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe('/account?stale=1');
      expect(response.headers['set-cookie']).toBeUndefined();
    }
    const malformed = await server.inject(deleteRequest('not-a-token'));
    expect(malformed.statusCode).toBe(400);
    expect(deletion.calls).toEqual([]);
    expect(redis.grantRevokes).toEqual([]);
  });

  it('erases the identity, ends every session and clears the cookies', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    deletion.result = { deletedApps: [{ clientId, id: 'app-id' }] };
    const redis = signedInRedis();
    const logs: string[] = [];
    const server = await buildServer(servers, { deletion, logs, redis });

    const response = await server.inject(deleteRequest());

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/account?deleted=1');
    // The second round covers a console sign-in that was still running during the first.
    expect(deletion.calls).toEqual([
      `end console sessions ${accountUuid}`,
      `delete ${accountUuid}`,
      `end console sessions ${accountUuid}`,
    ]);
    expect(redis.grantRevokes).toEqual([
      `craftlogin:oidc:index:session-deleted:${digest(sessionId)}`,
      `craftlogin:oidc:index:account-deleted:${digest(accountUuid)}`,
      `craftlogin:oidc:artifact:Session:${digest(sessionId)}`,
    ]);
    // Without this line nothing would link a reported client ID to the player any more.
    expect(logs.map((line): unknown => JSON.parse(line))).toContainEqual(
      expect.objectContaining({
        actorUuid: accountUuid,
        appId: 'app-id',
        audit: true,
        clientId,
        event: 'developer_app_deleted',
      }),
    );
    // The page that reports the deletion takes the cookies away.
    const page = await server.inject({
      cookies: sessionCookies(sessionId, signingKey),
      method: 'GET',
      url: '/account?deleted=1',
    });
    expect(page.body).toContain(english.account.deleted.heading);
    const cleared = String(page.headers['set-cookie']);
    for (const name of [
      OIDC_SESSION_COOKIE,
      OIDC_SESSION_SIGNATURE_COOKIE,
      OIDC_INTERACTION_COOKIE,
      OIDC_INTERACTION_SIGNATURE_COOKIE,
      OIDC_RESUME_COOKIE,
      OIDC_RESUME_SIGNATURE_COOKIE,
    ]) {
      expect(cleared).toContain(`${name}=;`);
    }
  });

  it('keeps the player signed in after a failure, so the same form works again', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    deletion.failures = 1;
    const redis = signedInRedis();
    const server = await buildServer(servers, { deletion, redis });

    const failed = await server.inject(deleteRequest());

    expect(failed.statusCode).toBe(500);
    expect(failed.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(failed.headers['content-security-policy']).toContain("default-src 'none'");
    expect(failed.headers['x-frame-options']).toBe('DENY');
    expect(failed.headers['set-cookie']).toBeUndefined();
    expect(failed.body).toContain(english.account.deletionFailed.heading);
    expect(failed.body).toContain('href="/account/delete"');
    expect(failed.body).not.toContain('postgres-internal');
    expect(redis.grantRevokes).toEqual([]);

    const repeated = await server.inject(deleteRequest());
    expect(repeated.headers.location).toBe('/account?deleted=1');
  });

  it('answers a second click on the deletion like the first one', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    const redis = signedInRedis();
    redis.seedSession('expired-session', { accountId: accountUuid, iat: 1 });
    const server = await buildServer(servers, { deletion, redis });

    const first = await server.inject(deleteRequest());
    // A browser that only follows this answer later has to know the session until then.
    expect(first.headers['set-cookie']).toBeUndefined();
    const second = await server.inject(deleteRequest());
    expect(second.statusCode).toBe(303);
    expect(second.headers.location).toBe('/account?deleted=1');
    expect(deletion.calls.filter((call) => call.startsWith('delete'))).toHaveLength(1);

    // A cookie that was never signed here, no cookie, and a session that ended in another way
    // say nothing about a deletion.
    for (const cookies of [
      {},
      sessionCookies(sessionId, 'c'.repeat(32)),
      sessionCookies('expired-session', signingKey),
      sessionCookies('unknown-session', signingKey),
    ]) {
      const other = await server.inject(deleteRequest(undefined, cookies));
      expect(other.headers.location).toBe('/account');
      const page = await server.inject({ cookies, method: 'GET', url: '/account?deleted=1' });
      expect(page.headers['set-cookie']).toBeUndefined();
    }
  });

  it('says that the account is gone when only the sign-out failed', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    const redis = signedInRedis();
    const server = await buildServer(servers, { deletion, redis, user: 'missing' });
    const expectSignOutFailed = (response: LightMyRequestResponse): void => {
      expect(response.statusCode).toBe(500);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toContain(english.account.signOutFailed.heading);
      expect(response.body).not.toContain(english.account.deletionFailed.heading);
      expect(response.body).not.toContain('redis-internal');
      // This form finishes the job without a second deletion.
      expect(response.body).toContain(
        `<input type="hidden" name="token" value="${accountDeleteToken(signingKey, sessionId)}"><input type="hidden" name="step" value="sign-out">`,
      );
    };

    for (const key of ['session-deleted', 'account-deleted', 'artifact:Session']) {
      redis.failingKey = key;
      expectSignOutFailed(await server.inject(deleteRequest()));
    }
    // This attempt stops before its own deletion, but the account is gone since the first one.
    deletion.sessionFailures = 1;
    expectSignOutFailed(await server.inject(deleteRequest()));

    redis.failingKey = undefined;
    const finished = await server.inject(deleteRequest());
    expect(finished.headers.location).toBe('/account?deleted=1');
  });

  it('never deletes again when a player only finishes the sign-out', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    const redis = signedInRedis();
    // The player has verified again in the meantime, so an account exists.
    const server = await buildServer(servers, { deletion, redis });
    const finish = { ...deleteRequest(), payload: `${deletePayload()}&step=sign-out` };
    const [sessionKey = ''] = redis.entries.keys();

    redis.failingKey = 'session-deleted';
    const failed = await server.inject(finish);
    expect(failed.statusCode).toBe(500);
    expect(failed.body).toContain(english.account.signOutFailed.heading);

    redis.failingKey = undefined;
    const finished = await server.inject(finish);
    expect(finished.headers.location).toBe('/account?deleted=1');
    expect(deletion.calls.some((call): boolean => call.startsWith('delete'))).toBe(false);
    expect(redis.entries.has(sessionKey)).toBe(false);

    // The step needs the token of the session like the deletion itself.
    const other = signedInRedis();
    const forged = await (
      await buildServer(servers, { deletion, redis: other })
    ).inject({ ...finish, payload: `token=${'0'.repeat(64)}&step=sign-out` });
    expect(forged.headers.location).toBe('/account?stale=1');
    expect(other.entries.has(sessionKey)).toBe(true);
  });

  it('claims a deletion only when it knows about it', async (): Promise<void> => {
    const deletion = new FakeAccountDeletion();
    const redis = signedInRedis();
    // Nobody can ask any more whether the account still exists.
    const server = await buildServer(servers, { deletion, redis, user: 'unreachable' });

    deletion.failures = 1;
    const unknown = await server.inject(deleteRequest());
    expect(unknown.statusCode).toBe(500);
    expect(unknown.body).toContain(english.account.deletionFailed.heading);

    redis.failingKey = 'session-deleted';
    const committed = await server.inject(deleteRequest());
    expect(committed.statusCode).toBe(500);
    expect(committed.body).toContain(english.account.signOutFailed.heading);
  });
});

/** The deletion form of the session under test, unless a test replaces a part of it. */
function deleteRequest(
  token = accountDeleteToken(signingKey, sessionId),
  cookies = sessionCookies(sessionId, signingKey),
): InjectOptions {
  return {
    cookies,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    method: 'POST',
    payload: deletePayload(token),
    url: '/account/delete',
  };
}

function deletePayload(token = accountDeleteToken(signingKey, sessionId)): string {
  return `token=${token}`;
}

function signedInRedis(session: { readonly acr?: string } = {}): FakeRedis {
  const redis = new FakeRedis();
  redis.seedSession(sessionId, {
    accountId: accountUuid,
    acr: MINECRAFT_ONLINE_MODE_ACR,
    iat: Math.floor(Date.now() / 1000) - 60,
    kind: 'Session',
    ...session,
  });
  return redis;
}

function unavailable(): never {
  throw new Error('Unexpected account test dependency call');
}

async function buildServer(
  servers: FastifyInstance[],
  options: {
    readonly deletion?: FakeAccountDeletion;
    readonly fetchImplementation?: typeof fetch;
    readonly logs?: string[];
    readonly redis?: FakeRedis;
    readonly tokens?: FakeTokenStore;
    readonly user?: 'missing' | 'present' | 'unreachable';
  } = {},
): Promise<FastifyInstance> {
  const redis = options.redis ?? new FakeRedis();
  const tokens = options.tokens ?? new FakeTokenStore();
  const deletion = options.deletion ?? new FakeAccountDeletion();
  const server = await createApiServer({
    icons: { findIcon: unavailable },
    accessTokens: { authenticate: unavailable },
    appManager: {
      countOwned: unavailable,
      countPendingReview: unavailable,
      decideVerification: unavailable,
      find: unavailable,
      list: unavailable,
      listAll: unavailable,
      listPendingReview: unavailable,
      listSummaries: unavailable,
      remove: unavailable,
      removeIcon: unavailable,
      resetSecret: unavailable,
      setIcon: unavailable,
      setSkinVerification: unavailable,
      requestVerification: unavailable,
      updateRedirectUris: unavailable,
    },
    apps: { register: unavailable },
    clients: {
      findClient: unavailable,
      findClientOwnerUuid: unavailable,
      isAllowedOrigin: unavailable,
    },
    cookieKeys,
    database: { oidcGrant: tokens },
    developerAuthentication: {
      authenticate: (): Promise<undefined> => Promise.resolve(undefined),
      logout: unavailable,
      require: unavailable,
      requireAdministrator: unavailable,
      requireCsrf: unavailable,
    },
    consoleClient: { clientId: 'cl_account-test-console' },
    developerSessions: {
      create: unavailable,
      list: (): Promise<never[]> => Promise.resolve([]),
      revokeAll: (uuid): Promise<void> => deletion.endConsoleSessions(uuid),
      revokeByKeyId: (): Promise<boolean> => Promise.resolve(false),
    },
    developers: {
      block: unavailable,
      deleteAccount: (uuid): Promise<DeletedAccount> => deletion.deleteAccount(uuid),
      ensure: unavailable,
      find: unavailable,
      grant: unavailable,
      list: unavailable,
      previewAccountDeletion: (): Promise<AccountDeletionPreview> =>
        Promise.resolve(deletion.preview),
      setRole: unavailable,
      setVerified: unavailable,
      unblock: unavailable,
    },
    ...(options.fetchImplementation === undefined
      ? {}
      : { fetchImplementation: options.fetchImplementation }),
    httpPort: 3000,
    interactions: {
      abort: unavailable,
      complete: unavailable,
      resetVerification: unavailable,
      start: unavailable,
      status: unavailable,
    },
    issuer: 'https://craftlogin.com',
    ...(options.logs === undefined
      ? {}
      : {
          logger: createLogger('info', {
            write: (line: string): void => {
              options.logs?.push(line);
            },
          }),
        }),
    minecraftBaseDomain: 'craftlogin.com',
    nodeEnvironment: 'test',
    oidcHandler: (_request: IncomingMessage, response: ServerResponse): void => {
      response.statusCode = 404;
      response.end();
    },
    readiness: { check: unavailable },
    redis,
    users: {
      findCurrentUser: (uuid): Promise<CurrentUser | undefined> =>
        options.user === 'unreachable'
          ? Promise.reject(new Error('connect ECONNREFUSED postgres-internal:5432'))
          : Promise.resolve(
              options.user === 'missing' ? undefined : { username: 'VerifiedPlayer', uuid },
            ),
      findStoredUsernames: unavailable,
    },
  });
  servers.push(server);
  await server.ready();
  return server;
}
