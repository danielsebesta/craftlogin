import { request as httpRequest } from 'node:http';

import type { FastifyInstance } from 'fastify';
import type { Adapter, AdapterFactory, AdapterPayload } from 'oidc-provider';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ProviderAccessTokenAuthenticator } from '../../src/api/access-token-authenticator.js';
import { renderAuthorizationError } from '../../src/api/authorization-error-page.js';
import { renderLogoutPage, renderLogoutSuccessPage } from '../../src/api/logout-page.js';
import { authorizeRateLimit, logoutRateLimit } from '../../src/api/rate-limit.js';
import { createApiServer } from '../../src/api/server.js';
import type { AccountUser } from '../../src/oauth/account-lookup.js';
import { INTERACTION_TTL_SECONDS } from '../../src/oauth/constants.js';
import { ProviderInteractionGateway } from '../../src/oauth/interaction-gateway.js';
import { OAuthInteractionService } from '../../src/oauth/interaction-service.js';
import { createCraftLoginProvider } from '../../src/oauth/provider.js';
import {
  ANONYMOUS_SESSION_TTL_SECONDS,
  SESSION_SLIDING_TTL_SECONDS,
} from '../../src/oauth/session-security.js';
import {
  accountId,
  challenge,
  createSigningKey,
  createTestAdapter,
  forwardTargetUrl,
  interactionChildUrl,
  localTestUrl,
  proxyHeaders,
  redirectUri,
  requiredLocation,
  storedAccounts,
  verifier,
  VerifiedInteractionStore,
} from './support/oauth-flow-harness.js';
import { findAvailablePort } from './support/tcp-port.js';

const ONLINE_ACR = 'urn:craftlogin:minecraft-online-mode';
const SKIN_ACR = 'urn:craftlogin:minecraft-profile-skin';
const CONSOLE_CLIENT_ID = 'cl_developer_console';

const tokensSchema = z.object({ access_token: z.string(), id_token: z.string() });
const claimsSchema = z.object({ acr: z.string().optional(), amr: z.array(z.string()).optional() });

type CookieJar = Map<string, string>;

interface Harness {
  readonly createdSessions: readonly string[];
  /** Players without a stored account, whose grants the database refuses. */
  readonly deletedPlayers: Set<string>;
  readonly interactions: OAuthInteractionService;
  readonly issuer: string;
  readonly port: number;
  readonly records: Map<string, AdapterPayload>;
  readonly server: FastifyInstance;
  /** Clients whose server-side setting accepts skin sign-in. */
  readonly skinClients: Set<string>;
  readonly verification: VerifiedInteractionStore;
}

function unavailable(): never {
  throw new Error('Unexpected dependency call during the identity hardening test');
}

function rememberCookies(jar: CookieJar, response: Response): void {
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(';')[0] ?? '';
    const separator = pair.indexOf('=');
    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    if (value === '' || /max-age=0|expires=thu, 01 jan 1970/iu.test(cookie)) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

function cookieHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([name, value]): string => `${name}=${value}`).join('; ');
}

function idTokenClaims(idToken: string): z.infer<typeof claimsSchema> {
  const encoded = idToken.split('.')[1] ?? '';
  const payload: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  return claimsSchema.parse(payload);
}

/** Refuses a grant like the foreign key of the real table. */
function withDeletedPlayers(factory: AdapterFactory, deleted: ReadonlySet<string>): AdapterFactory {
  return (model): Adapter => {
    const adapter = factory(model);
    if (model !== 'Grant') return adapter;
    const store = adapter.upsert.bind(adapter);
    adapter.upsert = async (id, payload, expiresIn): Promise<void> => {
      if (deleted.has(payload.accountId ?? '')) throw new Error('OidcGrant_userUuid_fkey');
      await store(id, payload, expiresIn);
    };
    return adapter;
  };
}

