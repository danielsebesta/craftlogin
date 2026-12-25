import { createCanvas } from '@napi-rs/canvas';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  AppLimitError,
  DeveloperAccessEndedError,
  MAX_APPS_PER_DEVELOPER,
} from '../../src/api/app-registration.js';
import { escapeHtml } from '../../src/api/html.js';
import { developerAppCreateRateLimit } from '../../src/api/rate-limit.js';
import { APP_ICON_MAX_BYTES } from '../../src/developers/app-icon.js';
import type { ManagedApp } from '../../src/developers/app-management.js';
import {
  ACCOUNT_CLIENT_ID,
  CONSOLE_CLIENT_ID,
  FIRST_PARTY_CLIENT_IDS,
} from '../../src/developers/console-client.js';
import { english } from '../../src/locales/en.js';
import {
  appId,
  auditEvents,
  csrfToken,
  formPost,
  managedApp,
  otherUuid,
  ownerlessApp,
  pendingApp,
  useConsoleServers,
  viewerUuid,
  type ConsoleWrite,
} from './support/console-server.js';

const strings = english.developer;
const app = `/developers/apps/${appId}`;
const verified: ManagedApp = { ...managedApp, verification: 'verified' };
const confidential: ManagedApp = { ...managedApp, clientType: 'confidential' };
const requested: ManagedApp = { ...pendingApp, ownerUuid: viewerUuid };

