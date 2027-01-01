import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { describe, expect, it } from 'vitest';

import {
  NOTICE_PAGES,
  noticeUrl,
  type ConsoleNotice,
  type NoticePage,
} from '../../src/api/console/notices.js';
import { escapeHtml } from '../../src/api/html.js';
import { developerCallbackRateLimit } from '../../src/api/rate-limit.js';
import type { DeveloperSessionView } from '../../src/developers/session-service.js';
import { english } from '../../src/locales/en.js';
import {
  appId,
  auditEvents,
  consoleClientId,
  formPost,
  managedApp,
  otherUuid,
  pendingApp,
  useConsoleServers,
  viewerUuid,
  type ConsoleWrite,
} from './support/console-server.js';

describe('Developer Console sign-in', (): void => {
  const buildServer = useConsoleServers();

  it('redirects anonymous developers into the standard authorization flow', async (): Promise<void> => {
    const server = await buildServer({ authenticated: false });
    const response = await server.inject({ method: 'GET', url: '/developers/login' });

    expect(response.statusCode).toBe(303);
    const location = response.headers.location ?? '';
    expect(location).toContain('https://craftlogin.com/oauth2/authorize?');
    expect(location).toContain(`client_id=${consoleClientId}`);
    expect(location).toContain('redirect_uri=https%3A%2F%2Fcraftlogin.com%2Fdevelopers%2Fcallback');
    expect(location).toContain('code_challenge_method=S256');
    expect(location).toContain('scope=openid');
    const cookie = response.headers['set-cookie'] ?? '';
    expect(cookie).toContain('__Secure-craftlogin_console_oauth=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
  });

  it('sends authenticated developers straight to the console', async (): Promise<void> => {
    const server = await buildServer();
    const response = await server.inject({ method: 'GET', url: '/developers/login' });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers');
  });

  it('completes the standard code flow for a developer', async (): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, fetchCalls });
    const response = await signInToConsole(server, { iss: 'https://craftlogin.com' });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers');
    expect(setCookies(response)).toContain('__Host-craftlogin_developer_session=');
    expect(fetchCalls).toEqual([
      'http://127.0.0.1:3000/oauth2/token',
      'http://127.0.0.1:3000/oauth2/userinfo',
    ]);
  });

  it('registers a player at the first console sign-in and records it', async (): Promise<void> => {
    const logs: string[] = [];
    const server = await buildServer({ authenticated: false, developerAccess: 'new', logs });

    const response = await signInToConsole(server);

    expect(response.headers.location).toBe('/developers');
    expect(setCookies(response)).toContain('__Host-craftlogin_developer_session=');
    expect(auditEvents(logs)).toEqual([
      { actorUuid: viewerUuid, event: 'developer_self_registered' },
    ]);
  });

  it('records nothing when an existing developer signs in', async (): Promise<void> => {
    const logs: string[] = [];
    const server = await buildServer({ authenticated: false, logs });

    await signInToConsole(server);

    expect(auditEvents(logs)).toEqual([]);
  });

  it('tells a blocked player why the console is closed and offers no retry loop', async (): Promise<void> => {
    const server = await buildServer({ authenticated: false, developerAccess: 'blocked' });

    const response = await signInToConsole(server);

    expect(response.statusCode).toBe(403);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toContain('This account is blocked.');
    expect(response.body).toContain('A CraftLogin administrator blocked this Minecraft account');
    expect(response.body).toContain(
      '<a href="mailto:contact@craftlogin.com">contact@craftlogin.com</a>',
    );
    expect(response.body).not.toContain('/developers/login');
    expect(setCookies(response)).not.toContain('__Host-craftlogin_developer_session=');
  });

  it('limits callbacks per visitor before they start a token exchange', async (): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, fetchCalls });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const callback = {
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?code=console-code&state=${stateOf(login)}`,
    } as const;
    for (let index = 0; index < developerCallbackRateLimit.max; index += 1) {
      expect((await server.inject(callback)).statusCode).toBe(303);
    }
    const exchanges = fetchCalls.length;

    expect((await server.inject(callback)).statusCode).toBe(429);
    expect(fetchCalls).toHaveLength(exchanges);
    const other = await server.inject({ ...callback, remoteAddress: '198.51.100.9' });
    expect(other.headers.location).toBe('/developers');
  });

  it.each<[string, Record<string, string>]>([
    ['the callback state does not match', { state: 'tampered-state' }],
    ['the callback issuer does not match', { iss: 'https://attacker.example' }],
    ['the provider reports an error', { error: 'access_denied' }],
  ])('stops at a page with a retry when %s', async (_name, query): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, fetchCalls });

    const response = await signInToConsole(server, query);

    expectFailedSignIn(response);
    expect(fetchCalls).toEqual([]);
  });

  it('stops at a page with a retry when the token exchange fails', async (): Promise<void> => {
    const server = await buildServer({ authenticated: false, tokenBehavior: 'failure' });
    const response = await signInToConsole(server);

    expectFailedSignIn(response);
  });

  it('requests only methods that reach the player', async (): Promise<void> => {
    const server = await buildServer({ authenticated: false });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });

    expect(new URL(login.headers.location ?? '').searchParams.get('acr_values')).toBe(
      'urn:craftlogin:minecraft-online-mode urn:craftlogin:microsoft-oauth',
    );
  });

  it.each([
    ['a skin marker', { authenticationMethods: ['minecraft_profile_skin'] }],
    ['no method at all', { authenticationMethods: [] }],
    ['a token for another subject', { idTokenSubject: '223e4567-e89b-42d3-a456-426614174000' }],
  ])('refuses a console session backed by %s', async (_name, overrides): Promise<void> => {
    const server = await buildServer({ authenticated: false, ...overrides });
    const response = await signInToConsole(server);

    expectFailedSignIn(response);
    expect(setCookies(response)).not.toContain('__Host-craftlogin_developer_session=');
  });

  it('says after signing out that the CraftLogin session is still active', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    const response = await server.inject(formPost('/developers/logout'));

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers/signed-out');
    expect(writes).toEqual([['logout', viewerUuid]]);

    const signedOut = await buildServer({ authenticated: false });
    const page = await signedOut.inject({ method: 'GET', url: '/developers/signed-out' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.body).toContain('Your CraftLogin session in this browser is still active');
    expect(page.body).toContain('href="/oauth2/logout"');
  });

  it('stays signed out when the sign-out form is sent twice', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    // Both clicks of a double click carry the cookie the page was opened with.
    const request = {
      ...formPost('/developers/logout'),
      cookies: { '__Host-craftlogin_developer_session': 'signed-test-session' },
    };

    await server.inject(request);
    const second = await server.inject(request);

    // The sign-in page would open the console again without asking.
    expect(second.statusCode).toBe(303);
    expect(second.headers.location).toBe('/developers/signed-out');
    expect(setCookies(second)).toContain('__Host-craftlogin_developer_session=;');
    expect(writes).toEqual([['logout', viewerUuid]]);

    // A form on another site arrives without the cookie, which may belong to a live session.
    const foreign = await server.inject(formPost('/developers/logout'));
    expect(foreign.headers.location).toBe('/developers/signed-out');
    expect(foreign.headers['set-cookie']).toBeUndefined();
  });
});

describe('Developer Console shell', (): void => {
  const buildServer = useConsoleServers();

  it('shows the player, a sign-out form and the developer sections', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    const { body } = await server.inject({ method: 'GET', url: '/developers' });

    expect(body).toContain(`/api/avatars/${viewerUuid}/face`);
    expect(body).toContain('title="VerifiedPlayer">VerifiedPlayer</span>');
    expect(body).toMatch(
      /<form action="\/developers\/logout" method="post">\s*<input type="hidden" name="csrfToken" value="developer-csrf-token">/u,
    );
    expect(linksOf(body)).toEqual(['/developers', '/developers/sessions', '/docs/']);
    expect(body).toMatch(
      /<a href="\/developers" aria-current="page"><svg[\s\S]*?<\/svg>Applications<\/a>/u,
    );
    expect(body).not.toContain(english.developer.navigation.administration);
  });

  it('adds the administration group with the number of waiting reviews', async (): Promise<void> => {
    const server = await buildServer({ pending: { apps: [pendingApp], total: 53 } });
    const { body } = await server.inject({ method: 'GET', url: '/developers/sessions' });

    expect(linksOf(body)).toEqual([
      '/developers',
      '/developers/sessions',
      '/docs/',
      '/developers/admin/reviews',
      '/developers/admin/apps',
      '/developers/admin/developers',
    ]);
    expect(body).toContain('Review queue<span class="side-nav-count">53</span></a>');

    const idle = await buildServer();
    const quiet = await idle.inject({ method: 'GET', url: '/developers/sessions' });
    expect(quiet.body).not.toContain('side-nav-count');
  });

  it('leads back to the list an application was opened from', async (): Promise<void> => {
    const foreignId = '123e4567-e89b-42d3-a456-426614174009';
    const server = await buildServer({ apps: [managedApp, { ...pendingApp, id: foreignId }] });
    const own = await server.inject({ method: 'GET', url: `/developers/apps/${appId}` });
    expect(linksOf(own.body)).toEqual([
      '/developers',
      `/developers/apps/${appId}`,
      `/developers/apps/${appId}/oauth2`,
      `/developers/apps/${appId}/verification`,
    ]);

    const foreign = await server.inject({ method: 'GET', url: `/developers/apps/${foreignId}` });
    expect(linksOf(foreign.body)[0]).toBe('/developers/admin/apps');

    // Both lists have a name of their own, and the way back uses the name of the list it opens.
    const { allApplications, applications } = english.developer.navigation;
    expect(own.body).toContain(`<span class="side-nav-back-label">${applications}</span>`);
    expect(foreign.body).toContain(`<span class="side-nav-back-label">${allApplications}</span>`);
  });
});

describe('Developer Console sessions', (): void => {
  const buildServer = useConsoleServers();
  const sessions: DeveloperSessionView[] = [
    {
      current: true,
      expiresInSeconds: 3_600,
      issuedAtMilliseconds: 1_775_000_000_000,
      networkMatch: true,
      role: 'admin',
      sessionKeyId: 'a'.repeat(64),
      userAgent: 'Current <browser>',
    },
    {
      current: false,
      expiresInSeconds: 1_800,
      issuedAtMilliseconds: 1_774_000_000_000,
      networkMatch: false,
      role: 'admin',
      sessionKeyId: 'b'.repeat(64),
      userAgent: 'Other device',
    },
  ];

  it('lists console sessions with a current badge and revokes a chosen one', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ sessions, writes });

    const page = await server.inject({ method: 'GET', url: '/developers/sessions' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('This device');
    expect(page.body).toContain('Current &lt;browser&gt;');
    expect(page.body).toContain('This network');
    expect(page.body).toContain('Different network');
    expect(page.body).toContain('ends in 30 min');
    expect(page.body).toContain(`name="sessionKey" value="${'b'.repeat(64)}"`);
    expect(page.body).not.toContain(`name="sessionKey" value="${'a'.repeat(64)}"`);

    const revoked = await server.inject(
      formPost('/developers/sessions/revoke', { sessionKey: 'b'.repeat(64) }),
    );
    expect(revoked.statusCode).toBe(303);
    expect(revoked.headers.location).toBe('/developers/sessions?notice=session-revoked');
    expect(writes).toEqual([['revokeByKeyId', viewerUuid, 'b'.repeat(64)]]);

    const missing = await server.inject(
      formPost('/developers/sessions/revoke', { sessionKey: 'c'.repeat(64) }),
    );
    expect(missing.statusCode).toBe(303);
    expect(missing.headers.location).toBe('/developers/sessions?notice=session-not-found');
  });
});

describe('Developer Console access control', (): void => {
  const buildServer = useConsoleServers();
  const app = `/developers/apps/${appId}`;
  const review = `/developers/admin/apps/${appId}/verification`;
  const developer = `/developers/admin/developers/${otherUuid}`;

  const pages = [
    '/developers',
    '/developers/apps/new',
    '/developers/sessions',
    app,
    `${app}/oauth2`,
    `${app}/verification`,
    `${app}/delete`,
    `${app}/secret`,
    `${app}/skin-verification`,
  ];
  const administratorPages = [
    '/developers/admin/reviews',
    '/developers/admin/apps',
    '/developers/admin/developers',
    `${review}/remove`,
    developer,
    `${developer}/block`,
  ];
  type Form = readonly [url: string, fields?: Readonly<Record<string, string>>];
  const forms: readonly Form[] = [
    [
      '/developers/apps',
      { clientType: 'public', name: 'A', redirectUris: 'https://client.example/callback' },
    ],
    [`${app}/delete`],
    [`${app}/icon/delete`],
    [`${app}/redirects`, { redirectUris: 'https://client.example/callback' }],
    [`${app}/skin-verification`, { enabled: 'true' }],
    [`${app}/secret/reset`],
    [`${app}/verification`, { note: 'Please' }],
    ['/developers/sessions/revoke', { sessionKey: 'b'.repeat(64) }],
    ['/developers/logout'],
  ];
  const administratorForms: readonly Form[] = [
    [review, { decision: 'approve', origin: 'queue', revision: '7' }],
    [`${developer}/role`, { role: 'admin' }],
    [`${developer}/verification`, { decision: 'verify' }],
    [`${developer}/block`],
    [`${developer}/unblock`],
  ];

  it('sends every visitor without a session to the sign-in and changes nothing', async (): Promise<void> => {
    // This is also where a developer lands who was blocked in the middle of a session.
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ authenticated: false, writes });

    for (const url of [...pages, ...administratorPages]) {
      const response = await server.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(303);
      expect(response.headers.location, url).toBe('/developers/login');
    }
    for (const [url, fields] of [...forms, ...administratorForms]) {
      const response = await server.inject(formPost(url, fields));
      expect(response.statusCode, url).toBe(303);
      expect(response.headers.location, url).toBe(
        url === '/developers/logout' ? '/developers/signed-out' : '/developers/login',
      );
    }
    expect(writes).toEqual([]);
  });

  it('refuses every form without CSRF proof before it looks at anything else', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    // Without administrator rights and without an application: the token still comes first.
    const server = await buildServer({ apps: [], role: 'developer', writes });

    for (const [url, fields] of [...forms, ...administratorForms]) {
      const response = await server.inject(formPost(url, { ...fields, csrfToken: 'wrong' }));
      expect(response.statusCode, url).toBe(403);
      expect(response.body, url).toContain(english.api.errors.csrfInvalid);
      const missing = await server.inject({
        ...formPost(url),
        payload: new URLSearchParams({ ...fields }).toString(),
      });
      expect([400, 403], url).toContain(missing.statusCode);
    }
    expect(writes).toEqual([]);
  });

  it('keeps administration away from developers', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const reads: ConsoleWrite[] = [];
    const server = await buildServer({ reads, role: 'developer', writes });

    for (const url of administratorPages) {
      const response = await server.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(403);
      expect(response.body, url).toContain(english.api.errors.administratorRequired);
    }
    for (const [url, fields] of administratorForms) {
      const response = await server.inject(formPost(url, fields));
      expect(response.statusCode, url).toBe(403);
      expect(response.body, url).toContain(english.api.errors.administratorRequired);
    }
    expect(reads).toEqual([]);
    expect(writes).toEqual([]);
  });

  it('answers every page with private, uncached HTML', async (): Promise<void> => {
    const server = await buildServer({
      apps: [{ ...managedApp, clientType: 'confidential', verification: 'verified' }],
    });
    for (const url of [...pages, ...administratorPages]) {
      const response = await server.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(200);
      expect(response.headers['cache-control'], url).toBe('no-store');
      expect(response.headers['content-security-policy'], url).toContain("default-src 'none'");
      expect(response.headers['x-frame-options'], url).toBe('DENY');
    }
  });

  it('changes nothing for a GET or HEAD request to the address of a form', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    for (const [url] of [...forms, ...administratorForms]) {
      for (const method of ['GET', 'HEAD'] as const) {
        await server.inject({ method, url });
      }
    }
    expect(writes).toEqual([]);
  });
});

describe('Developer Console addresses', (): void => {
  const buildServer = useConsoleServers();
  const subjects: Partial<Record<NoticePage, string>> = {
    developer: otherUuid,
    general: appId,
    oauth2: appId,
    verification: appId,
  };
  const messages: Readonly<Record<ConsoleNotice, string>> = english.developer.notices;

  it('shows every notice on the page it belongs to', async (): Promise<void> => {
    const server = await buildServer();
    const shown = new Set<string>();
    const pages = Object.keys(NOTICE_PAGES).filter(
      (page): page is NoticePage => page in NOTICE_PAGES,
    );
    for (const page of pages) {
      for (const notice of NOTICE_PAGES[page].notices) {
        const url = noticeUrl(page, notice, subjects[page]);
        const response = await server.inject({ method: 'GET', url });
        expect(response.statusCode, url).toBe(200);
        expect(response.body, url).toContain(escapeHtml(messages[notice]));
        shown.add(notice);
      }
    }
    // A message without a page would never be read.
    expect([...shown].toSorted()).toEqual(Object.keys(messages).toSorted());
  });

  it('opens a page without a message when the address names an unknown notice', async (): Promise<void> => {
    const server = await buildServer();
    const { body: plain } = await server.inject({ method: 'GET', url: '/developers' });
    for (const notice of [
      // Bookmarks from before the console got its own pages carry these.
      'not-found',
      'skin-verification-enabled',
      // Belongs to another page.
      'icon-saved',
      'constructor',
      '%3Cscript%3E',
    ]) {
      const response = await server.inject({ method: 'GET', url: `/developers?notice=${notice}` });
      expect(response.statusCode, notice).toBe(200);
      expect(response.body, notice).toBe(plain);
    }
    const lost = `/developers/apps/${appId}?notice=gone&lost=label`;
    const response = await server.inject({ method: 'GET', url: lost });
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain('role="status"');
  });

  it('refuses a parameter or a page number the address cannot have', async (): Promise<void> => {
    const server = await buildServer();
    for (const url of [
      `/developers?notice=${'a'.repeat(65)}`,
      '/developers?notice=app-deleted&notice=role-saved',
      '/developers?lost=label',
      '/developers/sessions?extra=1',
      `/developers/apps/${appId}?notice=icon-saved&lost=everything`,
      '/developers/admin/apps?page=0',
      '/developers/admin/apps?page=-1',
      '/developers/admin/apps?page=01',
      '/developers/admin/apps?page=1e3',
      '/developers/admin/apps?page=1.5',
      '/developers/admin/apps?page=9999999',
      '/developers/admin/apps?q=a&q=b',
      `/developers/admin/apps?q=${'a'.repeat(101)}`,
      '/developers/admin/developers?page=',
      '/developers/admin/developers?filter=all',
      `/developers/admin/developers?q=${'a'.repeat(65)}`,
    ]) {
      expect((await server.inject({ method: 'GET', url })).statusCode, url).toBe(400);
    }
  });
});

/** Addresses in the sidebar, in order. */
function linksOf(body: string): string[] {
  const navigation = /<nav class="side-nav"[\s\S]*?<\/nav>/u.exec(body)?.[0] ?? '';
  return [...navigation.matchAll(/ href="([^"]+)"/gu)].map((match) => match[1] ?? '');
}

// A page, not a redirect: restarting on its own would trap a player who pressed Cancel.
function expectFailedSignIn(response: LightMyRequestResponse): void {
  expect(response.statusCode).toBe(403);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.headers.location).toBeUndefined();
  expect(response.body).toContain(english.developer.signInFailed.heading);
  expect(response.body).toContain('href="/developers/login"');
}

async function signInToConsole(
  server: FastifyInstance,
  query: Readonly<Record<string, string>> = {},
): Promise<LightMyRequestResponse> {
  const login = await server.inject({ method: 'GET', url: '/developers/login' });
  const parameters = new URLSearchParams({ code: 'console-code', state: stateOf(login), ...query });
  return await server.inject({
    headers: { cookie: cookiePair(login.headers['set-cookie']) },
    method: 'GET',
    url: `/developers/callback?${parameters.toString()}`,
  });
}

function stateOf(login: LightMyRequestResponse): string {
  const state = new URL(login.headers.location ?? '').searchParams.get('state');
  expect(state).toBeTypeOf('string');
  return state ?? '';
}

function cookiePair(setCookie: string | string[] | undefined): string {
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  const pair = first?.split(';')[0];
  if (pair === undefined) {
    throw new Error('Expected a developer login cookie');
  }
  return pair;
}

function setCookies(response: LightMyRequestResponse): string {
  const setCookie = response.headers['set-cookie'];
  return Array.isArray(setCookie) ? setCookie.join(';') : (setCookie ?? '');
}