async function buildHarness(trustProxy = true): Promise<Harness> {
  const port = await findAvailablePort();
  const issuer = `http://127.0.0.1:${port.toString()}`;
  const clientBase = {
    application_type: 'web' as const,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code' as const],
    token_endpoint_auth_method: 'none' as const,
  };
  const skinClients = new Set(['first-client']);
  const records = new Map<string, AdapterPayload>();
  const deletedPlayers = new Set<string>();
  const provider = createCraftLoginProvider({
    adapter: withDeletedPlayers(
      createTestAdapter(
        {
          'first-client': {
            ...clientBase,
            client_id: 'first-client',
            redirect_uris: [redirectUri],
          },
          'strict-client': {
            ...clientBase,
            client_id: 'strict-client',
            redirect_uris: [redirectUri],
          },
          [CONSOLE_CLIENT_ID]: {
            ...clientBase,
            client_id: CONSOLE_CLIENT_ID,
            redirect_uris: [`${issuer}/developers/callback`],
          },
        },
        records,
      ),
      deletedPlayers,
    ),
    cookieKeys: ['a'.repeat(32), 'b'.repeat(32)],
    findAccount: (_context, subject) =>
      Promise.resolve(
        subject === accountId
          ? {
              accountId,
              claims: (): { preferred_username: string; sub: string } => ({
                preferred_username: 'VerifiedPlayer',
                sub: accountId,
              }),
            }
          : undefined,
      ),
    issuer,
    jwks: { keys: [createSigningKey()] },
    logoutSource: renderLogoutPage,
    postLogoutSuccessSource: renderLogoutSuccessPage,
    renderError: renderAuthorizationError,
    skinSessions: {
      allowsSkinSession: (clientId: string) => Promise.resolve(skinClients.has(clientId)),
    },
  });
  provider.proxy = true;
  const verification = new VerifiedInteractionStore();
  const createdSessions: string[] = [];
  const interactions = new OAuthInteractionService(
    new ProviderInteractionGateway(provider, {
      findAccountUser: async (uuid): Promise<AccountUser | undefined> =>
        deletedPlayers.has(uuid) ? undefined : await storedAccounts.findAccountUser(uuid),
    }),
    verification,
    { error: (): void => undefined },
    undefined,
    true,
    {
      findClient: (
        clientId,
      ): Promise<{ name: string; skinVerificationEnabled: boolean; verified: boolean }> =>
        Promise.resolve({
          name: 'Test client',
          skinVerificationEnabled: skinClients.has(clientId),
          verified: false,
        }),
    },
  );
  const server = await createApiServer({
    icons: { findIcon: unavailable },
    accessTokens: new ProviderAccessTokenAuthenticator(provider),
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
      findClient: () => Promise.resolve({ name: 'Test client', verified: false }),
      findClientOwnerUuid: () => Promise.resolve(undefined),
      isAllowedOrigin: () => Promise.resolve(false),
    },
    cookieKeys: ['a'.repeat(32), 'b'.repeat(32)],
    database: {
      oidcGrant: { updateMany: unavailable, findMany: unavailable },
    },
    developerAuthentication: {
      authenticate: () => Promise.resolve(undefined),
      logout: unavailable,
      require: unavailable,
      requireAdministrator: unavailable,
      requireCsrf: unavailable,
    },
    consoleClient: { clientId: CONSOLE_CLIENT_ID },
    developerSessions: {
      create: (uuid: string, role: 'admin' | 'developer') => {
        createdSessions.push(role);
        return Promise.resolve({
          csrfToken: 'csrf',
          expiresInSeconds: 60,
          role,
          sessionId: 'session',
          userUuid: uuid,
        });
      },
      list: () => Promise.resolve([]),
      revokeAll: (): Promise<void> => Promise.resolve(),
      revokeByKeyId: () => Promise.resolve(false),
    },
    developers: {
      block: unavailable,
      deleteAccount: unavailable,
      ensure: (uuid: string) =>
        Promise.resolve(
          uuid === accountId
            ? {
                access: { createdAt: '', role: 'admin' as const, uuid, verified: true },
                created: false,
              }
            : undefined,
        ),
      find: unavailable,
      grant: unavailable,
      list: unavailable,
      previewAccountDeletion: unavailable,
      setRole: unavailable,
      setVerified: unavailable,
      unblock: unavailable,
    },
    httpPort: port,
    interactions,
    issuer,
    minecraftBaseDomain: 'craftlogin.com',
    nodeEnvironment: trustProxy ? 'test' : 'production',
    oidcHandler: provider.callback(),
    readiness: { check: () => Promise.resolve() },
    redis: { eval: unavailable, get: unavailable },
    trustProxy,
    users: {
      findCurrentUser: (uuid) =>
        Promise.resolve(
          uuid === accountId ? { username: 'VerifiedPlayer', uuid: accountId } : undefined,
        ),
      findStoredUsernames: unavailable,
    },
  });
  await server.listen({ host: '127.0.0.1', port });
  return {
    createdSessions,
    deletedPlayers,
    interactions,
    issuer,
    port,
    records,
    server,
    skinClients,
    verification,
  };
}

function authorizationRequest(issuer: string, clientId: string, acrValues?: string): URL {
  const url = new URL('/oauth2/authorize', issuer);
  url.search = new URLSearchParams({
    ...(acrValues === undefined ? {} : { acr_values: acrValues }),
    client_id: clientId,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid profile',
    state: 'client-state',
  }).toString();
  return url;
}

/** node:http sends the target verbatim; fetch would normalize it. */
async function rawGet(port: number, path: string, host = '127.0.0.1'): Promise<string> {
  return await new Promise<string>((resolve, reject): void => {
    const request = httpRequest(
      { headers: { host }, host: '127.0.0.1', path, port },
      (response): void => {
        let received = '';
        response.on('data', (chunk): void => {
          received += String(chunk);
        });
        response.on('end', (): void => {
          resolve(received);
        });
      },
    );
    request.on('error', reject);
    request.end();
  });
}

interface OpenedSignIn {
  readonly jar: CookieJar;
  readonly page: URL;
  readonly get: (path?: string) => Promise<Response>;
  readonly post: (path: string, cookies?: CookieJar) => Promise<Response>;
}

/** Opens an authorization request and stops at its interaction page. */
async function openSignIn(
  harness: Harness,
  clientId: string,
  jar: CookieJar = new Map(),
  acrValues?: string,
): Promise<OpenedSignIn> {
  const start = await fetch(authorizationRequest(harness.issuer, clientId, acrValues), {
    headers: proxyHeaders(cookieHeader(jar)),
    redirect: 'manual',
  });
  rememberCookies(jar, start);
  const page = localTestUrl(requiredLocation(start), harness.issuer);
  const urlOf = (path: string): URL =>
    path === '' ? page : interactionChildUrl(page.pathname, path, harness.issuer);
  return {
    get: async (path = ''): Promise<Response> =>
      await fetch(urlOf(path), {
        headers: proxyHeaders(cookieHeader(jar)),
        redirect: 'manual',
      }),
    jar,
    page,
    post: async (path, cookies = jar): Promise<Response> =>
      await fetch(urlOf(path), {
        body: '',
        headers: {
          ...proxyHeaders(cookieHeader(cookies)),
          'content-type': 'application/x-www-form-urlencoded',
        },
        method: 'POST',
        redirect: 'manual',
      }),
  };
}

function storedSessions(harness: Harness): AdapterPayload[] {
  return [...harness.records]
    .filter(([key]) => key.startsWith('Session:'))
    .map(([, payload]) => payload);
}