describe('application list', (): void => {
  const buildServer = useConsoleServers();

  it('makes every tile one link with the icon, the name and the status', async (): Promise<void> => {
    const server = await buildServer({
      apps: [
        { ...verified, iconHash: 'd'.repeat(64) },
        { ...requested, id: '123e4567-e89b-42d3-a456-426614174011', name: 'Forum <b>' },
        { ...managedApp, id: '123e4567-e89b-42d3-a456-426614174012', name: 'Shop' },
      ],
      role: 'developer',
    });
    const { body } = await server.inject({ method: 'GET', url: '/developers' });

    const tiles = body.match(/<a class="card app-card"[\s\S]*?<\/a>/gu) ?? [];
    expect(tiles).toHaveLength(3);
    expect(tiles[0]).toContain(`href="${app}"`);
    expect(tiles[0]).toContain(`/api/apps/cl_local-map/icon?v=${'d'.repeat(64)}`);
    expect(tiles[0]).toMatch(/<\/span>Verified<\/span>/u);
    // <bdi> itself as a grid item would push right-to-left names to the other edge.
    expect(tiles[1]).toContain('<span class="app-card-name"><bdi>Forum &lt;b&gt;</bdi></span>');
    expect(tiles[1]).toContain('Review pending');
    expect(tiles[2]).toContain('app-tile-monogram');
    expect(tiles[2]).toContain('Not verified');
    // Nothing inside a tile competes with the link.
    expect(tiles.join('')).not.toMatch(/<button|<form|class="button/u);
  });

  it('counts applications against the limit for developers only', async (): Promise<void> => {
    const developer = await buildServer({ role: 'developer' });
    const own = await developer.inject({ method: 'GET', url: '/developers' });
    expect(own.body).toContain('You have 1 of 25.');

    const administrator = await buildServer();
    const page = await administrator.inject({ method: 'GET', url: '/developers' });
    expect(page.body).not.toContain('of 25');
  });

  it('shows administrators only their own applications here', async (): Promise<void> => {
    const server = await buildServer({
      apps: [managedApp, { ...pendingApp, name: 'Somebody else' }],
    });
    const { body } = await server.inject({ method: 'GET', url: '/developers' });
    expect(body).toContain('Local map client');
    expect(body).not.toContain('Somebody else');
  });

  it('does not load redirect URIs for the list and the limit', async (): Promise<void> => {
    const reads: ConsoleWrite[] = [];
    const server = await buildServer({ reads, role: 'developer' });
    for (const url of ['/developers', '/developers/apps/new']) {
      expect((await server.inject({ method: 'GET', url })).statusCode).toBe(200);
    }
    expect(reads).toEqual([]);
    // The API returns them, so it is the one place that still reads the whole list.
    await server.inject({ method: 'GET', url: '/api/apps' });
    expect(reads).toEqual([['listWithRedirectUris', viewerUuid]]);
  });

  it('has one way to create an application, also when the list is empty', async (): Promise<void> => {
    for (const apps of [[], [managedApp]]) {
      const server = await buildServer({ apps, role: 'developer' });
      const { body } = await server.inject({ method: 'GET', url: '/developers' });
      expect(body.match(/href="\/developers\/apps\/new"/gu)).toHaveLength(1);
      expect(body.includes(strings.applications.empty)).toBe(apps.length === 0);
    }
  });
});

describe('new application', (): void => {
  const buildServer = useConsoleServers();

  function atTheLimit(): ManagedApp[] {
    return Array.from({ length: MAX_APPS_PER_DEVELOPER }, (_unused, index) => ({
      ...managedApp,
      id: `123e4567-e89b-42d3-a456-4266141741${index.toString().padStart(2, '0')}`,
    }));
  }

  it('shows the form with a hint for every field', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    const { body, statusCode } = await server.inject({
      method: 'GET',
      url: '/developers/apps/new',
    });
    expect(statusCode).toBe(200);
    expect(body).toContain('id="app-name" aria-describedby="app-name-hint"');
    expect(body).toContain('id="app-redirects" aria-describedby="app-redirects-hint"');
    expect(body).toContain('name="clientType" value="public" checked');
    expect(body).not.toContain('aria-invalid');
    expect(body).not.toContain('autofocus');
  });

  it('says so instead of showing the form at the limit, except for administrators', async (): Promise<void> => {
    const developer = await buildServer({ apps: atTheLimit(), role: 'developer' });
    const limited = await developer.inject({ method: 'GET', url: '/developers/apps/new' });
    expect(limited.body).toContain(english.api.errors.appLimitReached);
    expect(limited.body).not.toContain('action="/developers/apps"');

    const almost = await buildServer({ apps: atTheLimit().slice(1), role: 'developer' });
    const open = await almost.inject({ method: 'GET', url: '/developers/apps/new' });
    expect(open.body).toContain('action="/developers/apps"');

    const administrator = await buildServer({ apps: atTheLimit() });
    const exempt = await administrator.inject({ method: 'GET', url: '/developers/apps/new' });
    expect(exempt.body).toContain('action="/developers/apps"');
  });

  it('keeps what was typed when the limit is reached in the meantime', async (): Promise<void> => {
    const server = await buildServer({
      registerError: new AppLimitError('limit'),
      role: 'developer',
    });

    const response = await createApp(server, { clientType: 'confidential', name: 'One too many' });

    expect(response.statusCode).toBe(409);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain(english.api.errors.appLimitReached);
    expect(response.body).toContain('value="One too many"');
    expect(response.body).toContain('value="confidential" checked');
    // The copy names the number, so it has to follow the constant.
    expect(english.api.errors.appLimitReached).toContain(MAX_APPS_PER_DEVELOPER.toString());
    expect(english.api.documentation.operations.appRegistration.description).toContain(
      MAX_APPS_PER_DEVELOPER.toString(),
    );
  });

  it('sends a developer who was blocked during the request back to sign-in', async (): Promise<void> => {
    const server = await buildServer({
      registerError: new DeveloperAccessEndedError('blocked'),
      role: 'developer',
    });
    const response = await createApp(server, { name: 'Too late' });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/developers/login');
  });

  it('puts a reserved name at the name field and leaves the other field alone', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    const response = await createApp(server, { name: 'CraftLogin Support' });

    expect(response.statusCode).toBe(400);
    expect(errorAt(response.body, 'app-name')).toBe(strings.app.nameReservedError);
    expect(errorAt(response.body, 'app-redirects')).toBeUndefined();
    expect(response.body).toContain('value="CraftLogin Support"');
    expect(response.body).toContain('https://client.example/callback</textarea>');

    // The sentence also fits a reserved name without the word CraftLogin.
    const consoleName = await createApp(server, { name: 'Developer Console' });
    expect(errorAt(consoleName.body, 'app-name')).toBe(
      'This name is reserved for CraftLogin itself. Choose a different name.',
    );
  });

  it.each([
    ['Hypixel ✔', strings.app.nameCharactersError],
    ['hypixel-login.com', strings.app.nameWebAddressError],
    // Several rules refuse this name, and the reserved one says most.
    ['craftlogin.com ✔', strings.app.nameReservedError],
    ['x'.repeat(101), strings.app.nameInvalidError],
  ])('explains why the name %s is refused', async (name, message): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    const response = await createApp(server, { name });
    expect(response.statusCode).toBe(400);
    expect(errorAt(response.body, 'app-name')).toBe(message);
    expect(errorAt(response.body, 'app-redirects')).toBeUndefined();
  });

  it('names every field and every line that failed at once', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ role: 'developer', writes });
    const response = await createApp(server, {
      clientType: 'confidential',
      name: ' padded ',
      redirectUris:
        'https://a.example/callback\r\nhttp://b.example/callback\r\n\r\nhttps://c.example/*',
    });

    expect(response.statusCode).toBe(400);
    expect(errorAt(response.body, 'app-name')).toBe(strings.app.nameInvalidError);
    expect(errorAt(response.body, 'app-redirects')).toBe(strings.app.redirectsLineError([2, 4]));
    expect(strings.app.redirectsLineError([2, 4])).toMatch(/^Lines 2, 4: /u);
    expect(response.body).toContain('value=" padded "');
    expect(response.body).toContain('http://b.example/callback');
    expect(response.body).toContain('value="confidential" checked');
    // Only the first failed field takes the focus.
    expect(response.body.match(/ autofocus/gu)).toHaveLength(1);
    expect(writes).toEqual([]);
  });

  it.each([
    ['nothing', ' \n ', strings.app.redirectsMissingError],
    [
      'too many addresses',
      Array.from({ length: 21 }, (_unused, index) => `https://n${index.toString()}.example/`).join(
        '\n',
      ),
      strings.app.redirectsTooManyError,
    ],
    [
      'an address twice',
      'https://a.example/\nhttps://a.example/',
      strings.app.redirectsRepeatedError,
    ],
    ['a relative address', '/callback', strings.app.redirectsLineError([1])],
    [
      'a control character',
      'https://a.example/\nhttps://b.example/\u0000',
      strings.app.redirectsLineError([2]),
    ],
    [
      'a list that is too long together',
      ['a', 'b', 'c', 'd', 'e']
        .map((path): string => `https://a.example/${path}`.padEnd(2_000, 'x'))
        .join('\n'),
      strings.app.redirectsTooLongError,
    ],
  ])('explains %s in the redirect list', async (_name, redirectUris, message): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    const response = await createApp(server, { redirectUris });
    expect(response.statusCode).toBe(400);
    expect(errorAt(response.body, 'app-redirects')).toBe(message);
    expect(errorAt(response.body, 'app-name')).toBeUndefined();
  });

  it('keeps a leading blank line, so the line numbers match what is shown', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    const response = await createApp(server, { redirectUris: '\nhttp://b.example/' });
    expect(errorAt(response.body, 'app-redirects')).toBe(strings.app.redirectsLineError([2]));
    // The browser drops the first of the two line breaks.
    expect(response.body).toContain('>\n\nhttp://b.example/</textarea>');
  });

  it('answers a form it cannot read with a message and no application', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ role: 'developer', writes });
    for (const fields of [{ clientType: 'root' }, { unexpected: 'field' }]) {
      const response = await createApp(server, fields);
      expect(response.statusCode).toBe(400);
      expect(response.body).toContain(escapeHtml(strings.app.formError));
      expect(response.body).toContain('value="Example"');
    }
    expect(writes).toEqual([]);
  });

  it('tells each client type what to copy', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ role: 'developer', writes });

    const open = await createApp(server, { clientType: 'public' });
    expect(open.statusCode).toBe(201);
    expect(open.headers['cache-control']).toBe('no-store');
    expect(open.body).toContain(strings.newApp.createdPublic);
    expect(open.body).not.toContain(strings.newApp.createdConfidential);
    expect(open.body).not.toContain('id="client-secret"');
    expect(open.body.match(/data-copy-target=/gu)).toHaveLength(1);

    const secret = await createApp(server, { clientType: 'confidential' });
    expect(secret.body).toContain(strings.newApp.createdConfidential);
    expect(secret.body).toContain('<code id="client-secret">cls_created-secret</code>');
    expect(secret.body).toContain('data-copy-target="#client-id"');
    expect(secret.body).toContain('data-copy-target="#client-secret"');
    // Two buttons that both say Copy need different names for a screen reader.
    expect(secret.body).toContain('<span class="visually-hidden"> Client ID</span>');
    expect(secret.body).toContain('<span class="visually-hidden"> Client secret</span>');

    for (const { body } of [open, secret]) {
      expect(body).toContain('<script src="/assets/copy-button.js" defer></script>');
      expect(body).toContain(`<a class="button" href="${app}">`);
      expect(body).toContain('href="/docs/#quickstart"');
    }
    expect(writes).toHaveLength(2);
  });

  it('leaves an audit entry with the client ID, from the console and the API', async (): Promise<void> => {
    const logs: string[] = [];
    const server = await buildServer({ logs, role: 'developer' });

    expect((await createApp(server, { clientType: 'confidential' })).statusCode).toBe(201);
    const created = await server.inject({
      headers: { 'x-csrf-token': csrfToken },
      method: 'POST',
      payload: { clientType: 'public', name: 'Example', redirectUris: ['https://a.example/'] },
      url: '/api/apps',
    });
    expect(created.statusCode).toBe(201);

    const entry = { actorUuid: viewerUuid, appId, audit: true, clientId: 'cl_created' };
    expect(applicationAudit(logs)).toEqual([
      { ...entry, event: 'developer_app_created' },
      { ...entry, event: 'developer_app_created' },
    ]);
    expect(logs.join('')).not.toContain('cls_created-secret');
  });

  it('answers a double click with one application and the secret stored last', async (): Promise<void> => {
    const logs: string[] = [];
    const registrations: { age: number | undefined; secret: string }[] = [];
    let viewers = 0;
    const slowViewer = Promise.withResolvers<undefined>();
    const server = await buildServer({
      logs,
      register: (input, _owner, repeatsSince) => {
        const secret = `cls_secret-${(registrations.length + 1).toString()}`;
        registrations.push({
          age: repeatsSince === undefined ? undefined : Date.now() - repeatsSince.getTime(),
          secret,
        });
        return Promise.resolve({
          ...input,
          clientId: 'cl_created',
          clientSecret: secret,
          createdAt: '2026-12-25T09:00:00.000Z',
          id: appId,
          ...(registrations.length === 1 ? {} : { repeated: true as const }),
        });
      },
      role: 'developer',
      // The second click overtakes the first one while it still reads the player.
      viewerGate: async (): Promise<void> => {
        viewers += 1;
        if (viewers === 1) {
          await slowViewer.promise;
        }
      },
    });

    const first = createApp(server, { clientType: 'confidential' });
    const second = createApp(server, { clientType: 'confidential' });
    await expect.poll((): number => viewers).toBe(2);
    await new Promise(setImmediate);
    expect(registrations).toEqual([]);
    slowViewer.resolve(undefined);

    expect((await first).body).toContain('<code id="client-secret">cls_secret-1</code>');
    // The browser shows this answer.
    expect((await second).statusCode).toBe(201);
    expect((await second).body).toContain('<code id="client-secret">cls_secret-2</code>');
    for (const { age } of registrations) {
      expect(age).toBeGreaterThanOrEqual(10_000);
      expect(age).toBeLessThan(30_000);
    }
    expect(applicationAudit(logs).map(({ event }) => event)).toEqual([
      'developer_app_created',
      'developer_app_creation_repeated',
    ]);

    // A program that sends an equal request to the API wants another application.
    await server.inject({
      headers: { 'x-csrf-token': csrfToken },
      method: 'POST',
      payload: { clientType: 'public', name: 'Example', redirectUris: ['https://a.example/'] },
      url: '/api/apps',
    });
    expect(registrations.at(-1)?.age).toBeUndefined();
  });

  it('does not let a refused form hold up the next one', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    expect((await createApp(server, { csrfToken: 'wrong' })).statusCode).toBe(403);
    expect((await createApp(server, { name: ' ' })).statusCode).toBe(400);
    expect((await createApp(server, {})).statusCode).toBe(201);
  });

  it('forgives a few mistakes before the hourly limit', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    for (let index = 0; index < developerAppCreateRateLimit.max; index += 1) {
      expect((await createApp(server, { name: ' ' })).statusCode).toBe(400);
    }
    expect((await createApp(server, {})).statusCode).toBe(429);
    expect(developerAppCreateRateLimit.max).toBeLessThanOrEqual(MAX_APPS_PER_DEVELOPER);
  });
});

