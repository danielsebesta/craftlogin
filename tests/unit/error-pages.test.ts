import type { InjectOptions } from 'fastify';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  renderAccountDeletedPage,
  renderAccountDeletionFailedPage,
  renderAccountSignInPage,
} from '../../src/api/account-page.js';
import {
  renderConsoleSignedOutPage,
  renderConsoleSignInFailedPage,
  renderDeveloperBlockedPage,
} from '../../src/api/console/access-pages.js';
import { renderErrorPage } from '../../src/api/error-page.js';
import { renderSignedOutPage } from '../../src/api/logout-page.js';
import { renderMicrosoftOAuthResultPage } from '../../src/api/microsoft-oauth-result-page.js';
import {
  authorizeRateLimit,
  consoleRateLimit,
  developerAppUpdateRateLimit,
  logoutRateLimit,
  publicOidcRateLimit,
} from '../../src/api/rate-limit.js';
import { english } from '../../src/locales/en.js';
import { formPost, useConsoleServers } from './support/console-server.js';

// What Chromium sends for a navigation. Firefox and Safari also start with text/html.
const BROWSER_ACCEPT =
  'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
const strings = english.errorPage;
type PageContext = Parameters<typeof renderSignedOutPage>[0];

const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

function navigation(request: InjectOptions): InjectOptions {
  return { ...request, headers: { ...request.headers, accept: BROWSER_ACCEPT } };
}

describe('buttons of message pages', (): void => {
  function outcomePage(render: (context: PageContext) => void): string {
    const context = { body: '', set: (): void => undefined, type: '' };
    render(context);
    return context.body;
  }

  const homeLink =
    /<a class="button button-secondary" href="\/"><svg [^>]*class="button-icon"[^>]*>.*?<\/svg>Back to CraftLogin<\/a>/su;

  it.each([
    ['not found', renderErrorPage({ message: '', path: '/nothing', statusCode: 404 })],
    ['failure', renderErrorPage({ message: '', path: '/', statusCode: 500 })],
    ['account deleted', renderAccountDeletedPage()],
    ['blocked developer', renderDeveloperBlockedPage()],
    [
      'signed out',
      outcomePage((page): void => {
        renderSignedOutPage(page, { consoleSession: false });
      }),
    ],
    ['unknown Microsoft sign-in', renderMicrosoftOAuthResultPage({ kind: 'expired' })],
  ])('offer only the way home after %s', (_name, html): void => {
    expect(actionsOf(html)).toMatch(homeLink);
    expect(waysBack(html)).toContain('/');
    expect(actionsOf(html)).not.toContain('class="button"');
  });

  it.each([
    ['a failed account deletion', renderAccountDeletionFailedPage(), 'Try again', false],
    ['a failed console sign-in', renderConsoleSignInFailedPage(), 'Sign in again', true],
    ['leaving the console', renderConsoleSignedOutPage(), 'Sign out of CraftLogin', true],
    [
      'an account page without a session',
      renderAccountSignInPage({ failed: false }),
      'Sign in with Minecraft',
      false,
    ],
    [
      'an expired Microsoft sign-in',
      renderMicrosoftOAuthResultPage({ interactionId: 'request', kind: 'expired' }),
      'Use another method',
      false,
    ],
  ])('fill the next step after %s', (_name, html, label, home): void => {
    const filled = actionsOf(html).match(/<a class="button" .*?<\/a>/gsu) ?? [];

    expect(filled).toHaveLength(1);
    expect(filled[0]).toContain(`${label}</a>`);
    expect(homeLink.test(actionsOf(html))).toBe(home);
  });

  it('do not fill a way back into a section', (): void => {
    for (const path of ['/account/delete', '/developers/apps']) {
      const html = renderErrorPage({ message: 'No.', path, statusCode: 403 });
      expect(actionsOf(html)).toMatch(/<a class="button button-secondary" href="[^"]+">Back to/u);
      expect(actionsOf(html)).not.toContain('class="button"');
    }
  });
});

function actionsOf(html: string): string {
  return /<div class="consent-actions">.*?<\/div>/su.exec(html)?.[0] ?? '';
}

/** The addresses of the links and buttons in the card. */
function waysBack(html: string): string[] {
  const card = /<section class="card consent-card".*?<\/section>/su.exec(html)?.[0] ?? '';
  return [...card.matchAll(/href="([^"]+)"/gu)].map((match): string => match[1] ?? '');
}

