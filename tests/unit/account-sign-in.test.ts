import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import type { AdapterPayload } from 'oidc-provider';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ProviderAccessTokenAuthenticator } from '../../src/api/access-token-authenticator.js';
import { renderAuthorizationError } from '../../src/api/authorization-error-page.js';
import { CONSOLE_OAUTH_COOKIE, DEVELOPER_SESSION_COOKIE } from '../../src/api/developer-cookies.js';
import { renderLogoutPage, renderLogoutSuccessPage } from '../../src/api/logout-page.js';
import { createApiServer } from '../../src/api/server.js';
import {
  ACCOUNT_CLIENT_ID,
  accountCallbackUrl,
  CONSOLE_CLIENT_ID,
  consoleCallbackUrl,
} from '../../src/developers/console-client.js';
import { english } from '../../src/locales/en.js';
import { ProviderInteractionGateway } from '../../src/oauth/interaction-gateway.js';
import { OAuthInteractionService } from '../../src/oauth/interaction-service.js';
import { createCraftLoginProvider } from '../../src/oauth/provider.js';
import {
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

const tokensSchema = z.object({ access_token: z.string(), refresh_token: z.string().optional() });

interface Harness {
  /** Players the console callback registered or signed in. */
  readonly consoleSignIns: string[];
  readonly issuer: string;
  readonly records: Map<string, AdapterPayload>;
  readonly server: FastifyInstance;
  readonly verification: VerifiedInteractionStore;
}

function unavailable(): never {
  throw new Error('Unexpected dependency call during the account sign-in test');
}

/** The account page reads provider sessions from Redis, so this shows it the provider's own. */
function sessionRedis(records: ReadonlyMap<string, AdapterPayload>): {
  eval: () => Promise<number>;
  get: (key: unknown) => Promise<string | null>;
} {
  return {
    eval: () => Promise.resolve(1),
    get: (key): Promise<string | null> => {
      for (const [id, payload] of records) {
        const jti = id.replace(/^Session:/u, '');
        const digest = createHash('sha256').update(jti, 'utf8').digest('hex');
        if (jti !== id && key === `craftlogin:oidc:artifact:Session:${digest}`) {
          return Promise.resolve(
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
      return Promise.resolve(null);
    },
  };
}

async function buildHarness(): Promise<Harness> {
  const port = await findAvailablePort();
  const issuer = `http://127.0.0.1:${port.toString()}`;
  const cookieKeys = ['a'.repeat(32), 'b'.repeat(32)];
  const client = (clientId: string, callback: string): AdapterPayload => ({
    application_type: 'web',
    client_id: clientId,
    grant_types: ['authorization_code', 'refresh_token'],
    redirect_uris: [callback],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  });
  const records = new Map<string, AdapterPayload>();
  const skinClients = new Set(['skin-client']);
  const provider = createCraftLoginProvider({
    adapter: createTestAdapter(
      {
        'offline-client': client('offline-client', redirectUri),
        'skin-client': client('skin-client', redirectUri),
        'web-client': client('web-client', redirectUri),
        [ACCOUNT_CLIENT_ID]: client(ACCOUNT_CLIENT_ID, accountCallbackUrl(issuer)),
        [CONSOLE_CLIENT_ID]: client(CONSOLE_CLIENT_ID, consoleCallbackUrl(issuer)),
      },
      records,
    ),
    cookieKeys,
    findAccount: (_context, subject) =>
      Promise.resolve({
        accountId: subject,
        claims: (): { sub: string } => ({ sub: subject }),
      }),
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
  verification.method = 'minecraft_online_mode';
  const consoleSignIns: string[] = [];
  const findClient = (
    clientId: string,
  ): Promise<{ name: string; skinVerificationEnabled: boolean; verified: boolean }> =>
    Promise.resolve({
      name: clientId,
      skinVerificationEnabled: skinClients.has(clientId),
      verified: false,
    });
  const server = await createApiServer({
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
      requestVerification: unavailable,
      resetSecret: unavailable,
      setIcon: unavailable,
      setSkinVerification: unavailable,
      updateRedirectUris: unavailable,
    },
    apps: { register: unavailable },
    clients: {
      findClient,
      findClientOwnerUuid: () => Promise.resolve(undefined),
      isAllowedOrigin: () => Promise.resolve(false),
    },
    consoleClient: { clientId: CONSOLE_CLIENT_ID },
    cookieKeys,
    database: {
      oidcGrant: { findMany: () => Promise.resolve([]), updateMany: unavailable },
    },
    developerAuthentication: {
      authenticate: () => Promise.resolve(undefined),
      logout: unavailable,
      require: unavailable,
      requireAdministrator: unavailable,
      requireCsrf: unavailable,
    },
    developers: {
      block: unavailable,
      deleteAccount: unavailable,
      ensure: (uuid) => {
        consoleSignIns.push(uuid);
        return Promise.resolve(undefined);
      },
      find: unavailable,
      grant: unavailable,
      list: unavailable,
      previewAccountDeletion: unavailable,
      setRole: unavailable,
      setVerified: unavailable,
      unblock: unavailable,
    },
    developerSessions: {
      create: unavailable,
      list: unavailable,
      revokeAll: unavailable,
      revokeByKeyId: unavailable,
    },
    httpPort: port,
    icons: { findIcon: unavailable },
    interactions: new OAuthInteractionService(
      new ProviderInteractionGateway(provider, storedAccounts),
      verification,
      { error: (): void => undefined },
      undefined,
      true,
      { findClient },
    ),
    issuer,
    minecraftBaseDomain: 'craftlogin.com',
    nodeEnvironment: 'test',
    oidcHandler: provider.callback(),
    readiness: { check: () => Promise.resolve() },
    redis: sessionRedis(records),
    trustProxy: true,
    users: {
      findCurrentUser: (uuid) => Promise.resolve({ username: 'VerifiedPlayer', uuid }),
      findStoredUsernames: unavailable,
    },
  });
  await server.listen({ host: '127.0.0.1', port });
  return { consoleSignIns, issuer, records, server, verification };
}

/** One browser: it keeps cookies and answers every interaction page as a verified player. */
class Browser {
  public readonly cookies = new Map<string, string>();
  /** How many times the player had to verify the Minecraft account. */
  public verifications = 0;

  public constructor(private readonly harness: Harness) {}

  public async send(target: string | URL, form?: Record<string, string>): Promise<Response> {
    const cookie = [...this.cookies].map(([name, value]): string => `${name}=${value}`).join('; ');
    const response = await fetch(localTestUrl(target.toString(), this.harness.issuer), {
      ...(form === undefined ? {} : { body: new URLSearchParams(form), method: 'POST' }),
      headers: proxyHeaders(cookie),
      redirect: 'manual',
    });
    for (const header of response.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/u.exec(header) ?? [];
      if (value === '' || /max-age=0|expires=thu, 01 jan 1970/iu.test(header)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
    return response;
  }

  /** Follows redirects and interactions, and stops at `stopAt` without opening it. */
  public async walk(start: string | URL, stopAt: string): Promise<URL> {
    const { harness } = this;
    let next = new URL(start, harness.issuer);
    let interactionId = harness.verification.interactionId;
    for (let step = 0; step < 12; step += 1) {
      if (next.pathname === stopAt) {
        return next;
      }
      const response = await this.send(next);
      if (response.status === 303) {
        next = new URL(requiredLocation(response), harness.issuer);
        continue;
      }
      expect(response.status, next.pathname).toBe(200);
      expect(next.pathname).toMatch(/^\/interaction\//u);
      if (harness.verification.interactionId !== interactionId) {
        interactionId = harness.verification.interactionId;
        this.verifications += 1;
      }
      harness.verification.verified = true;
      const complete = await this.send(
        interactionChildUrl(next.pathname, 'complete', harness.issuer),
        {},
      );
      next = new URL(forwardTargetUrl(await complete.text()), harness.issuer);
    }
    throw new Error(`The flow never reached ${stopAt}`);
  }

  /** Signs in to an ordinary application and redeems its code. */
  public async signInTo(clientId: string, scope: string): Promise<z.infer<typeof tokensSchema>> {
    const authorize = new URL('/oauth2/authorize', this.harness.issuer);
    authorize.search = new URLSearchParams({
      client_id: clientId,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope,
      state: 'client-state',
      ...(scope.includes('offline_access') ? { prompt: 'consent' } : {}),
    }).toString();
    const callback = await this.walk(authorize, new URL(redirectUri).pathname);
    const response = await this.send('/oauth2/token', {
      client_id: clientId,
      code: callback.searchParams.get('code') ?? '',
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    expect(response.status).toBe(200);
    return tokensSchema.parse(await response.json());
  }

  public async text(path: string): Promise<string> {
    const response = await this.send(path);
    expect(response.status, path).toBe(200);
    return await response.text();
  }
}

function grantedClients(harness: Harness): string[] {
  return [...harness.records]
    .filter(([key]): boolean => key.startsWith('Grant:'))
    .map(([, payload]): string => String(payload.clientId))
    .sort();
}

let harness: Harness | undefined;

async function openBrowser(): Promise<{ browser: Browser; harness: Harness }> {
  harness ??= await buildHarness();
  return { browser: new Browser(harness), harness };
}

afterEach(async (): Promise<void> => {
  await harness?.server.close();
  harness = undefined;
});

describe('account sign-in through the provider', (): void => {
  it('opens the account and creates no developer', async (): Promise<void> => {
    const { browser, harness: active } = await openBrowser();
    expect(await browser.text('/account')).toContain(english.account.signIn.heading);

    const callback = await browser.walk('/account/login', '/account/callback');
    const response = await browser.send(callback);

    expect(response.headers.get('location')).toBe('/account');
    const account = await browser.text('/account');
    expect(account).toContain('VerifiedPlayer');
    expect(account).toContain(english.account.connectedHeading);
    expect(browser.verifications).toBe(1);
    expect(active.consoleSignIns).toEqual([]);
    expect(browser.cookies.has(DEVELOPER_SESSION_COOKIE)).toBe(false);
    expect([...active.records.keys()].some((key) => key.startsWith('RefreshToken:'))).toBe(false);
  }, 30_000);

  it('does not ask a player with a strong session again', async (): Promise<void> => {
    const { browser } = await openBrowser();
    await browser.signInTo('web-client', 'openid');

    expect(await browser.text('/account')).toContain('VerifiedPlayer');
    const login = await browser.send('/account/login');

    expect(login.headers.get('location')).toBe('/account');
    expect(browser.verifications).toBe(1);
  }, 30_000);

  it('makes a skin session verify once more, and then stops asking', async (): Promise<void> => {
    const { browser, harness: active } = await openBrowser();
    active.verification.method = 'minecraft_profile_skin';
    await browser.signInTo('skin-client', 'openid');
    expect(await browser.text('/account')).toContain(english.account.signIn.heading);

    active.verification.method = 'minecraft_online_mode';
    const response = await browser.send(await browser.walk('/account/login', '/account/callback'));

    expect(response.headers.get('location')).toBe('/account');
    expect(browser.verifications).toBe(2);
    expect(await browser.text('/account')).toContain('VerifiedPlayer');
  }, 30_000);

  it('cannot use a code that was issued for the other first-party client', async (): Promise<void> => {
    const { browser: accountBrowser, harness: active } = await openBrowser();
    const { browser: consoleBrowser } = await openBrowser();
    const accountCallback = await accountBrowser.walk('/account/login', '/account/callback');
    const consoleCallback = await consoleBrowser.walk('/developers/login', '/developers/callback');
    const accountCode = accountCallback.searchParams.get('code') ?? '';
    const consoleCode = consoleCallback.searchParams.get('code') ?? '';
    expect(accountCode).not.toBe('');
    expect(consoleCode).not.toBe('');

    // Even with the matching PKCE verifier, the code belongs to the client it was issued for.
    const transaction = decodeURIComponent(consoleBrowser.cookies.get(CONSOLE_OAUTH_COOKIE) ?? '');
    const [, consoleVerifier = ''] = /"verifier":"([^"]+)"/u.exec(transaction) ?? [];
    expect(consoleVerifier).not.toBe('');
    const stolen = await accountBrowser.send('/oauth2/token', {
      client_id: ACCOUNT_CLIENT_ID,
      code: consoleCode,
      code_verifier: consoleVerifier,
      grant_type: 'authorization_code',
      redirect_uri: consoleCallbackUrl(active.issuer),
    });
    expect(stolen.status).toBe(400);
    expect(await stolen.json()).toMatchObject({ error: 'invalid_grant' });

    // Each browser keeps its own valid state and gets the code of the other flow.
    accountCallback.searchParams.set('code', consoleCode);
    consoleCallback.searchParams.set('code', accountCode);
    const account = await accountBrowser.send(accountCallback);
    const console = await consoleBrowser.send(consoleCallback);

    expect(account.headers.get('location')).toBe('/account?signin=failed');
    expect(console.status).toBe(403);
    expect(console.headers.get('location')).toBeNull();
    expect(active.consoleSignIns).toEqual([]);
  }, 30_000);
});

describe('provider sign-out', (): void => {
  const successPath = '/oauth2/logout/success';

  async function signedInBrowser(): Promise<{
    readonly browser: Browser;
    readonly harness: Harness;
    readonly offline: z.infer<typeof tokensSchema>;
    readonly online: z.infer<typeof tokensSchema>;
  }> {
    const { browser, harness: active } = await openBrowser();
    const online = await browser.signInTo('web-client', 'openid profile');
    const offline = await browser.signInTo('offline-client', 'openid profile offline_access');
    expect(grantedClients(active)).toEqual(['offline-client', 'web-client']);
    return { browser, harness: active, offline, online };
  }

  function xsrfOf(page: string): string {
    return /name="xsrf" value="([^"]+)"/u.exec(page)?.[1] ?? '';
  }

  it('changes nothing for a player who stays signed in, and says so', async (): Promise<void> => {
    const { browser, harness: active, online } = await signedInBrowser();

    // An application can start the sign-out and name itself.
    const page = await browser.text('/oauth2/logout?client_id=web-client');
    expect(page).toContain(english.logout.consequences.session);
    expect(page).toContain('keep working');
    const [, decline] =
      /<a class="button button-secondary" href="([^"]+)">Stay signed in<\/a>/u.exec(page) ?? [];
    expect(decline).toBe(successPath);

    const answer = await browser.text(successPath);
    expect(answer).toContain(english.logout.declined.heading);
    expect(answer).not.toContain(english.logoutSuccess.heading);
    expect(grantedClients(active)).toEqual(['offline-client', 'web-client']);
    expect(await userStatus(online.access_token)).toBe(200);
    expect(await browser.text('/account')).toContain('VerifiedPlayer');
  }, 30_000);

  it('tells the truth after the provider form is sent without a confirmation', async (): Promise<void> => {
    const { browser, harness: active } = await signedInBrowser();
    const page = await browser.text('/oauth2/logout?client_id=web-client');

    const declined = await browser.send('/oauth2/logout/confirm', { xsrf: xsrfOf(page) });

    expect(declined.status).toBe(303);
    expect(new URL(requiredLocation(declined)).pathname).toBe(successPath);
    expect(await browser.text(requiredLocation(declined))).toContain(
      english.logout.declined.heading,
    );
    // The provider disconnects the application that asked, which is why declining is a link.
    expect(grantedClients(active)).toEqual(['offline-client']);
  }, 30_000);

  it('disconnects applications without offline access when the player confirms', async (): Promise<void> => {
    const { browser, harness: active, offline, online } = await signedInBrowser();
    const page = await browser.text('/oauth2/logout');

    const forged = await browser.send('/oauth2/logout/confirm', { logout: 'yes', xsrf: 'guess' });
    expect(forged.status).toBe(400);
    expect(await browser.text('/account')).toContain('VerifiedPlayer');

    const confirmed = await browser.send('/oauth2/logout/confirm', {
      logout: 'yes',
      xsrf: xsrfOf(page),
    });

    expect(confirmed.status).toBe(303);
    const answer = await browser.text(requiredLocation(confirmed));
    expect(answer).toContain(english.logoutSuccess.heading);
    expect(answer).not.toContain('href="/developers"');
    expect(grantedClients(active)).toEqual(['offline-client']);
    expect(await userStatus(online.access_token)).toBe(401);
    const refreshed = await browser.send('/oauth2/token', {
      client_id: 'offline-client',
      grant_type: 'refresh_token',
      refresh_token: offline.refresh_token ?? '',
    });
    expect(refreshed.status).toBe(200);
    expect(await browser.text('/account')).toContain(english.account.signIn.heading);
  }, 30_000);

  it('points to the console session, which a sign-out does not end', async (): Promise<void> => {
    const { browser } = await openBrowser();
    browser.cookies.set(DEVELOPER_SESSION_COOKIE, 'ds_session.signature');

    const page = await browser.text(successPath);

    expect(page).toContain(english.logoutSuccess.heading);
    expect(page).toContain('<a href="/developers">Developer Console</a> has its own session');
  }, 30_000);

  async function userStatus(accessToken: string): Promise<number> {
    const response = await fetch(new URL('/api/users/@me', harness?.issuer), {
      headers: { ...proxyHeaders(), authorization: `Bearer ${accessToken}` },
    });
    return response.status;
  }
});