interface WalkResult {
  readonly callback: URL;
  /** How many interaction pages asked the player to verify again. */
  readonly loginPrompts: number;
}

async function walkToCallback(
  harness: Harness,
  start: URL,
  jar: CookieJar,
  callbackHost: string,
): Promise<WalkResult> {
  let next = start;
  let loginPrompts = 0;
  let lastInteractionId = harness.verification.interactionId;
  for (let step = 0; step < 12; step += 1) {
    const response = await fetch(next, {
      headers: proxyHeaders(cookieHeader(jar)),
      redirect: 'manual',
    });
    rememberCookies(jar, response);
    if ([302, 303, 307].includes(response.status)) {
      const target = new URL(requiredLocation(response), harness.issuer);
      if (target.host === callbackHost && target.pathname.endsWith('/callback')) {
        return { callback: target, loginPrompts };
      }
      next = localTestUrl(target.href, harness.issuer);
      continue;
    }
    if (response.status === 200 && next.pathname.startsWith('/interaction/')) {
      await response.text();
      // Only a login prompt allocates a verification record.
      if (harness.verification.interactionId !== lastInteractionId) {
        lastInteractionId = harness.verification.interactionId;
        loginPrompts += 1;
      }
      harness.verification.verified = true;
      const complete = await fetch(interactionChildUrl(next.pathname, 'complete', harness.issuer), {
        body: '',
        headers: {
          ...proxyHeaders(cookieHeader(jar)),
          'content-type': 'application/x-www-form-urlencoded',
        },
        method: 'POST',
        redirect: 'manual',
      });
      rememberCookies(jar, complete);
      expect(complete.status).toBe(200);
      next = localTestUrl(forwardTargetUrl(await complete.text()), harness.issuer);
      continue;
    }
    throw new Error(`Unexpected ${response.status.toString()} at ${next.pathname}`);
  }
  throw new Error('The authorization flow did not reach a callback');
}