describe('errors on page addresses', (): void => {
  const buildServer = useConsoleServers();

  it.each([
    {
      heading: strings.notFound.heading,
      name: 'an unknown address',
      request: { method: 'GET', url: '/nothing?secret=value' },
      statusCode: 404,
      wayBack: '/',
    },
    {
      heading: strings.forbidden,
      lead: english.api.errors.administratorRequired,
      name: 'an administrator page opened by a developer',
      request: { method: 'GET', url: '/developers/admin/apps' },
      statusCode: 403,
      wayBack: '/developers',
    },
    {
      heading: strings.forbidden,
      lead: english.api.errors.csrfInvalid,
      name: 'a form from an earlier session',
      request: formPost('/developers/logout', { csrfToken: 'stale' }),
      statusCode: 403,
      wayBack: '/developers',
    },
    {
      heading: strings.rejected,
      name: 'a malformed form',
      request: { ...formPost('/account/revoke'), payload: 'client=nobody' },
      statusCode: 400,
      wayBack: '/account',
    },
    {
      heading: strings.internal.heading,
      name: 'a failure',
      // The test server has no interaction service, so its error text would be a leak.
      request: { method: 'GET', url: '/interaction/any-interaction' },
      statusCode: 500,
      wayBack: '/',
    },
  ] as const)('answers a browser with a page for $name', async (testCase): Promise<void> => {
    const server = await buildServer({ role: 'developer' });

    const response = await server.inject(navigation(testCase.request));

    expect(response.statusCode).toBe(testCase.statusCode);
    expect(response.headers).toMatchObject({
      'cache-control': 'no-store',
      'content-type': 'text/html; charset=utf-8',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
    });
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    expect(response.headers['permissions-policy']).toContain('camera=()');
    expect(response.headers['strict-transport-security']).toContain('max-age=');
    expect(response.headers['content-security-policy-report-only']).toContain('report-uri');
    expect(response.body).toContain(`<h1 id="message-heading">${testCase.heading}</h1>`);
    if ('lead' in testCase) {
      expect(response.body).toContain(testCase.lead);
    }
    expect(waysBack(response.body)).toEqual([testCase.wayBack]);
    for (const internal of ['Unexpected', 'secret=value', 'any-interaction', 'node_modules']) {
      expect(response.body, internal).not.toContain(internal);
    }

    const headers = 'headers' in testCase.request ? testCase.request.headers : {};
    for (const accept of [undefined, '*/*', 'application/json', 'application/json, text/html']) {
      const script = await server.inject({
        ...testCase.request,
        headers: { ...headers, ...(accept === undefined ? {} : { accept }) },
      });
      expect(script.statusCode, accept).toBe(testCase.statusCode);
      expect(errorSchema.parse(script.json()).error.code, accept).not.toBe('');
    }
  });

  it.each([
    ['/api/apps', 401],
    ['/api/nothing', 404],
    ['/api', 404],
    ['/oauth2/nothing', 404],
    ['/oauth2/authorize/request/more', 404],
    ['/oauth2/logout/other', 404],
    ['/oauth2/token', 404],
    ['/.well-known/nothing', 404],
    ['/health', 500],
    // The route decides, however the address is spelled.
    ['/%61pi/apps', 401],
  ])('answers %s with JSON even in a browser', async (url, statusCode): Promise<void> => {
    const server = await buildServer({ authenticated: false });

    const response = await server.inject(navigation({ method: 'GET', url }));

    expect(response.statusCode).toBe(statusCode);
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(errorSchema.parse(response.json()).error.message).not.toBe('');
  });

  it.each([
    [1, 'Wait about a minute, then try again.'],
    [60, 'Wait about a minute, then try again.'],
    [61, 'Try again in about 2 minutes.'],
    [1_440, 'Try again in about 24 minutes.'],
    [3_290, 'Try again in about an hour.'],
    [3_600, 'Try again in about an hour.'],
  ])('names a wait of %d seconds', (retryAfterSeconds, sentence): void => {
    const page = renderErrorPage({ message: '', path: '/', retryAfterSeconds, statusCode: 429 });

    expect(page).toContain(`<p class="lead">${sentence}</p>`);
  });

  it('tells a developer how long an hourly limit lasts', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    // Forms that fail count as well.
    const save = navigation(formPost('/developers/apps/unknown/redirects'));
    for (let index = 0; index < developerAppUpdateRateLimit.max; index += 1) {
      expect((await server.inject(save)).statusCode).not.toBe(429);
    }

    const limited = await server.inject(save);

    expect(limited.statusCode).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(3_500);
    expect(limited.body).toContain('Try again in about an hour.');
  });

  describe('on the OAuth addresses that a player opens', (): void => {
    const pages = [
      ['GET', '/oauth2/authorize?client_id=any', authorizeRateLimit.max],
      ['GET', '/oauth2/authorize/request', authorizeRateLimit.max],
      ['GET', '/oauth2/logout', logoutRateLimit.max],
      ['POST', '/oauth2/logout/confirm', logoutRateLimit.max],
      ['GET', '/oauth2/logout/success', publicOidcRateLimit.max],
    ] as const;
    const endpoints = [
      ['POST', '/oauth2/token'],
      ['POST', '/oauth2/introspect'],
      ['POST', '/oauth2/revoke'],
      ['POST', '/oauth2/par'],
      ['GET', '/oauth2/userinfo'],
      ['GET', '/oauth2/jwks'],
    ] as const;

    it.each(pages)(
      'shows the limit of %s %s as a page',
      async (method, url, max): Promise<void> => {
        const server = await buildServer({ authenticated: false });
        await Promise.all(Array.from({ length: max }, () => server.inject({ method, url })));

        const page = await server.inject(navigation({ method, url }));

        expect(page.statusCode).toBe(429);
        expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
        expect(page.headers['cache-control']).toBe('no-store');
        expect(page.body).toContain(strings.rateLimited.heading);
        expect(page.body).toContain('Wait about a minute, then try again.');
        expect(waysBack(page.body)).toEqual(['/']);
        const script = await server.inject({ headers: { accept: '*/*' }, method, url });
        expect(errorSchema.parse(script.json()).error.code).toBe('rate_limited');
      },
    );

    it('shows a failure as a page there and as JSON everywhere else', async (): Promise<void> => {
      const server = await buildServer({
        authenticated: false,
        oidcHandler: () => Promise.reject(new Error('connect ECONNREFUSED redis-internal:6379')),
      });

      for (const [method, url] of pages) {
        const page = await server.inject(navigation({ method, url }));
        expect(page.statusCode, url).toBe(500);
        expect(page.headers, url).toMatchObject({
          'cache-control': 'no-store',
          'content-type': 'text/html; charset=utf-8',
          'x-content-type-options': 'nosniff',
          'x-frame-options': 'DENY',
        });
        expect(page.headers['content-security-policy']).toContain("default-src 'none'");
        expect(page.body).toContain(strings.internal.heading);
        expect(page.body).not.toContain('redis-internal');
        const script = await server.inject({ method, url });
        expect(script.json(), url).toMatchObject({ error: 'server_error' });
      }
      for (const [method, url] of endpoints) {
        const response = await server.inject(navigation({ method, url }));
        expect(response.statusCode, url).toBe(500);
        expect(response.json(), url).toMatchObject({ error: 'server_error' });
      }
    });
  });

  it('counts the console and the application API of one address together', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    // Pages without a limit of their own, one with its own limit, and the API.
    const urls = ['/developers', '/developers/sessions', '/developers/login', '/api/apps'];
    const from = (remoteAddress: string, url: string): InjectOptions =>
      navigation({ method: 'GET', remoteAddress, url });

    for (let index = 0; index < consoleRateLimit.max; index += 1) {
      const url = urls[index % urls.length] ?? '';
      const response = await server.inject(from('203.0.113.7', url));
      expect(response.statusCode, `${url} ${index.toString()}`).toBeLessThan(400);
    }

    const page = await server.inject(from('203.0.113.7', '/developers/sessions'));
    expect(page.statusCode).toBe(429);
    expect(Number(page.headers['retry-after'])).toBeGreaterThan(0);
    expect(page.body).toContain(strings.rateLimited.heading);
    expect(page.body).toContain('Wait about a minute, then try again.');
    expect(waysBack(page.body)).toEqual(['/developers']);
    // The console itself is over the limit as well, so it is no way back.
    const start = await server.inject(from('203.0.113.7', '/developers'));
    expect(waysBack(start.body)).toEqual(['/']);
    const api = await server.inject(from('203.0.113.7', '/api/apps'));
    expect(api.statusCode).toBe(429);
    expect(errorSchema.parse(api.json()).error.code).toBe('rate_limited');

    // Other visitors, public pages and public icons are not affected.
    expect((await server.inject(from('203.0.113.8', '/developers'))).statusCode).toBe(200);
    expect((await server.inject(from('203.0.113.7', '/privacy'))).statusCode).toBe(200);
    const icon = await server.inject(from('203.0.113.7', '/api/apps/cl_developer_console/icon'));
    expect(icon.statusCode).toBe(500);
  });
});
