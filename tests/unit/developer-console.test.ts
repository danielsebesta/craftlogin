import type { IncomingMessage, ServerResponse } from 'node:http';

import type { FastifyInstance } from 'fastify';
import { createCanvas } from '@napi-rs/canvas';
import { afterEach, describe, expect, it } from 'vitest';

import type { DeveloperAuthentication } from '../../src/api/developer-authentication.js';
import { ApiError } from '../../src/api/errors.js';
import { escapeHtml } from '../../src/api/html.js';
import { developerCallbackRateLimit } from '../../src/api/rate-limit.js';
import { createApiServer } from '../../src/api/server.js';
import { APP_ICON_MAX_BYTES } from '../../src/developers/app-icon.js';
import type { ManagedApp } from '../../src/developers/app-management.js';
import type { DeveloperRole } from '../../src/developers/developer-repository.js';
import type {
  AuthenticatedDeveloperSession,
  DeveloperSessionView,
} from '../../src/developers/session-service.js';
import { english } from '../../src/locales/en.js';
import type { MinecraftPlayerLookup } from '../../src/mojang/client.js';
import { redirectUriListSchema } from '../../src/oauth/redirect-uri.js';

const developerSession: AuthenticatedDeveloperSession = {
  csrfToken: 'developer-csrf-token',
  expiresInSeconds: 3_600,
  role: 'admin',
  sessionId: `ds_${'a'.repeat(43)}`,
  userUuid: '123e4567-e89b-42d3-a456-426614174000',
};

const consoleClientId = 'cl_console-test-client';
const appId = '123e4567-e89b-42d3-a456-426614174001';