async function redeem(harness: Harness, clientId: string, code: string | null): Promise<Response> {
  return await fetch(new URL('/oauth2/token', harness.issuer), {
    body: new URLSearchParams({
      client_id: clientId,
      code: code ?? '',
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-proto': 'https' },
    method: 'POST',
  });
}

async function signIn(
  harness: Harness,
  clientId: string,
  jar: CookieJar,
  acrValues?: string,
): Promise<WalkResult & { readonly tokens: z.infer<typeof tokensSchema> }> {
  const walk = await walkToCallback(
    harness,
    localTestUrl(authorizationRequest(harness.issuer, clientId, acrValues).href, harness.issuer),
    jar,
    'client.example',
  );
  const response = await redeem(harness, clientId, walk.callback.searchParams.get('code'));
  expect(response.status).toBe(200);
  return { ...walk, tokens: tokensSchema.parse(await response.json()) };
}

describe('Identity assurance', (): void => {
  let harness: Harness | undefined;

  afterEach(async (): Promise<void> => {
    await harness?.server.close();
    harness = undefined;
  });

  it('reports the verification method in the ID token without acr_values', async (): Promise<void> => {
    harness = await buildHarness();
    harness.verification.method = 'minecraft_profile_skin';

    const { tokens } = await signIn(harness, 'first-client', new Map());

    expect(idTokenClaims(tokens.id_token)).toMatchObject({
      acr: SKIN_ACR,
      amr: ['minecraft_profile_skin'],
    });
  }, 20_000);

  it('verifies again when a session does not satisfy the requested acr_values', async (): Promise<void> => {
    harness = await buildHarness();
    harness.verification.method = 'minecraft_profile_skin';
    const jar: CookieJar = new Map();
    await signIn(harness, 'first-client', jar);

    harness.verification.method = 'minecraft_online_mode';
    const strict = await signIn(harness, 'strict-client', jar, ONLINE_ACR);

    expect(strict.loginPrompts).toBe(1);
    expect(idTokenClaims(strict.tokens.id_token)).toMatchObject({
      acr: ONLINE_ACR,
      amr: ['minecraft_online_mode'],
    });
  }, 20_000);

  it('does not ask again when the session already satisfies acr_values', async (): Promise<void> => {
    harness = await buildHarness();
    harness.verification.method = 'minecraft_online_mode';
    const jar: CookieJar = new Map();
    await signIn(harness, 'first-client', jar);

    const strict = await signIn(harness, 'strict-client', jar, ONLINE_ACR);

    expect(strict.loginPrompts).toBe(0);
    expect(idTokenClaims(strict.tokens.id_token).acr).toBe(ONLINE_ACR);
  }, 20_000);

  it('verifies again when a skin session reaches a client that did not opt in', async (): Promise<void> => {
    harness = await buildHarness();
    harness.verification.method = 'minecraft_profile_skin';
    const jar: CookieJar = new Map();
    await signIn(harness, 'first-client', jar);

    harness.verification.method = 'minecraft_online_mode';
    const other = await signIn(harness, 'strict-client', jar);

    expect(other.loginPrompts).toBe(1);
    expect(idTokenClaims(other.tokens.id_token)).toMatchObject({
      acr: ONLINE_ACR,
      amr: ['minecraft_online_mode'],
    });
  }, 20_000);

  it('reuses a skin session for a client that opted in', async (): Promise<void> => {
    harness = await buildHarness();
    harness.skinClients.add('strict-client');
    harness.verification.method = 'minecraft_profile_skin';
    const jar: CookieJar = new Map();
    await signIn(harness, 'first-client', jar);

    const other = await signIn(harness, 'strict-client', jar);

    expect(other.loginPrompts).toBe(0);
    expect(idTokenClaims(other.tokens.id_token).acr).toBe(SKIN_ACR);
  }, 20_000);

  it('revokes the grant when an authorization code is replayed', async (): Promise<void> => {
    harness = await buildHarness();
    const walk = await walkToCallback(
      harness,
      localTestUrl(authorizationRequest(harness.issuer, 'first-client').href, harness.issuer),
      new Map(),
      'client.example',
    );
    const code = walk.callback.searchParams.get('code');
    const first = await redeem(harness, 'first-client', code);
    const tokens = tokensSchema.parse(await first.json());

    const replay = await redeem(harness, 'first-client', code);

    expect(replay.status).toBe(400);
    const currentUser = await fetch(new URL('/api/users/@me', harness.issuer), {
      headers: { ...proxyHeaders(), authorization: `Bearer ${tokens.access_token}` },
    });
    expect(currentUser.status).toBe(401);
  }, 20_000);

  it('stops every token and sign-in of an application that no longer resolves', async (): Promise<void> => {
    harness = await buildHarness();
    const { issuer, records } = harness;
    const start = authorizationRequest(issuer, 'first-client');
    start.searchParams.set('scope', 'openid profile offline_access');
    start.searchParams.set('prompt', 'consent');
    const walk = await walkToCallback(harness, start, new Map(), 'client.example');
    const redeemed = await redeem(harness, 'first-client', walk.callback.searchParams.get('code'));
    const tokens = tokensSchema.extend({ refresh_token: z.string() }).parse(await redeemed.json());
    const bearer = async (path: string): Promise<number> =>
      (
        await fetch(new URL(path, issuer), {
          headers: { ...proxyHeaders(), authorization: `Bearer ${tokens.access_token}` },
        })
      ).status;
    const post = async (path: string, body: Record<string, string>): Promise<unknown> => {
      const response = await fetch(new URL(path, issuer), {
        body: new URLSearchParams({ client_id: 'first-client', ...body }),
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'x-forwarded-proto': 'https',
        },
        method: 'POST',
      });
      return await response.json();
    };
    expect(await bearer('/api/users/@me')).toBe(200);
    expect(await bearer('/oauth2/userinfo')).toBe(200);

    // The client adapter answers this way while the application's owner is blocked.
    const client = records.get('Client:first-client') ?? {};
    records.delete('Client:first-client');

    expect(await bearer('/api/users/@me')).toBe(401);
    expect(await bearer('/oauth2/userinfo')).toBe(401);
    const refresh = { grant_type: 'refresh_token', refresh_token: tokens.refresh_token };
    expect(await post('/oauth2/token', refresh)).toMatchObject({ error: 'invalid_client' });
    expect(await post('/oauth2/introspect', { token: tokens.access_token })).toMatchObject({
      error: 'invalid_client',
    });
    const authorize = await fetch(authorizationRequest(issuer, 'first-client'), {
      headers: proxyHeaders(),
      redirect: 'manual',
    });
    expect(authorize.status).toBe(400);
    expect(authorize.headers.get('location')).toBeNull();

    // Unblocking restores the same tokens.
    records.set('Client:first-client', client);
    expect(await bearer('/api/users/@me')).toBe(200);
    expect(await post('/oauth2/token', refresh)).toHaveProperty('access_token');
  }, 20_000);

  it('stores nothing for oversized authorization parameters', async (): Promise<void> => {
    harness = await buildHarness();
    const stored = harness.records.size;
    for (const parameters of [
      { login_hint: 'x'.repeat(2_049) },
      { login_hint: 'x'.repeat(2_048), nonce: 'y'.repeat(2_048), ui_locales: 'z'.repeat(2_048) },
    ]) {
      const direct = authorizationRequest(harness.issuer, 'first-client');
      for (const [name, value] of Object.entries(parameters)) direct.searchParams.set(name, value);
      const authorize = await fetch(direct, {
        headers: { ...proxyHeaders(), accept: 'application/json' },
        redirect: 'manual',
      });
      const pushed = await fetch(new URL('/oauth2/par', harness.issuer), {
        body: direct.searchParams,
        headers: proxyHeaders(),
        method: 'POST',
      });

      expect(await pushed.json()).toMatchObject({ error: 'invalid_request' });
      expect(pushed.status).toBe(400);
      const outcome = authorize.headers.get('location') ?? (await authorize.text());
      expect(outcome).toContain('invalid_request');
    }
    expect(harness.records.size).toBe(stored);
  }, 20_000);

  it('keeps a sign-in request for ten minutes without letting it fill the shared Redis', async (): Promise<void> => {
    harness = await buildHarness();
    const requestedAt = Date.now();
    const start = await fetch(authorizationRequest(harness.issuer, 'first-client'), {
      headers: proxyHeaders(),
      redirect: 'manual',
    });
    const interaction = [...harness.records].find(([key]) => key.startsWith('Interaction:'))?.[1];
    const lifetime = (interaction?.exp ?? 0) - Math.floor(requestedAt / 1_000);
    expect(lifetime).toBeGreaterThanOrEqual(600);
    expect(lifetime).toBeLessThan(620);

    // The browser keeps both cookies exactly as long as the record they point to.
    for (const name of ['__Secure-craftlogin_interaction', '__Secure-craftlogin_resume']) {
      const cookie = start.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
      const expires = Date.parse(/expires=([^;]+)/iu.exec(cookie ?? '')?.[1] ?? '');
      expect(expires - requestedAt).toBeGreaterThan(595_000);
      expect(expires - requestedAt).toBeLessThan(620_000);
    }

    // Records are refused above 12 KiB, live 15 seconds longer in Redis, and cannot be
    // evicted there. One address may hold less than half of the 320 MiB budget with its
    // sign-in requests and its anonymous sign-outs together.
    const heldRecords =
      (authorizeRateLimit.max * (INTERACTION_TTL_SECONDS + 15) +
        logoutRateLimit.max * (ANONYMOUS_SESSION_TTL_SECONDS + 15)) /
      60;
    expect(heldRecords * 12 * 1_024).toBeLessThan((320 * 1_024 * 1_024) / 2);
  }, 20_000);

  it('keeps an anonymous sign-out small and only for minutes', async (): Promise<void> => {
    harness = await buildHarness();
    const signOut = async (query: string, accept = 'application/json'): Promise<Response> =>
      await fetch(new URL(`/oauth2/logout?${query}`, harness?.issuer), {
        headers: { ...proxyHeaders(), accept },
        redirect: 'manual',
      });

    for (const query of [
      `state=${'x'.repeat(1_025)}`,
      `state=${'%41'.repeat(1_025)}`,
      `ui_locales=${'x'.repeat(2_049)}`,
      `logout_hint=${'x'.repeat(2_049)}`,
      `id_token_hint=${'x'.repeat(8_193)}`,
      `unknown=${'x'.repeat(2_049)}`,
    ]) {
      const refused = await signOut(query);
      expect(refused.status, query.slice(0, 20)).toBe(400);
      expect(await refused.json()).toMatchObject({ error: 'invalid_request' });
      expect(refused.headers.getSetCookie()).toEqual([]);
      expect(refused.headers.get('cache-control')).toBe('no-store');
    }
    const page = await signOut(`state=${'x'.repeat(1_025)}`, 'text/html');
    expect(page.status).toBe(400);
    expect(await page.text()).toContain('<h1');
    expect(storedSessions(harness)).toEqual([]);

    const accepted = await signOut(`state=${'x'.repeat(1_024)}`);
    expect(accepted.status).toBe(200);
    const [session] = storedSessions(harness);
    expect(session?.accountId).toBeUndefined();
    expect((session?.exp ?? 0) - (session?.iat ?? 0)).toBe(ANONYMOUS_SESSION_TTL_SECONDS);
    expect(ANONYMOUS_SESSION_TTL_SECONDS).toBeLessThanOrEqual(10 * 60);
  }, 20_000);

  it('keeps the session of a signed-in player for hours, also while signing out', async (): Promise<void> => {
    harness = await buildHarness();
    const jar: CookieJar = new Map();
    const { tokens } = await signIn(harness, 'first-client', jar);
    const lifetime = (): number => {
      const now = Math.floor(Date.now() / 1_000);
      return Math.max(...storedSessions(active).map((session) => (session.exp ?? 0) - now));
    };
    const active = harness;
    expect(lifetime()).toBeGreaterThan(SESSION_SLIDING_TTL_SECONDS - 60);

    const logout = new URL('/oauth2/logout', active.issuer);
    logout.search = new URLSearchParams({
      id_token_hint: tokens.id_token,
      state: 'client-state',
    }).toString();
    const asked = await fetch(logout, { headers: proxyHeaders(cookieHeader(jar)) });

    expect(asked.status).toBe(200);
    expect(await asked.text()).toContain('Sign out of CraftLogin?');
    expect(lifetime()).toBeGreaterThan(SESSION_SLIDING_TTL_SECONDS - 60);
  }, 20_000);

  it('answers a second click on the sign-out with the state of the live session', async (): Promise<void> => {
    harness = await buildHarness();
    const { issuer } = harness;
    const jar: CookieJar = new Map();
    await signIn(harness, 'first-client', jar);
    const get = async (path: string, cookies: CookieJar): Promise<string> => {
      const headers = { ...proxyHeaders(cookieHeader(cookies)), accept: 'text/html' };
      const response = await fetch(new URL(path, issuer), { headers });
      rememberCookies(cookies, response);
      return await response.text();
    };
    const page = await get('/oauth2/logout', jar);
    const xsrf = /name="xsrf" value="([^"]+)"/u.exec(page)?.[1] ?? '';
    const confirm = async (cookies: CookieJar, secret = xsrf): Promise<Response> =>
      await fetch(new URL('/oauth2/logout/confirm', issuer), {
        body: new URLSearchParams({ logout: 'yes', xsrf: secret }),
        headers: { ...proxyHeaders(cookieHeader(cookies)), accept: 'text/html' },
        method: 'POST',
        redirect: 'manual',
      });
    const resultPath = (response: Response): string => {
      expect(response.status).toBe(303);
      return new URL(requiredLocation(response), issuer).pathname;
    };

    // A form from another site has a session but not its secret.
    expect((await confirm(jar, 'forged')).status).toBe(400);
    expect(await get('/oauth2/logout/success', jar)).toContain('You are still signed in.');

    // Both clicks carry the cookies the page was opened with.
    const clicked = new Map(jar);
    const first = await confirm(clicked);
    rememberCookies(jar, first);
    const second = await confirm(clicked);
    expect(resultPath(first)).toBe('/oauth2/logout/success');
    expect(resultPath(second)).toBe('/oauth2/logout/success');
    expect(second.headers.get('cache-control')).toBe('no-store');
    expect(second.headers.getSetCookie()).toEqual([]);
    expect(await get('/oauth2/logout/success', jar)).toContain('You are signed out.');

    // Both clicks can also arrive together, so the session ends while the second one runs.
    await signIn(harness, 'first-client', jar);
    const secret = /name="xsrf" value="([^"]+)"/u.exec(await get('/oauth2/logout', jar))?.[1] ?? '';
    const { records } = harness;
    const read = records.get.bind(records);
    records.get = (key): AdapterPayload | undefined => {
      const value = read(key);
      if (key.startsWith('Session:')) records.delete(key);
      return value;
    };
    expect(resultPath(await confirm(jar, secret))).toBe('/oauth2/logout/success');
    records.get = read;

    // A form that is sent again after a new sign-in ends nothing and does not claim it did.
    await signIn(harness, 'first-client', jar);
    expect((await confirm(jar)).status).toBe(400);
    expect(await get('/oauth2/logout/success', jar)).toContain('You are still signed in.');
  }, 20_000);

  it('continues when the player submits the confirmation twice', async (): Promise<void> => {
    harness = await buildHarness();
    const { verification } = harness;
    const signInPage = await openSignIn(harness, 'first-client');
    expect((await signInPage.get()).status).toBe(200);
    verification.verified = true;

    const first = await signInPage.post('complete');
    const second = await signInPage.post('complete');
    const target = forwardTargetUrl(await first.text());

    expect(second.status).toBe(200);
    expect(forwardTargetUrl(await second.text())).toBe(target);
    expect(forwardTargetUrl(await (await signInPage.get()).text())).toBe(target);
    // Only the browser that holds the interaction cookie gets there.
    const stranger = await signInPage.post('complete', new Map());
    expect(stranger.status).toBe(303);
    expect(stranger.headers.get('location')).toBe(signInPage.page.pathname);
    expect([...harness.records.keys()].filter((key) => key.startsWith('Grant:'))).toHaveLength(1);

    const resumed = await fetch(localTestUrl(target, harness.issuer), {
      headers: proxyHeaders(cookieHeader(signInPage.jar)),
      redirect: 'manual',
    });
    expect(new URL(requiredLocation(resumed)).searchParams.get('code')).not.toBeNull();
  }, 20_000);

  it.each([
    ['not-you', 303],
    ['abort', 200],
  ] as const)(
    'repeats nothing after %s',
    async (decision, status): Promise<void> => {
      harness = await buildHarness();
      const signInPage = await openSignIn(harness, 'first-client');
      await signInPage.get();
      harness.verification.verified = true;
      await signInPage.post('complete');

      expect((await signInPage.post(decision)).status).toBe(status);

      const repeated = await signInPage.post('complete');
      expect(repeated.status).toBe(303);
      expect(new URL(requiredLocation(repeated), harness.issuer).pathname).toBe(
        signInPage.page.pathname,
      );
      expect(await (await signInPage.get()).text()).toContain('Verify your account');
    },
    20_000,
  );

  it('continues a repeated Allow, but asks again after a cancelled one', async (): Promise<void> => {
    harness = await buildHarness();
    const { records } = harness;
    const jar: CookieJar = new Map();
    await signIn(harness, 'first-client', jar);
    const consent = await openSignIn(harness, 'strict-client', jar);
    expect(await (await consent.get()).text()).toContain('Allow access');
    const grants = (): number =>
      [...records.keys()].filter((key) => key.startsWith('Grant:')).length;
    const before = grants();

    const target = forwardTargetUrl(await (await consent.post('complete')).text());
    expect(forwardTargetUrl(await (await consent.post('complete')).text())).toBe(target);
    expect(forwardTargetUrl(await (await consent.get()).text())).toBe(target);
    expect(grants()).toBe(before + 1);

    await consent.post('abort');
    const page = await (await consent.get()).text();
    expect(page).toContain('Allow access');
    expect(page).not.toContain('http-equiv="refresh"');
  }, 20_000);

  it('gives a repeated account switch the same address', async (): Promise<void> => {
    harness = await buildHarness();
    const { issuer } = harness;
    const jar: CookieJar = new Map();
    await signIn(harness, 'first-client', jar);
    const consent = await openSignIn(harness, 'strict-client', jar);
    const otherJar: CookieJar = new Map();
    await signIn(harness, 'first-client', otherJar);
    const other = await openSignIn(harness, 'strict-client', otherJar);
    const expectNoAddress = async (cookies: CookieJar): Promise<void> => {
      const answer = await consent.post('switch', cookies);
      expect(answer.status).toBe(303);
      expect(answer.headers.get('location')).toBe(consent.page.pathname);
    };

    // The cookie of one sign-in neither switches another one nor ends its own session.
    await expectNoAddress(other.jar);
    expect(await (await other.get()).text()).toContain('Allow access');

    const first = forwardTargetUrl(await (await consent.post('switch')).text());
    const second = await consent.post('switch');

    expect(second.status).toBe(200);
    expect(forwardTargetUrl(await second.text())).toBe(first);
    expect(new URL(first).search).toBe(authorizationRequest(issuer, 'strict-client').search);
    expect(
      storedSessions(harness).filter((session) => session.accountId !== undefined),
    ).toHaveLength(1);
    // Without its signed cookie nobody gets the address, and the page itself stays closed.
    await expectNoAddress(new Map());
    const forged: CookieJar = new Map(consent.jar);
    forged.set('__Secure-craftlogin_interaction.sig', 'A'.repeat(27));
    await expectNoAddress(forged);
    expect((await consent.get()).status).toBe(410);

    // The switch is over once the browser has signed in again. A real browser still sends the
    // old interaction cookie then, because each one belongs to its own path.
    const before = new Map(jar);
    await signIn(harness, 'first-client', jar);
    for (const name of ['__Secure-craftlogin_interaction', '__Secure-craftlogin_interaction.sig']) {
      jar.set(name, before.get(name) ?? '');
    }
    await expectNoAddress(jar);
  }, 20_000);

  it.each(['complete', 'abort'])(
    'does not repeat an account switch after %s',
    async (answer): Promise<void> => {
      harness = await buildHarness();
      const { records } = harness;
      const jar: CookieJar = new Map();
      await signIn(harness, 'first-client', jar);
      const consent = await openSignIn(harness, 'strict-client', jar);
      expect((await consent.post(answer)).status).toBe(200);
      // The session ends after the answer, for example in another tab.
      for (const key of records.keys()) if (key.startsWith('Session:')) records.delete(key);

      const repeated = await consent.post('switch');

      expect(repeated.status).toBe(303);
      expect(repeated.headers.get('location')).toBe(consent.page.pathname);
      expect((await consent.get()).status).toBe(410);
    },
    20_000,
  );

  it('asks a player to verify again whose account was deleted before the confirmation', async (): Promise<void> => {
    harness = await buildHarness();
    const { deletedPlayers, records, verification } = harness;
    const signInPage = await openSignIn(harness, 'first-client');
    await signInPage.get();
    verification.verified = true;
    deletedPlayers.add(accountId);

    const refused = await signInPage.post('complete');

    expect(refused.status).toBe(303);
    const target = requiredLocation(refused);
    expect(target).toBe(`${signInPage.page.pathname}?confirm=expired`);
    expect([...records.keys()].filter((key) => key.startsWith('Grant:'))).toEqual([]);
    const page = await fetch(localTestUrl(target, harness.issuer), {
      headers: proxyHeaders(cookieHeader(signInPage.jar)),
    });
    const html = await page.text();
    expect(html).toContain('Your verification is no longer valid. Verify your account again.');
    expect(html).toContain('Choose how to verify');
    expect(html).not.toContain('VerifiedPlayer');

    // Joining again creates the account, and the same request finishes.
    deletedPlayers.clear();
    verification.verified = true;
    expect((await signInPage.post('complete')).status).toBe(200);
  }, 20_000);

  it('shows a request without any permitted method as one that cannot continue', async (): Promise<void> => {
    harness = await buildHarness();
    const signInPage = await openSignIn(harness, 'strict-client', new Map(), SKIN_ACR);

    const page = await signInPage.get();
    const html = await page.text();

    expect(page.status).toBe(404);
    expect(html).toContain('This sign-in request cannot continue.');
    expect(html).not.toContain('Choose how to verify');
    expect(harness.verification.interactionId).toBeUndefined();
  }, 20_000);

  it('answers another interaction and a made-up one alike', async (): Promise<void> => {
    harness = await buildHarness();
    const { issuer, verification } = harness;
    const open = async (): Promise<{ jar: CookieJar; uid: string }> => {
      const jar: CookieJar = new Map();
      const start = await fetch(authorizationRequest(issuer, 'first-client'), {
        headers: proxyHeaders(),
        redirect: 'manual',
      });
      rememberCookies(jar, start);
      return { jar, uid: requiredLocation(start).split('/').at(-1) ?? '' };
    };
    const mine = await open();
    const other = await open();
    const invented = 'Zm9yLXRlc3RzLW9ubHktMDE';
    const form = { 'content-type': 'application/x-www-form-urlencoded' };
    const withCookie = { ...proxyHeaders(cookieHeader(mine.jar)), ...form };
    const withoutCookie = { ...proxyHeaders(), ...form };
    const answers = async (uid: string, sent: Record<string, string>): Promise<unknown[]> => {
      const seen: unknown[] = [];
      for (const [path, method] of [
        ['', 'GET'],
        ['/status', 'GET'],
        ['/skin/status', 'GET'],
        ['/skin/download', 'GET'],
        ['/microsoft/start', 'GET'],
        ['/skin/start', 'POST'],
        ['/skin/discard', 'POST'],
        ['/not-you', 'POST'],
        ['/complete', 'POST'],
      ] as const) {
        const response = await fetch(new URL(`/interaction/${uid}${path}`, issuer), {
          ...(method === 'POST' ? { body: path === '/skin/start' ? 'username=Player' : '' } : {}),
          headers: sent,
          method,
          redirect: 'manual',
        });
        const text = `${response.headers.get('location') ?? ''} ${await response.text()}`;
        seen.push([path, response.status, text.replaceAll(uid, 'UID')]);
      }
      return seen;
    };

    // The cookie belongs to the first interaction, so the second one stays unreachable, and
    // nothing says that it exists. A browser without any cookie learns nothing either.
    for (const sent of [withCookie, withoutCookie]) {
      const foreign = await answers(other.uid, sent);
      expect(foreign).toEqual(await answers(invented, sent));
      expect(JSON.stringify(foreign)).not.toContain('ABCDEFGH');
    }
    expect(verification.interactionId).toBeUndefined();

    const own = await fetch(new URL(`/interaction/${mine.uid}`, issuer), { headers: withCookie });
    expect(own.status).toBe(200);
    const gone = await fetch(new URL(`/interaction/${mine.uid}`, issuer), {
      headers: withoutCookie,
    });
    expect(gone.status).toBe(410);
    expect(await gone.text()).toContain('This sign-in request is no longer active.');
  }, 30_000);

  // The adapter resolves no client while its owner is blocked, exactly as after a deletion.
  it.each([
    ['its application no longer resolves', undefined],
    ['its redirect URI was removed', ['https://client.example/other']],
  ] as const)(
    'ends every step of a sign-in at the same page once %s',
    async (_reason, redirectUris): Promise<void> => {
      harness = await buildHarness();
      const { records, verification } = harness;
      const breakClient = (clientId: string): void => {
        const key = `Client:${clientId}`;
        if (redirectUris === undefined) records.delete(key);
        else records.set(key, { ...records.get(key), redirect_uris: [...redirectUris] });
      };
      const expectEnd = async (step: OpenedSignIn, address?: string): Promise<void> => {
        const page = await step.get();
        const html = await page.text();
        expect(page.status).toBe(410);
        expect(html).toContain('This sign-in request is no longer active.');
        if (address !== undefined) expect(html).not.toContain(address);
        const complete = await step.post('complete');
        expect(complete.status).toBe(303);
        expect(complete.headers.get('location')).toBe(step.page.pathname);
      };
      const grantsAndCodes = (): string[] =>
        [...records.keys()].filter((key) => /^(?:AuthorizationCode|Grant):/u.test(key));

      // The consent step of a signed-in player.
      const jar: CookieJar = new Map();
      await signIn(harness, 'first-client', jar);
      const consent = await openSignIn(harness, 'strict-client', jar);
      expect(await (await consent.get()).text()).toContain('Allow access');
      const before = grantsAndCodes();
      breakClient('strict-client');
      await expectEnd(consent);

      // The login step, before the join and after it.
      const login = await openSignIn(harness, 'first-client');
      expect(await (await login.get()).text()).toContain('ABCDEFGH');
      breakClient('first-client');
      const status = await login.get('status');
      expect(status.status).toBe(410);
      await expectEnd(login, 'ABCDEFGH');
      verification.verified = true;
      await expectEnd(login, 'VerifiedPlayer');
      expect(grantsAndCodes()).toEqual(before);

      // Microsoft sends the player back without the interaction cookie in scope.
      const interactionId = login.page.pathname.split('/').at(-1) ?? '';
      await expect(harness.interactions.prepareMicrosoftCallback(interactionId)).rejects.toThrow(
        'no longer resolves',
      );
    },
    20_000,
  );

  it('answers login_required when another player signs in than the hint names', async (): Promise<void> => {
    harness = await buildHarness();
    harness.verification.method = 'minecraft_online_mode';
    const { tokens } = await signIn(harness, 'first-client', new Map());
    const request = authorizationRequest(harness.issuer, 'first-client');
    request.searchParams.set('id_token_hint', tokens.id_token);

    const matching = await walkToCallback(harness, request, new Map(), 'client.example');
    expect(matching.callback.searchParams.get('code')).not.toBeNull();

    harness.verification.playerUuid = '9e1a8b54-3a0e-4f6e-8f5c-0c0a4c5f2b11';
    const other = await walkToCallback(harness, request, new Map(), 'client.example');
    expect(other.callback.searchParams.get('error')).toBe('login_required');
    expect(other.callback.searchParams.get('code')).toBeNull();
  }, 20_000);

  it('builds endpoint URLs from the issuer for a full-URL request target', async (): Promise<void> => {
    harness = await buildHarness(false);
    const body = await rawGet(
      harness.port,
      'https://attacker.example/.well-known/openid-configuration',
      'attacker.example',
    );

    expect(body).not.toContain('attacker.example');
    expect(body).toContain(`127.0.0.1:${harness.port.toString()}/oauth2/authorize`);
  }, 20_000);

  it('never reflects a foreign Host into discovery', async (): Promise<void> => {
    harness = await buildHarness(false);
    const { port } = harness;

    const body = await rawGet(port, '/.well-known/openid-configuration', 'attacker.example');

    expect(body).not.toContain('attacker.example');
    expect(body).toContain(`127.0.0.1:${port.toString()}/oauth2/authorize`);
  }, 20_000);
});