describe('general page', (): void => {
  const buildServer = useConsoleServers();

  it('shows the facts of an application and leads to the delete confirmation', async (): Promise<void> => {
    const server = await buildServer({ role: 'developer' });
    const { body } = await server.inject({ method: 'GET', url: app });

    expect(body).toContain('Local map client');
    expect(body).toContain('Public client');
    expect(body).toContain('<code id="client-id">cl_local-map</code>');
    expect(body).toContain('<time datetime="2026-02-07T12:00:00.000Z">7 Feb 2026</time>');
    expect(body).toContain('Not verified');
    expect(body).toContain(`<a class="button button-danger" href="${app}/delete">`);
    // The owner row is for administrators.
    expect(body).not.toContain(`<dt>${strings.app.ownerLabel}</dt>`);
    expect(body).not.toContain(strings.app.reviewWarning.label);
    expect(body).not.toContain('icon/delete');
  });

  it('shows the owner of an application to an administrator', async (): Promise<void> => {
    const server = await buildServer({ apps: [pendingApp] });
    const { body } = await server.inject({ method: 'GET', url: app });
    expect(body).toContain(
      `<a href="/developers/admin/developers/${otherUuid}">OtherPlayer</a><code>${otherUuid}</code>`,
    );

    const ownerless = await buildServer({ apps: [ownerlessApp] });
    const page = await ownerless.inject({ method: 'GET', url: app });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(`<dd>${strings.app.noOwner}</dd>`);
  });

  it('warns before an icon change takes the label or the request away', async (): Promise<void> => {
    for (const [stored, lost] of [
      [verified, 'label'],
      [requested, 'request'],
    ] as const) {
      const server = await buildServer({
        apps: [{ ...stored, iconHash: 'a'.repeat(64) }],
        role: 'developer',
      });
      const page = await server.inject({ method: 'GET', url: app });
      expect(page.body).toContain(strings.app.reviewWarning[lost]);

      const saved = await server.inject(iconPost(pngOf(64, 64)));
      expect(saved.headers.location).toBe(`${app}?notice=icon-saved&lost=${lost}`);
      const removed = await server.inject(formPost(`${app}/icon/delete`));
      expect(removed.headers.location).toBe(`${app}?notice=icon-removed&lost=${lost}`);

      const notice = await server.inject({ method: 'GET', url: saved.headers.location ?? '' });
      expect(notice.body).toContain(
        `${strings.notices['icon-saved']} ${strings.app.reviewLost[lost]}`,
      );
    }
  });

  it('stores a normalized icon uploaded as multipart', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    const response = await server.inject(iconPost(pngOf(64, 64)));

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`${app}?notice=icon-saved`);
    expect(writes).toHaveLength(1);
    const [call, id, bytes, hash] = writes[0] ?? [];
    expect([call, id]).toEqual(['setIcon', appId]);
    expect(hash).toMatch(/^[0-9a-f]{64}$/u);
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThanOrEqual(APP_ICON_MAX_BYTES);
  });

  it('explains a rejected icon at the file field', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    const errors = strings.general.iconErrors;
    for (const [upload, statusCode, message] of [
      [iconPost(pngOf(65, 65)), 400, errors.tooLargeDimensions],
      [iconPost(Buffer.from('not a png')), 400, errors.notPng],
      [iconPost(Buffer.alloc(APP_ICON_MAX_BYTES + 1, 7)), 413, errors.tooLargeBytes],
      [iconPost(undefined), 400, errors.missingFile],
      // What a browser sends when no file was chosen, and what a failed export leaves behind.
      [iconPost(Buffer.alloc(0)), 400, errors.missingFile],
      [rawIconPost('multipart/form-data', 'x'), 400, errors.unreadableUpload],
      [
        rawIconPost(
          `multipart/form-data; boundary=${ICON_BOUNDARY}`,
          `--${ICON_BOUNDARY}\r\ncontent-disposition: form-data; name="csrfToken"\r\n\r\n${csrfToken}`,
        ),
        400,
        errors.unreadableUpload,
      ],
      [cutOff(iconPost(pngOf(64, 64))), 400, errors.unreadableUpload],
    ] as const) {
      const response = await server.inject(upload);
      expect(response.statusCode, message).toBe(statusCode);
      expect(response.headers['content-type'], message).toContain('text/html');
      expect(errorAt(response.body, 'app-icon')).toBe(message);
    }
    const forged = await server.inject(iconPost(pngOf(64, 64), 'wrong'));
    expect(forged.statusCode).toBe(403);
    expect(writes).toEqual([]);
  });

  it('removes the icon and stays quiet when it is already gone', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({
      apps: [{ ...managedApp, iconHash: 'b'.repeat(64) }],
      writes,
    });
    const page = await server.inject({ method: 'GET', url: app });
    expect(page.body).toContain(`/api/apps/cl_local-map/icon?v=${'b'.repeat(64)}`);
    // The button stands beside Upload but submits its own form.
    expect(page.body).toContain('type="submit" form="icon-remove"');
    expect(page.body).toContain(`<form id="icon-remove" action="${app}/icon/delete" method="post"`);

    const removed = await server.inject(formPost(`${app}/icon/delete`));
    expect(removed.headers.location).toBe(`${app}?notice=icon-removed`);
    expect(writes).toEqual([['removeIcon', appId, 'admin']]);

    const gone = await buildServer({ unavailable: ['removeIcon'] });
    const repeated = await gone.inject(formPost(`${app}/icon/delete`));
    expect(repeated.headers.location).toBe(app);
  });

  it('deletes after a confirmation and returns to the matching list', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const logs: string[] = [];
    const server = await buildServer({ logs, writes });
    const confirm = await server.inject({ method: 'GET', url: `${app}/delete` });
    expect(confirm.body).toContain(strings.confirm.deleteApp.heading);
    expect(confirm.body).toContain(`action="${app}/delete"`);
    expect(confirm.body).toContain(`<a class="button button-secondary" href="${app}">Cancel</a>`);
    expect(writes).toEqual([]);

    const deleted = await server.inject(formPost(`${app}/delete`));
    expect(deleted.headers.location).toBe('/developers?notice=app-deleted');
    expect(writes).toEqual([['remove', appId, 'admin']]);
    const entry = {
      actorUuid: viewerUuid,
      appId,
      audit: true,
      clientId: 'cl_local-map',
      event: 'developer_app_deleted',
    };
    expect(applicationAudit(logs)).toEqual([entry]);

    const throughApi = await server.inject({
      headers: { 'x-csrf-token': csrfToken },
      method: 'DELETE',
      url: `/api/apps/${appId}`,
    });
    expect(throughApi.statusCode).toBe(204);
    expect(applicationAudit(logs)).toEqual([entry, entry]);

    const foreign = await buildServer({ apps: [pendingApp] });
    const moderated = await foreign.inject(formPost(`${app}/delete`));
    expect(moderated.headers.location).toBe('/developers/admin/apps?notice=app-deleted');
  });
});