describe('Developer Console', (): void => {
  const servers: FastifyInstance[] = [];

  afterEach(async (): Promise<void> => {
    await Promise.all(
      servers.splice(0).map(async (server): Promise<void> => {
        await server.close();
      }),
    );
  });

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
    const server = await buildServer({ authenticated: true });
    const response = await server.inject({ method: 'GET', url: '/developers/login' });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers');
  });

  it('completes the standard code flow for an allowlisted developer', async (): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, allowlisted: true, fetchCalls });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const state = new URL(login.headers.location ?? '').searchParams.get('state');
    expect(state).toBeTypeOf('string');
    const response = await server.inject({
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?code=console-code&state=${state ?? ''}&iss=${encodeURIComponent('https://craftlogin.com')}`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers');
    expect(setCookies(response.headers['set-cookie'])).toContain(
      '__Host-craftlogin_developer_session=',
    );
    expect(fetchCalls).toEqual([
      'http://127.0.0.1:3000/oauth2/token',
      'http://127.0.0.1:3000/oauth2/userinfo',
    ]);
  });

  it('shows the access-denied page when the Minecraft account is not allowlisted', async (): Promise<void> => {
    const server = await buildServer({ authenticated: false });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const state = new URL(login.headers.location ?? '').searchParams.get('state');
    const response = await server.inject({
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?code=console-code&state=${state ?? ''}`,
    });

    expect(response.statusCode).toBe(403);
    expect(response.body).toContain('This account is not on the list.');
    expect(response.body).toContain('class="card consent-card"');
    expect(response.body).toContain('href="/assets/interaction.css"');
    expect(response.body).not.toContain('href="/assets/developer.css"');
    expect(setCookies(response.headers['set-cookie'])).not.toContain(
      '__Host-craftlogin_developer_session=',
    );
  });

  it('limits callbacks per visitor before they start a token exchange', async (): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, allowlisted: true, fetchCalls });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const state = new URL(login.headers.location ?? '').searchParams.get('state');
    const callback = {
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?code=console-code&state=${state ?? ''}`,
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

  it('restarts the login when the callback state does not match', async (): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, allowlisted: true, fetchCalls });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const response = await server.inject({
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: '/developers/callback?code=console-code&state=tampered-state',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers/login');
    expect(fetchCalls).toEqual([]);
  });

  it('restarts the login when the callback issuer does not match', async (): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, allowlisted: true, fetchCalls });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const state = new URL(login.headers.location ?? '').searchParams.get('state');
    const response = await server.inject({
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?code=console-code&state=${state ?? ''}&iss=${encodeURIComponent('https://attacker.example')}`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers/login');
    expect(fetchCalls).toEqual([]);
  });

  it('restarts the login when the provider reports an error', async (): Promise<void> => {
    const fetchCalls: string[] = [];
    const server = await buildServer({ authenticated: false, allowlisted: true, fetchCalls });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const state = new URL(login.headers.location ?? '').searchParams.get('state');
    const response = await server.inject({
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?error=access_denied&state=${state ?? ''}`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers/login');
    expect(fetchCalls).toEqual([]);
  });

  it('requests only methods that reach the player', async (): Promise<void> => {
    const server = await buildServer({ authenticated: false, allowlisted: true });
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
    const server = await buildServer({ authenticated: false, allowlisted: true, ...overrides });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const state = new URL(login.headers.location ?? '').searchParams.get('state');
    const response = await server.inject({
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?code=console-code&state=${state ?? ''}`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers/login');
    expect(setCookies(response.headers['set-cookie'])).not.toContain(
      '__Host-craftlogin_developer_session=',
    );
  });

  it('explains the risk and switches skin sign-in through a CSRF-protected form', async (): Promise<void> => {
    const skinVerificationCalls: { enabled: boolean; id: string; role: string }[] = [];
    const server = await buildServer({ authenticated: true, skinVerificationCalls });

    const page = await server.inject({
      method: 'GET',
      url: `/developers/apps/${appId}/skin-verification`,
    });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(escapeHtml(english.developer.app.skinRisk));
    expect(page.body).toContain('name="enabled" value="true"');

    const rejected = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=wrong&enabled=true',
      url: `/developers/apps/${appId}/skin-verification`,
    });
    expect(rejected.statusCode).toBe(403);
    expect(skinVerificationCalls).toEqual([]);

    const saved = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `csrfToken=${encodeURIComponent(developerSession.csrfToken)}&enabled=true`,
      url: `/developers/apps/${appId}/skin-verification`,
    });
    expect(saved.statusCode).toBe(303);
    expect(saved.headers.location).toBe('/developers?notice=skin-verification-enabled');
    expect(skinVerificationCalls).toEqual([
      { enabled: true, id: appId, role: developerSession.role },
    ]);
  });

  it('offers to turn off skin sign-in once it is on', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true, skinVerificationEnabled: true });

    const page = await server.inject({
      method: 'GET',
      url: `/developers/apps/${appId}/skin-verification`,
    });

    expect(page.body).toContain('name="enabled" value="false"');
  });

  it('restarts the login when the token exchange fails', async (): Promise<void> => {
    const server = await buildServer({
      authenticated: false,
      allowlisted: true,
      tokenBehavior: 'failure',
    });
    const login = await server.inject({ method: 'GET', url: '/developers/login' });
    const state = new URL(login.headers.location ?? '').searchParams.get('state');
    const response = await server.inject({
      headers: { cookie: cookiePair(login.headers['set-cookie']) },
      method: 'GET',
      url: `/developers/callback?code=console-code&state=${state ?? ''}`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers/login');
  });

  it('lists console sessions with a current badge and revokes a chosen one', async (): Promise<void> => {
    const sessionList: DeveloperSessionView[] = [
      {
        current: true,
        expiresInSeconds: 3_600,
        networkMatch: true,
        issuedAtMilliseconds: 1_775_000_000_000,
        role: 'admin',
        sessionKeyId: 'a'.repeat(64),
        userAgent: 'Current <browser>',
      },
      {
        current: false,
        expiresInSeconds: 1_800,
        networkMatch: false,
        issuedAtMilliseconds: 1_774_000_000_000,
        role: 'admin',
        sessionKeyId: 'b'.repeat(64),
        userAgent: 'Other device',
      },
    ];
    const revokeCalls: { sessionKey: string; userUuid: string }[] = [];
    const server = await buildServer({ authenticated: true, revokeCalls, sessionList });

    const dashboard = await server.inject({ method: 'GET', url: '/developers' });
    expect(dashboard.statusCode).toBe(200);
    expect(dashboard.body).toContain('Console sessions');
    expect(dashboard.body).toContain('This device');
    expect(dashboard.body).toContain('Current &lt;browser&gt;');
    expect(dashboard.body).toContain('This network');
    expect(dashboard.body).toContain('Different network');
    expect(dashboard.body).toContain(`name="sessionKey" value="${'b'.repeat(64)}"`);
    expect(dashboard.body).not.toContain(`name="sessionKey" value="${'a'.repeat(64)}"`);

    const revoked = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `csrfToken=${developerSession.csrfToken}&sessionKey=${'b'.repeat(64)}`,
      url: '/developers/sessions/revoke',
    });
    expect(revoked.statusCode).toBe(303);
    expect(revoked.headers.location).toBe('/developers?notice=session-revoked');
    expect(revokeCalls).toEqual([
      { sessionKey: 'b'.repeat(64), userUuid: developerSession.userUuid },
    ]);

    const missing = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `csrfToken=${developerSession.csrfToken}&sessionKey=${'c'.repeat(64)}`,
      url: '/developers/sessions/revoke',
    });
    expect(missing.statusCode).toBe(303);
    expect(missing.headers.location).toBe('/developers?notice=not-found');
  });

  it('lists an unverified application with a request link for its owner', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true, role: 'developer' });
    const response = await server.inject({ method: 'GET', url: '/developers' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('class="console-workspace"');
    expect(response.body).toContain('class="app-grid"');
    expect(response.body).toContain('class="card card-flush app-card"');
    expect(response.body).toContain('<article>');
    expect(response.body).toContain('Not verified');
    expect(response.body).toContain(
      'href="/developers/apps/123e4567-e89b-42d3-a456-426614174001/verification"',
    );
    expect(response.body).toContain('Request verification');
    expect(response.body).toContain('href="/docs/"');
    expect(response.body).not.toContain('Verification requests');
  });

  it('renders the request form for an unverified application', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true, role: 'developer' });
    const response = await server.inject({
      method: 'GET',
      url: '/developers/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Request application verification?');
    expect(response.body).toContain('name="note"');
    expect(response.body).toContain(
      'action="/developers/apps/123e4567-e89b-42d3-a456-426614174001/verification"',
    );
  });

  it('refuses the request form once an application is queued or verified', async (): Promise<void> => {
    const queued = await buildServer({
      appVerification: 'requested',
      authenticated: true,
      role: 'developer',
    });
    const refused = await queued.inject({
      method: 'GET',
      url: '/developers/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });

    expect(refused.statusCode).toBe(303);
    expect(refused.headers.location).toBe('/developers?notice=verification-unavailable');
  });

  it('records a verification request with its note', async (): Promise<void> => {
    const requests: { actorUuid: string; id: string; note?: string }[] = [];
    const server = await buildServer({
      authenticated: true,
      requests,
      role: 'developer',
    });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&note=Used+by+the+community+wiki',
      url: '/developers/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=verification-requested');
    expect(requests).toEqual([
      {
        actorUuid: developerSession.userUuid,
        id: '123e4567-e89b-42d3-a456-426614174001',
        note: 'Used by the community wiki',
      },
    ]);
  });

  it('drops a whitespace-only note and reports an application that is no longer requestable', async (): Promise<void> => {
    const requests: { actorUuid: string; id: string; note?: string }[] = [];
    const server = await buildServer({
      authenticated: true,
      requestOutcome: 'unavailable',
      requests,
      role: 'developer',
    });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&note=+%0A+',
      url: '/developers/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=verification-unavailable');
    expect(requests).toEqual([
      { actorUuid: developerSession.userUuid, id: '123e4567-e89b-42d3-a456-426614174001' },
    ]);
  });

  it('rejects control characters in a verification note', async (): Promise<void> => {
    const requests: { actorUuid: string; id: string; note?: string }[] = [];
    const server = await buildServer({ authenticated: true, requests, role: 'developer' });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&note=Line%00break',
      url: '/developers/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=invalid-form');
    expect(requests).toEqual([]);
  });

  it('reviews a pending request from the administration queue', async (): Promise<void> => {
    const decisions: { decision: string; id: string; revision: number }[] = [];
    const server = await buildServer({
      appVerification: 'requested',
      authenticated: true,
      decisions,
      verificationNote: 'Community wiki used by 500 players',
    });
    const dashboard = await server.inject({ method: 'GET', url: '/developers' });
    expect(dashboard.body).toContain('Verification requests');
    expect(dashboard.body).toContain('Review pending');
    expect(dashboard.body).toContain('Community wiki used by 500 players');
    expect(dashboard.body).toContain('name="revision" value="0"');

    const approved = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&decision=approve&revision=0',
      url: '/developers/admin/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });
    expect(approved.statusCode).toBe(303);
    expect(approved.headers.location).toBe('/developers?notice=verification-approved');
    expect(decisions).toEqual([
      { decision: 'approve', id: '123e4567-e89b-42d3-a456-426614174001', revision: 0 },
    ]);
  });

  it('rejects an unknown decision without touching the application', async (): Promise<void> => {
    const decisions: { decision: string; id: string; revision: number }[] = [];
    const server = await buildServer({ authenticated: true, decisions });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&decision=destroy&revision=0',
      url: '/developers/admin/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=invalid-form');
    expect(decisions).toEqual([]);
  });

  it('withdraws an existing application verification', async (): Promise<void> => {
    const decisions: { decision: string; id: string; revision: number }[] = [];
    const server = await buildServer({
      appVerification: 'verified',
      authenticated: true,
      decisions,
    });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&decision=revoke&revision=0',
      url: '/developers/admin/apps/123e4567-e89b-42d3-a456-426614174001/verification',
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=verification-revoked');
    expect(decisions).toEqual([
      { decision: 'revoke', id: '123e4567-e89b-42d3-a456-426614174001', revision: 0 },
    ]);
  });

  it('shows a verified badge for a verified application', async (): Promise<void> => {
    const server = await buildServer({ appVerification: 'verified', authenticated: true });
    const response = await server.inject({ method: 'GET', url: '/developers' });

    expect(response.body).toContain('verification-badge-verified');
    expect(response.body).toContain('Verified');
  });

  it('renders the application owner avatar and nickname for an administrator', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true });
    const dashboard = await server.inject({ method: 'GET', url: '/developers' });

    expect(dashboard.statusCode).toBe(200);
    expect(dashboard.body).toContain('<dt>Owner</dt>');
    expect(dashboard.body).toContain('class="app-owner-chip"');
    expect(dashboard.body).toContain(
      `/api/avatars/${developerSession.userUuid}/face?size=32&amp;layers=all`,
    );
    expect(dashboard.body).toContain('class="app-owner-name">VerifiedPlayer</span>');
  });

  it('verifies and unverifies a developer from the administration panel', async (): Promise<void> => {
    const verificationChanges: { uuid: string; verified: boolean }[] = [];
    const server = await buildServer({
      authenticated: true,
      developerVerified: true,
      verificationChanges,
    });
    const dashboard = await server.inject({ method: 'GET', url: '/developers' });
    expect(dashboard.body).toContain('Verified developer');

    const removed = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&decision=revoke',
      url: `/developers/admin/developers/${developerSession.userUuid}/verification`,
    });
    expect(removed.statusCode).toBe(303);
    expect(removed.headers.location).toBe('/developers?notice=developer-unverified');
    expect(verificationChanges).toEqual([{ uuid: developerSession.userUuid, verified: false }]);
  });

  it('reports a developer verification decision that no longer applies', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true, setVerifiedOutcome: false });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token&decision=verify',
      url: `/developers/admin/developers/${developerSession.userUuid}/verification`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=verification-unavailable');
  });

  it('shows the application icon and its management link on the dashboard', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true, iconHash: 'd'.repeat(64) });
    const response = await server.inject({ method: 'GET', url: '/developers' });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('class="app-card-icon"');
    expect(response.body).toContain(`/api/apps/cl_local-map/icon?v=${'d'.repeat(64)}`);
    expect(response.body).toContain(`href="/developers/apps/${appId}/icon"`);
  });

  it('renders the icon page with an upload form and the current preview', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true, iconHash: 'a'.repeat(64) });
    const response = await server.inject({
      method: 'GET',
      url: `/developers/apps/${appId}/icon`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('enctype="multipart/form-data"');
    expect(response.body).toContain('type="file"');
    expect(response.body).toContain(`/api/apps/cl_local-map/icon?v=${'a'.repeat(64)}`);
    expect(response.body).toContain(`action="/developers/apps/${appId}/icon/delete"`);
  });

  it('stores a normalized icon uploaded as multipart', async (): Promise<void> => {
    const setIconCalls: { appId: string; bytes: number; hash: string }[] = [];
    const server = await buildServer({ authenticated: true, setIconCalls });
    const response = await server.inject({
      headers: { 'content-type': `multipart/form-data; boundary=${ICON_BOUNDARY}` },
      method: 'POST',
      payload: iconUploadBody(pngOf(64, 64)),
      url: `/developers/apps/${appId}/icon`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`/developers/apps/${appId}/icon?notice=icon-saved`);
    expect(setIconCalls).toHaveLength(1);
    expect(setIconCalls[0]?.appId).toBe(appId);
    expect(setIconCalls[0]?.hash).toMatch(/^[0-9a-f]{64}$/u);
    expect(setIconCalls[0]?.bytes).toBeGreaterThan(0);
    expect(setIconCalls[0]?.bytes).toBeLessThanOrEqual(APP_ICON_MAX_BYTES);
  });

  it('explains an icon that is too large in pixels or not a PNG', async (): Promise<void> => {
    const setIconCalls: { appId: string; bytes: number; hash: string }[] = [];
    const server = await buildServer({ authenticated: true, setIconCalls });

    const tooLarge = await server.inject({
      headers: { 'content-type': `multipart/form-data; boundary=${ICON_BOUNDARY}` },
      method: 'POST',
      payload: iconUploadBody(pngOf(65, 65)),
      url: `/developers/apps/${appId}/icon`,
    });
    expect(tooLarge.statusCode).toBe(400);
    expect(tooLarge.headers['content-type']).toContain('text/html');
    expect(tooLarge.body).toContain(english.developer.app.iconErrors.tooLargeDimensions);

    const notPng = await server.inject({
      headers: { 'content-type': `multipart/form-data; boundary=${ICON_BOUNDARY}` },
      method: 'POST',
      payload: iconUploadBody(Buffer.from('not a png')),
      url: `/developers/apps/${appId}/icon`,
    });
    expect(notPng.statusCode).toBe(400);
    expect(notPng.body).toContain(english.developer.app.iconErrors.notPng);

    expect(setIconCalls).toHaveLength(0);
  });

  it('reports an oversized upload as too large instead of a parser failure', async (): Promise<void> => {
    const setIconCalls: { appId: string; bytes: number; hash: string }[] = [];
    const server = await buildServer({ authenticated: true, setIconCalls });
    const response = await server.inject({
      headers: { 'content-type': `multipart/form-data; boundary=${ICON_BOUNDARY}` },
      method: 'POST',
      payload: iconUploadBody(Buffer.alloc(APP_ICON_MAX_BYTES + 1, 7)),
      url: `/developers/apps/${appId}/icon`,
    });

    expect(response.statusCode).toBe(413);
    expect(response.body).toContain(english.developer.app.iconErrors.tooLargeBytes);
    expect(setIconCalls).toHaveLength(0);
  });

  it('asks for a file when the upload has none and removes the icon on request', async (): Promise<void> => {
    const removeIconCalls: string[] = [];
    const server = await buildServer({
      authenticated: true,
      iconHash: 'b'.repeat(64),
      removeIconCalls,
    });

    const missing = await server.inject({
      headers: { 'content-type': `multipart/form-data; boundary=${ICON_BOUNDARY}` },
      method: 'POST',
      payload: iconMissingFileBody(),
      url: `/developers/apps/${appId}/icon`,
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.body).toContain(english.developer.app.iconErrors.missingFile);

    const removed = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token',
      url: `/developers/apps/${appId}/icon/delete`,
    });
    expect(removed.statusCode).toBe(303);
    expect(removed.headers.location).toBe(`/developers/apps/${appId}/icon?notice=icon-removed`);
    expect(removeIconCalls).toEqual([appId]);
  });

  it('links to redirect and secret management from the dashboard card', async (): Promise<void> => {
    const publicServer = await buildServer({ authenticated: true });
    const publicDashboard = await publicServer.inject({ method: 'GET', url: '/developers' });
    expect(publicDashboard.body).toContain(`href="/developers/apps/${appId}/redirects"`);
    expect(publicDashboard.body).not.toContain(`href="/developers/apps/${appId}/secret"`);

    const confidentialServer = await buildServer({
      authenticated: true,
      clientType: 'confidential',
    });
    const confidentialDashboard = await confidentialServer.inject({
      method: 'GET',
      url: '/developers',
    });
    expect(confidentialDashboard.body).toContain(`href="/developers/apps/${appId}/redirects"`);
    expect(confidentialDashboard.body).toContain(`href="/developers/apps/${appId}/secret"`);
  });

  it('renders the redirect-URI form prefilled with the current list', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true });
    const response = await server.inject({
      method: 'GET',
      url: `/developers/apps/${appId}/redirects`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(`action="/developers/apps/${appId}/redirects"`);
    expect(response.body).toContain('https://client.example/callback');
  });

  it('redirects back to the dashboard for an unmanaged application', async (): Promise<void> => {
    const server = await buildServer({ authenticated: true });
    const response = await server.inject({
      method: 'GET',
      url: `/developers/apps/${'f'.repeat(8)}-1111-4111-8111-111111111111/redirects`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=not-found');
  });

  it('saves a new exact-match redirect URI list', async (): Promise<void> => {
    const redirectUpdates: { id: string; redirectUris: readonly string[] }[] = [];
    const server = await buildServer({ authenticated: true, redirectUpdates });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `csrfToken=developer-csrf-token&redirectUris=${encodeURIComponent(
        'https://client.example/callback\nhttps://client.example/secondary',
      )}`,
      url: `/developers/apps/${appId}/redirects`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(
      `/developers/apps/${appId}/redirects?notice=redirects-saved`,
    );
    expect(redirectUpdates).toEqual([
      {
        id: appId,
        redirectUris: ['https://client.example/callback', 'https://client.example/secondary'],
      },
    ]);
  });

  it('re-renders the redirect form with an error for an unsafe or missing URI', async (): Promise<void> => {
    const redirectUpdates: { id: string; redirectUris: readonly string[] }[] = [];
    const server = await buildServer({ authenticated: true, redirectUpdates });

    const insecure = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: `csrfToken=developer-csrf-token&redirectUris=${encodeURIComponent('http://app.example/callback')}`,
      url: `/developers/apps/${appId}/redirects`,
    });
    expect(insecure.statusCode).toBe(400);
    expect(insecure.body).toContain(english.developer.app.redirectsFormError);
    expect(insecure.body).toContain('http://app.example/callback');

    const missing = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token',
      url: `/developers/apps/${appId}/redirects`,
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.body).toContain(english.developer.app.redirectsFormError);
    expect(redirectUpdates).toEqual([]);
  });

  it('offers the secret confirm page only for confidential clients', async (): Promise<void> => {
    const publicServer = await buildServer({ authenticated: true });
    const publicResponse = await publicServer.inject({
      method: 'GET',
      url: `/developers/apps/${appId}/secret`,
    });
    expect(publicResponse.statusCode).toBe(303);
    expect(publicResponse.headers.location).toBe('/developers?notice=secret-unavailable');

    const server = await buildServer({ authenticated: true, clientType: 'confidential' });
    const confirm = await server.inject({
      method: 'GET',
      url: `/developers/apps/${appId}/secret`,
    });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.body).toContain(english.developer.confirm.secretHeading);
    expect(confirm.body).toContain(`action="/developers/apps/${appId}/secret/reset"`);
  });

  it('rotates a confidential client secret and shows the new value once', async (): Promise<void> => {
    const secretResets: string[] = [];
    const server = await buildServer({
      authenticated: true,
      clientType: 'confidential',
      secretResets,
    });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token',
      url: `/developers/apps/${appId}/secret/reset`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(english.developer.app.secretResetHeading);
    expect(response.body).toContain('cls_rotated-secret');
    expect(secretResets).toEqual([appId]);
  });

  it('reports when there is no secret to rotate', async (): Promise<void> => {
    const secretResets: string[] = [];
    const server = await buildServer({
      authenticated: true,
      clientType: 'confidential',
      secretResetDenied: true,
      secretResets,
    });
    const response = await server.inject({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      payload: 'csrfToken=developer-csrf-token',
      url: `/developers/apps/${appId}/secret/reset`,
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers?notice=secret-unavailable');
    expect(secretResets).toEqual([appId]);
  });

  async function buildServer(options: {
    readonly allowlisted?: boolean;
    readonly appVerification?: 'none' | 'requested' | 'verified';
    readonly authenticated: boolean;
    readonly clientType?: 'confidential' | 'public';
    readonly decisionOutcome?: 'applied' | 'unavailable';
    readonly decisions?: { decision: string; id: string; revision: number }[];
    readonly developerVerified?: boolean;
    readonly fetchCalls?: string[];
    readonly grantCalls?: { role: DeveloperRole; uuid: string }[];
    readonly iconHash?: string;
    readonly players?: MinecraftPlayerLookup;
    readonly redirectUpdates?: { id: string; redirectUris: readonly string[] }[];
    readonly redirectUpdateOutcome?: boolean;
    readonly removeIconCalls?: string[];
    readonly removeIconOutcome?: boolean;
    readonly requestOutcome?: 'applied' | 'unavailable';
    readonly requests?: { actorUuid: string; id: string; note?: string }[];
    readonly revokeCalls?: { sessionKey: string; userUuid: string }[];
    readonly revokeOutcome?: boolean;
    readonly role?: DeveloperRole;
    readonly secretResetDenied?: boolean;
    readonly secretResets?: string[];
    readonly sessionList?: DeveloperSessionView[];
    readonly setIconCalls?: { appId: string; bytes: number; hash: string }[];
    readonly setIconOutcome?: boolean;
    readonly setVerifiedOutcome?: boolean;
    readonly tokenBehavior?: 'failure' | 'ok';
    readonly authenticationMethods?: readonly string[];
    readonly idTokenSubject?: string;
    readonly skinVerificationCalls?: { enabled: boolean; id: string; role: string }[];
    readonly skinVerificationEnabled?: boolean;
    readonly verificationChanges?: { uuid: string; verified: boolean }[];
    readonly verificationNote?: string;
  }): Promise<FastifyInstance> {
    const unavailable = (): never => {
      throw new Error('Unexpected developer console test dependency call');
    };
    const session: AuthenticatedDeveloperSession = {
      ...developerSession,
      role: options.role ?? developerSession.role,
    };
    const authentication = createAuthentication(options.authenticated, session);
    const app: ManagedApp = {
      clientId: 'cl_local-map',
      clientType: options.clientType ?? 'public',
      createdAt: '2026-09-07T12:00:00.000Z',
      ...(options.iconHash === undefined ? {} : { iconHash: options.iconHash }),
      id: appId,
      name: 'Local map client',
      ownerUuid: developerSession.userUuid,
      redirectUris: ['https://client.example/callback'],
      revision: 0,
      skinVerificationEnabled: options.skinVerificationEnabled ?? false,
      verification: options.appVerification ?? 'none',
      ...(options.verificationNote === undefined
        ? {}
        : {
            verificationNote: options.verificationNote,
            verificationRequestedAt: '2026-09-08T09:00:00.000Z',
          }),
    };
    const fetchImplementation: typeof fetch = (input, init) => {
      const target =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      options.fetchCalls?.push(target);
      if (options.tokenBehavior === 'failure' && target.endsWith('/oauth2/token')) {
        return Promise.resolve(new Response('unavailable', { status: 500 }));
      }
      if (target.endsWith('/oauth2/token')) {
        expect(init?.method).toBe('POST');
        return Promise.resolve(
          Response.json({
            access_token: 'console-access-token',
            id_token: consoleIdToken(
              options.idTokenSubject ?? developerSession.userUuid,
              options.authenticationMethods ?? ['minecraft_online_mode'],
            ),
            token_type: 'Bearer',
          }),
        );
      }
      return Promise.resolve(Response.json({ sub: developerSession.userUuid }));
    };
    const server = await createApiServer({
      icons: { findIcon: unavailable },
      accessTokens: { authenticate: unavailable },
      appManager: {
        decideVerification: (id, decision, revision) => {
          options.decisions?.push({ decision, id, revision });
          return Promise.resolve(options.decisionOutcome ?? 'applied');
        },
        list: (): Promise<readonly ManagedApp[]> => Promise.resolve([app]),
        remove: unavailable,
        removeIcon: (candidateAppId) => {
          options.removeIconCalls?.push(candidateAppId);
          return Promise.resolve(options.removeIconOutcome ?? true);
        },
        setSkinVerification: (id, _actorUuid, role, enabled) => {
          options.skinVerificationCalls?.push({ enabled, id, role });
          return Promise.resolve(true);
        },
        setIcon: (candidateAppId, _actorUuid, _role, icon) => {
          options.setIconCalls?.push({
            appId: candidateAppId,
            bytes: icon.png.byteLength,
            hash: icon.hash,
          });
          return Promise.resolve(options.setIconOutcome ?? true);
        },
        resetSecret: (candidateAppId) => {
          options.secretResets?.push(candidateAppId);
          return Promise.resolve(
            options.secretResetDenied === true ? undefined : 'cls_rotated-secret',
          );
        },
        updateRedirectUris: (candidateAppId, _actorUuid, _role, redirectUris) => {
          // The real manager parses first; mirroring it exercises the route's
          // ZodError branch the same way a rejected write would.
          const parsed = redirectUriListSchema.parse(redirectUris);
          options.redirectUpdates?.push({ id: candidateAppId, redirectUris: parsed });
          return Promise.resolve(options.redirectUpdateOutcome ?? true);
        },
        requestVerification: (id, actorUuid, note) => {
          options.requests?.push({ actorUuid, id, ...(note === undefined ? {} : { note }) });
          return Promise.resolve(options.requestOutcome ?? 'applied');
        },
      },
      apps: { register: unavailable },
      clients: {
        findClient: unavailable,
        findClientOwnerUuid: unavailable,
        isAllowedOrigin: unavailable,
      },
      consoleClient: { clientId: consoleClientId },
      cookieKeys: ['a'.repeat(32), 'b'.repeat(32)],
      database: {
        oidcGrant: {
          updateMany: unavailable,
          findMany: unavailable,
        },
        user: { deleteMany: unavailable },
      },
      developerAuthentication: authentication,
      developerSessions: {
        create: (): Promise<AuthenticatedDeveloperSession> => Promise.resolve(session),
        list: (): Promise<DeveloperSessionView[]> => Promise.resolve(options.sessionList ?? []),
        revokeAll: (): Promise<void> => Promise.resolve(),
        revokeByKeyId: (userUuid: string, sessionKey: string): Promise<boolean> => {
          options.revokeCalls?.push({ sessionKey, userUuid });
          return Promise.resolve(
            options.revokeOutcome ??
              options.sessionList?.some((s) => s.sessionKeyId === sessionKey) ??
              false,
          );
        },
      },
      developers: {
        find: (uuid) =>
          Promise.resolve(
            options.allowlisted === true && uuid === developerSession.userUuid
              ? {
                  createdAt: '2026-09-07T12:00:00.000Z',
                  role: 'admin' as const,
                  uuid,
                  verified: options.developerVerified ?? false,
                }
              : undefined,
          ),
        grant: (uuid, role) => {
          options.grantCalls?.push({ role, uuid });
          return Promise.resolve({
            createdAt: '2026-09-07T12:00:00.000Z',
            role,
            uuid,
            verified: false,
          });
        },
        list: () =>
          Promise.resolve([
            {
              createdAt: '2026-09-07T12:00:00.000Z',
              role: 'admin',
              uuid: developerSession.userUuid,
              verified: options.developerVerified ?? false,
            },
          ]),
        revoke: unavailable,
        setVerified: (uuid, verified) => {
          options.verificationChanges?.push({ uuid, verified });
          return Promise.resolve(options.setVerifiedOutcome ?? true);
        },
      },
      fetchImplementation,
      httpPort: 3000,
      interactions: {
        abort: unavailable,
        complete: unavailable,
        resetVerification: unavailable,
        start: unavailable,
        status: unavailable,
      },
      issuer: 'https://craftlogin.com',
      minecraftBaseDomain: 'craftlogin.com',
      nodeEnvironment: 'test',
      oidcHandler: (_request: IncomingMessage, response: ServerResponse): void => {
        response.statusCode = 404;
        response.end();
      },
      readiness: { check: unavailable },
      redis: { eval: unavailable, get: () => Promise.resolve(null) },
      users: {
        findCurrentUser: (uuid) => Promise.resolve({ username: 'VerifiedPlayer', uuid }),
      },
    });
    servers.push(server);
    await server.ready();
    return server;
  }
});