describe('Developer Console authentication', (): void => {
  let harness: Harness | undefined;

  afterEach(async (): Promise<void> => {
    await harness?.server.close();
    harness = undefined;
  });

  async function startConsoleLogin(active: Harness, jar: CookieJar): Promise<URL> {
    const login = await fetch(new URL('/developers/login', active.issuer), {
      headers: proxyHeaders(),
      redirect: 'manual',
    });
    rememberCookies(jar, login);
    return new URL(requiredLocation(login));
  }

  async function finishConsoleLogin(
    active: Harness,
    authorization: URL,
    jar: CookieJar,
  ): Promise<Response> {
    const { callback } = await walkToCallback(
      active,
      localTestUrl(authorization.href, active.issuer),
      jar,
      `127.0.0.1:${active.port.toString()}`,
    );
    return await fetch(localTestUrl(callback.href, active.issuer), {
      headers: proxyHeaders(cookieHeader(jar)),
      redirect: 'manual',
    });
  }

  it('asks only for methods that reach the player and accepts them', async (): Promise<void> => {
    harness = await buildHarness();
    harness.verification.method = 'minecraft_online_mode';
    const jar: CookieJar = new Map();

    const authorization = await startConsoleLogin(harness, jar);
    const acrValues = authorization.searchParams.get('acr_values');
    expect(acrValues).toContain(ONLINE_ACR);
    expect(acrValues).not.toContain(SKIN_ACR);

    const callback = await finishConsoleLogin(harness, authorization, jar);
    expect(callback.headers.get('location')).toBe('/developers');
    expect(harness.createdSessions).toEqual(['admin']);
  }, 20_000);

  it('refuses a skin sign-in even when the browser removes acr_values', async (): Promise<void> => {
    harness = await buildHarness();
    // Lets the forced skin session past the provider policy so the console's
    // own amr check is what refuses it.
    harness.skinClients.add(CONSOLE_CLIENT_ID);
    harness.verification.method = 'minecraft_profile_skin';
    const jar: CookieJar = new Map();

    const authorization = await startConsoleLogin(harness, jar);
    authorization.searchParams.delete('acr_values');

    const callback = await finishConsoleLogin(harness, authorization, jar);
    expect(callback.status).toBe(403);
    expect(callback.headers.get('location')).toBeNull();
    expect(harness.createdSessions).toEqual([]);
  }, 20_000);
});