describe('OAuth2 page', (): void => {
  const buildServer = useConsoleServers();

  it('offers a secret reset only to confidential clients', async (): Promise<void> => {
    const open = await buildServer({ role: 'developer' });
    const page = await open.inject({ method: 'GET', url: `${app}/oauth2` });
    expect(page.body).toContain(strings.oauth2.secretNone);
    expect(page.body).not.toContain(`href="${app}/secret"`);
    const refused = await open.inject({ method: 'GET', url: `${app}/secret` });
    expect(refused.statusCode).toBe(303);
    expect(refused.headers.location).toBe(`${app}/oauth2?notice=secret-unavailable`);

    const server = await buildServer({ apps: [confidential], role: 'developer' });
    const secret = await server.inject({ method: 'GET', url: `${app}/oauth2` });
    expect(secret.body).toContain(`href="${app}/secret"`);
    const confirm = await server.inject({ method: 'GET', url: `${app}/secret` });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.body).toContain(strings.confirm.resetSecret.heading);
    expect(confirm.body).toContain(`action="${app}/secret/reset"`);
  });

  it('rotates a confidential client secret and shows the new value once', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ apps: [confidential], writes });
    const response = await server.inject(formPost(`${app}/secret/reset`));

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toContain(strings.secretReset.heading);
    expect(response.body).toContain('<code id="client-secret">cls_rotated-secret</code>');
    expect(response.body).toContain('<script src="/assets/copy-button.js" defer></script>');
    expect(writes).toEqual([['resetSecret', appId, 'admin']]);
  });

  it('reports when there is no secret to rotate', async (): Promise<void> => {
    const server = await buildServer({ apps: [confidential], unavailable: ['resetSecret'] });
    const response = await server.inject(formPost(`${app}/secret/reset`));

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`${app}/oauth2?notice=secret-unavailable`);
  });

  it('answers a double click in the order of the clicks', async (): Promise<void> => {
    const secrets: string[] = [];
    let reads = 0;
    const slowRead = Promise.withResolvers<undefined>();
    const server = await buildServer({
      apps: [confidential],
      // The first request is overtaken while it still reads the application.
      findGate: async (): Promise<void> => {
        reads += 1;
        if (reads === 1) {
          await slowRead.promise;
        }
      },
      resetSecret: async () => {
        await Promise.resolve();
        const clientSecret = `cls_secret-${(secrets.length + 1).toString()}`;
        secrets.push(clientSecret);
        return { clientSecret, status: 'reset' };
      },
    });

    const click = async (): Promise<LightMyRequestResponse> =>
      await server.inject(formPost(`${app}/secret/reset`));
    const first = click();
    const second = click();
    await expect.poll((): number => reads).toBe(2);
    await new Promise(setImmediate);
    // The second click must not store a secret that the first one replaces later.
    expect(secrets).toEqual([]);
    slowRead.resolve(undefined);

    expect((await first).body).toContain('<code id="client-secret">cls_secret-1</code>');
    // The browser shows this answer, and its secret is the one that was stored last.
    expect((await second).body).toContain('<code id="client-secret">cls_secret-2</code>');
    expect(secrets).toHaveLength(2);
  });

  it('does not let a refused reset hold up the next one', async (): Promise<void> => {
    const server = await buildServer({ apps: [confidential] });
    const forged = await server.inject(formPost(`${app}/secret/reset`, { csrfToken: 'wrong' }));
    expect(forged.statusCode).toBe(403);
    expect((await server.inject(formPost(`${app}/secret/reset`))).statusCode).toBe(200);
  });

  it('shows no secret when another reset has replaced it', async (): Promise<void> => {
    const logs: string[] = [];
    const server = await buildServer({
      apps: [confidential],
      logs,
      resetSecret: () => Promise.resolve({ status: 'replaced' }),
    });
    const response = await server.inject(formPost(`${app}/secret/reset`));

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`${app}/oauth2?notice=secret-replaced`);
    expect(auditEvents(logs)).toEqual([]);
    const page = await server.inject({ method: 'GET', url: response.headers.location ?? '' });
    expect(page.body).toContain(strings.notices['secret-replaced']);
    expect(page.body).toContain('role="alert"');
  });

  it('saves a new exact-match redirect URI list', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    const page = await server.inject({ method: 'GET', url: `${app}/oauth2` });
    expect(page.body).toContain(`action="${app}/redirects"`);
    expect(page.body).toContain('https://client.example/callback</textarea>');

    const response = await server.inject(
      formPost(`${app}/redirects`, {
        redirectUris: ' https://client.example/callback \r\n\r\nhttps://client.example/secondary',
      }),
    );
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`${app}/oauth2?notice=redirects-saved`);
    expect(writes).toEqual([
      [
        'updateRedirectUris',
        appId,
        ['https://client.example/callback', 'https://client.example/secondary'],
      ],
    ]);
  });

  it('says when a new list took the label or the request away', async (): Promise<void> => {
    for (const [stored, lost] of [
      [verified, 'label'],
      [requested, 'request'],
    ] as const) {
      const server = await buildServer({ apps: [stored], role: 'developer' });
      const page = await server.inject({ method: 'GET', url: `${app}/oauth2` });
      expect(page.body).toContain(strings.app.reviewWarning[lost]);
      const saved = await server.inject(
        formPost(`${app}/redirects`, { redirectUris: 'https://client.example/new' }),
      );
      expect(saved.headers.location).toBe(`${app}/oauth2?notice=redirects-saved&lost=${lost}`);
      const notice = await server.inject({ method: 'GET', url: saved.headers.location ?? '' });
      expect(notice.body).toContain(strings.app.reviewLost[lost]);
    }
  });

  it('says so when the saved list changes nothing, and shows the current status', async (): Promise<void> => {
    const logs: string[] = [];
    const server = await buildServer({
      apps: [verified],
      logs,
      redirectUrisOutcome: 'unchanged',
      role: 'developer',
    });
    const saved = await server.inject(
      formPost(`${app}/redirects`, { redirectUris: 'https://client.example/callback' }),
    );

    expect(saved.statusCode).toBe(303);
    expect(saved.headers.location).toBe(`${app}/oauth2?notice=redirects-unchanged`);
    expect(auditEvents(logs)).toEqual([]);
    const page = await server.inject({ method: 'GET', url: saved.headers.location ?? '' });
    expect(page.body).toContain(strings.notices['redirects-unchanged']);
    expect(page.body).not.toContain(strings.app.reviewLost.label);
    // After a double click, this is where the owner sees what the first click changed.
    expect(page.body).toMatch(
      new RegExp(`<dt>${strings.app.statusLabel}</dt>\\s*<dd><span class="app-status">`, 'u'),
    );
  });

  it('shows the page again with the typed list and the failed line', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });

    const insecure = await server.inject(
      formPost(`${app}/redirects`, {
        redirectUris: 'https://ok.example/\nhttp://app.example/callback',
      }),
    );
    expect(insecure.statusCode).toBe(400);
    expect(errorAt(insecure.body, 'app-redirects')).toBe(strings.app.redirectsLineError([2]));
    expect(insecure.body).toContain('http://app.example/callback</textarea>');

    const missing = await server.inject(formPost(`${app}/redirects`));
    expect(missing.statusCode).toBe(400);
    expect(errorAt(missing.body, 'app-redirects')).toBe(strings.app.redirectsMissingError);
    expect(writes).toEqual([]);
  });

  it('explains the risk and switches skin sign-in through a CSRF-protected form', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    const url = `${app}/skin-verification`;

    const page = await server.inject({ method: 'GET', url });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(escapeHtml(strings.confirm.skin.risk));
    expect(page.body).toContain('name="enabled" value="true"');

    const rejected = await server.inject(formPost(url, { csrfToken: 'wrong', enabled: 'true' }));
    expect(rejected.statusCode).toBe(403);
    expect(writes).toEqual([]);

    const saved = await server.inject(formPost(url, { enabled: 'true' }));
    expect(saved.statusCode).toBe(303);
    expect(saved.headers.location).toBe(`${app}/oauth2?notice=skin-enabled`);
    const disabled = await server.inject(formPost(url, { enabled: 'false' }));
    expect(disabled.headers.location).toBe(`${app}/oauth2?notice=skin-disabled`);
    expect(writes).toEqual([
      ['setSkinVerification', appId, 'admin', true],
      ['setSkinVerification', appId, 'admin', false],
    ]);
  });

  it('offers to turn off skin sign-in once it is on', async (): Promise<void> => {
    const server = await buildServer({ apps: [{ ...managedApp, skinVerificationEnabled: true }] });
    const page = await server.inject({ method: 'GET', url: `${app}/oauth2` });
    expect(page.body).toContain(strings.oauth2.skin.on);
    const confirm = await server.inject({ method: 'GET', url: `${app}/skin-verification` });
    expect(confirm.body).toContain('name="enabled" value="false"');
    expect(confirm.body).not.toContain(escapeHtml(strings.confirm.skin.risk));
  });
});