function createAuthentication(
  authenticated: boolean,
  session: AuthenticatedDeveloperSession,
): DeveloperAuthentication {
  return {
    authenticate: (_request, reply): Promise<AuthenticatedDeveloperSession | undefined> => {
      if (!authenticated) {
        return Promise.resolve(undefined);
      }
      void reply.setCookie('__Host-craftlogin_developer_session', 'signed-test-session', {
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        secure: true,
      });
      return Promise.resolve(session);
    },
    logout: (): Promise<void> => Promise.resolve(),
    require: (): Promise<AuthenticatedDeveloperSession> =>
      authenticated
        ? Promise.resolve(session)
        : Promise.reject(
            new ApiError(
              401,
              'developer_unauthorized',
              'Sign in as a registered developer to continue.',
            ),
          ),
    requireAdministrator: (): void => undefined,
    requireCsrf: (current, candidate): void => {
      if (candidate !== current.csrfToken) {
        throw new ApiError(403, 'forbidden', english.api.errors.csrfInvalid);
      }
    },
  };
}

// The console reads an ID token straight from the token endpoint over TLS, so
// OIDC Core 3.1.3.7 lets it skip the signature; this fake needs only the payload.
function consoleIdToken(subject: string, amr: readonly string[]): string {
  const payload = Buffer.from(JSON.stringify({ amr, sub: subject })).toString('base64url');
  return `header.${payload}.signature`;
}

function cookiePair(setCookie: string | string[] | undefined): string {
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  const pair = first?.split(';')[0];
  if (pair === undefined) {
    throw new Error('Expected a developer login cookie');
  }
  return pair;
}

function setCookies(setCookie: string | string[] | undefined): string {
  if (typeof setCookie === 'string') {
    return setCookie;
  }
  if (Array.isArray(setCookie)) {
    return setCookie.join(';');
  }
  return '';
}

const ICON_BOUNDARY = 'craftlogin-test-boundary';

function pngOf(width: number, height: number): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, width, height);
  return canvas.toBuffer('image/png');
}

function iconUploadBody(png: Buffer, csrfToken = 'developer-csrf-token'): Buffer {
  return Buffer.concat([
    Buffer.from(
      `--${ICON_BOUNDARY}\r\ncontent-disposition: form-data; name="csrfToken"\r\n\r\n${csrfToken}\r\n`,
    ),
    Buffer.from(
      `--${ICON_BOUNDARY}\r\ncontent-disposition: form-data; name="icon"; filename="icon.png"\r\ncontent-type: image/png\r\n\r\n`,
    ),
    png,
    Buffer.from(`\r\n--${ICON_BOUNDARY}--\r\n`),
  ]);
}

function iconMissingFileBody(csrfToken = 'developer-csrf-token'): Buffer {
  return Buffer.concat([
    Buffer.from(
      `--${ICON_BOUNDARY}\r\ncontent-disposition: form-data; name="csrfToken"\r\n\r\n${csrfToken}\r\n`,
    ),
    Buffer.from(`--${ICON_BOUNDARY}--\r\n`),
  ]);
}