describe('verification page of a developer', (): void => {
  const buildServer = useConsoleServers();
  const url = `${app}/verification`;

  it('states the status in words and offers the form only when it can be sent', async (): Promise<void> => {
    for (const [stored, offered] of [
      [managedApp, true],
      [requested, false],
      [verified, false],
    ] as const) {
      const server = await buildServer({ apps: [stored], role: 'developer' });
      const { body, statusCode } = await server.inject({ method: 'GET', url });
      expect(statusCode).toBe(200);
      expect(body).toContain(strings.review.status[stored.verification]);
      expect(body.includes(`action="${url}"`)).toBe(offered);
      expect(body.includes('name="note"')).toBe(offered);
      // Deciding stays with administrators.
      expect(body).not.toContain('/developers/admin/');
    }
  });

  it('records a verification request with its note', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ role: 'developer', writes });
    const response = await server.inject(
      formPost(url, { note: ' Used by the\r\n\r\ncommunity wiki ' }),
    );

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`${url}?notice=verification-requested`);
    // A browser sends line breaks from the text area, and the stored note is one line.
    expect(writes).toEqual([
      ['requestVerification', appId, viewerUuid, 'Used by the community wiki'],
    ]);
  });

  it('counts the note after its line breaks are gone', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ role: 'developer', writes });
    const note = Array.from({ length: 100 }, () => 'word').join('\r\n');
    const response = await server.inject(formPost(url, { note }));
    expect(response.headers.location).toBe(`${url}?notice=verification-requested`);
    expect(writes[0]?.[3]).toHaveLength(499);
  });

  it('drops a whitespace-only note and reports an application that is no longer requestable', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({
      role: 'developer',
      unavailable: ['requestVerification'],
      writes,
    });
    const response = await server.inject(formPost(url, { note: ' \n ' }));

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`${url}?notice=decision-outdated`);
    expect(writes).toEqual([['requestVerification', appId, viewerUuid, undefined]]);
  });

  it('refuses a second request without asking the storage', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    for (const stored of [requested, verified]) {
      const server = await buildServer({ apps: [stored], role: 'developer', writes });
      const response = await server.inject(formPost(url, { note: 'Again' }));
      expect(response.headers.location).toBe(`${url}?notice=decision-outdated`);
    }
    expect(writes).toEqual([]);
  });

  it('keeps a rejected note in the form', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ role: 'developer', writes });
    for (const note of ['Line\u0000break', 'x'.repeat(501), 'y'.repeat(1_001)]) {
      const response = await server.inject(formPost(url, { note }));
      expect(response.statusCode).toBe(400);
      expect(errorAt(response.body, 'verification-note')).toBe(strings.review.noteError);
      expect(response.body).toContain(`${note}</textarea>`);
    }
    expect(writes).toEqual([]);
  });
});

describe('applications the console does not open', (): void => {
  const buildServer = useConsoleServers();
  const pages = ['', '/delete', '/oauth2', '/secret', '/skin-verification', '/verification'];
  const forms = [
    [`${app}/delete`, {}],
    [`${app}/icon/delete`, {}],
    [`${app}/redirects`, { redirectUris: 'https://attacker.example/' }],
    [`${app}/secret/reset`, {}],
    [`${app}/skin-verification`, { enabled: 'true' }],
    [`${app}/verification`, { note: '' }],
  ] as const;

  it('never opens or changes a first-party client, not even for its owner', async (): Promise<void> => {
    expect(FIRST_PARTY_CLIENT_IDS).toEqual([CONSOLE_CLIENT_ID, ACCOUNT_CLIENT_ID]);
    for (const clientId of FIRST_PARTY_CLIENT_IDS) {
      const writes: ConsoleWrite[] = [];
      const server = await buildServer({ apps: [{ ...confidential, clientId }], writes });
      for (const page of pages) {
        const response = await server.inject({ method: 'GET', url: `${app}${page}` });
        expect(response.headers.location, page).toBe('/developers?notice=app-not-found');
      }
      for (const [url, fields] of forms) {
        const response = await server.inject(formPost(url, fields));
        expect(response.headers.location, url).toBe('/developers?notice=app-not-found');
      }
      const icon = await server.inject(iconPost(pngOf(64, 64)));
      expect(icon.headers.location).toBe('/developers?notice=app-not-found');
      const removal = await server.inject({
        method: 'GET',
        url: `/developers/admin/apps/${appId}/verification/remove`,
      });
      expect(removal.headers.location).toBe('/developers?notice=app-not-found');
      expect(writes).toEqual([]);

      const own = await server.inject({ method: 'GET', url: '/developers' });
      expect(own.body).not.toContain(clientId);
      expect(own.body).not.toContain(app);
      const all = await server.inject({ method: 'GET', url: '/developers/admin/apps' });
      expect(all.body).toContain(clientId);
      expect(all.body).toContain(strings.allApps.firstParty);
      expect(all.body).not.toContain(app);
    }
  });

  it('answers for a foreign application as if it did not exist', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ apps: [pendingApp], role: 'developer', writes });
    for (const page of pages) {
      const response = await server.inject({ method: 'GET', url: `${app}${page}` });
      expect(response.headers.location, page).toBe('/developers?notice=app-not-found');
    }
    for (const [url, fields] of forms) {
      const response = await server.inject(formPost(url, fields));
      expect(response.headers.location, url).toBe('/developers?notice=app-not-found');
    }
    expect(writes).toEqual([]);
  });

  it('reports an application that disappears during a change', async (): Promise<void> => {
    const server = await buildServer({
      unavailable: ['remove', 'setIcon', 'setSkinVerification', 'updateRedirectUris'],
    });
    for (const request of [
      formPost(`${app}/delete`),
      formPost(`${app}/redirects`, { redirectUris: 'https://client.example/' }),
      formPost(`${app}/skin-verification`, { enabled: 'true' }),
      iconPost(pngOf(64, 64)),
    ]) {
      const response = await server.inject(request);
      expect(response.headers.location).toBe('/developers?notice=app-not-found');
    }
  });
});

const applicationAuditSchema = z.object({
  actorUuid: z.string(),
  appId: z.string(),
  audit: z.literal(true),
  clientId: z.string(),
  event: z.string(),
});

/** The audit entries that name both the application and its public client ID. */
function applicationAudit(logs: readonly string[]): z.infer<typeof applicationAuditSchema>[] {
  return logs.flatMap((line) => {
    const entry = applicationAuditSchema.safeParse(JSON.parse(line));
    return entry.success ? [entry.data] : [];
  });
}

/** Text of the error tied to a control, or undefined when the control is valid. */
function errorAt(body: string, id: string): string | undefined {
  const control = new RegExp(`<(?:input|textarea) id="${id}"[^>]*>`, 'u').exec(body)?.[0] ?? '';
  expect(control).toContain(`${id}-hint`);
  const error = new RegExp(`<p class="field-error" id="${id}-error">([^<]*)</p>`, 'u').exec(body);
  expect(control.includes('aria-invalid="true"')).toBe(error !== null);
  expect(control.includes(`aria-describedby="${id}-error ${id}-hint"`)).toBe(error !== null);
  return error?.[1]?.replaceAll('&quot;', '"');
}

async function createApp(
  server: FastifyInstance,
  fields: Readonly<Record<string, string>>,
): Promise<LightMyRequestResponse> {
  return await server.inject(
    formPost('/developers/apps', {
      clientType: 'public',
      name: 'Example',
      redirectUris: 'https://client.example/callback',
      ...fields,
    }),
  );
}

const ICON_BOUNDARY = 'craftlogin-test-boundary';

type RawIconPost = InjectOptions & { readonly payload: Buffer };

function pngOf(width: number, height: number): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, width, height);
  return canvas.toBuffer('image/png');
}

/** Without a file the form lacks the file part altogether. */
function iconPost(png: Buffer | undefined, token = csrfToken): RawIconPost {
  const file =
    png === undefined
      ? []
      : [
          Buffer.from(
            `--${ICON_BOUNDARY}\r\ncontent-disposition: form-data; name="icon"; filename="icon.png"\r\ncontent-type: image/png\r\n\r\n`,
          ),
          png,
          Buffer.from('\r\n'),
        ];
  return rawIconPost(
    `multipart/form-data; boundary=${ICON_BOUNDARY}`,
    Buffer.concat([
      Buffer.from(
        `--${ICON_BOUNDARY}\r\ncontent-disposition: form-data; name="csrfToken"\r\n\r\n${token}\r\n`,
      ),
      ...file,
      Buffer.from(`--${ICON_BOUNDARY}--\r\n`),
    ]),
  );
}

function rawIconPost(contentType: string, payload: Buffer | string): RawIconPost {
  return {
    headers: { 'content-type': contentType },
    method: 'POST',
    payload: Buffer.from(payload),
    url: `${app}/icon`,
  };
}

/** The connection ended in the middle of the file. */
function cutOff(request: RawIconPost): RawIconPost {
  return { ...request, payload: request.payload.subarray(0, -80) };
}
