import { describe, expect, it } from 'vitest';

import type { ManagedApp } from '../../src/developers/app-management.js';
import {
  LastAdministratorError,
  OwnerAccessError,
  type DeveloperListEntry,
} from '../../src/developers/developer-repository.js';
import { english } from '../../src/locales/en.js';
import {
  appId,
  auditEvents,
  formPost,
  managedApp,
  otherDeveloper,
  otherUuid,
  ownerlessApp,
  ownerUuid,
  pendingApp,
  useConsoleServers,
  viewerUuid,
  type ConsoleWrite,
} from './support/console-server.js';

const strings = english.developer;
const application = `/developers/apps/${appId}`;
const review = `/developers/admin/apps/${appId}/verification`;
const developer = `/developers/admin/developers/${otherUuid}`;
const verified: ManagedApp = { ...managedApp, verification: 'verified' };
const blockedDeveloper: DeveloperListEntry = {
  ...otherDeveloper,
  blockedAt: '2026-12-25T09:00:00.000Z',
};

describe('review queue', (): void => {
  const buildServer = useConsoleServers();

  it('shows what is approved: the owner with the full UUID, the addresses and the note', async (): Promise<void> => {
    const server = await buildServer({ apps: [pendingApp] });
    const { body } = await server.inject({ method: 'GET', url: '/developers/admin/reviews' });

    expect(body).toContain('OtherPlayer');
    expect(body).toContain(`<code>${otherUuid}</code>`);
    expect(body).toContain('<code>https://client.example/<wbr>callback</code>');
    expect(body).toContain('Community wiki used by 500 players');
    expect(body).toContain('<time datetime="2026-02-08T09:00:00.000Z">8 Feb 2026</time>');
    expect(body).toContain('name="revision" value="7"');
    expect(body).toContain('name="origin" value="queue"');
    expect(body).toContain('name="decision" value="approve"');
    expect(body).toContain('name="decision" value="reject"');
  });

  it('says that nothing waits and that more requests follow', async (): Promise<void> => {
    const idle = await buildServer();
    const empty = await idle.inject({ method: 'GET', url: '/developers/admin/reviews' });
    expect(empty.body).toContain(strings.reviews.empty);

    const waiting: ManagedApp = {
      ...ownerlessApp,
      verification: 'requested',
      verificationRequestedAt: '2026-02-08T09:00:00.000Z',
    };
    const busy = await buildServer({ pending: { apps: [waiting], total: 60 } });
    const page = await busy.inject({ method: 'GET', url: '/developers/admin/reviews' });
    expect(page.body).toContain('The first 1 of 60 are shown.');
    expect(page.body).toContain(strings.app.noOwner);
    expect(page.body).toContain(strings.review.noNote);
  });

  it('decides with the revision on screen and returns to where the decision was made', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const logs: string[] = [];
    const server = await buildServer({ apps: [pendingApp], logs, writes });
    for (const [decision, origin, location] of [
      ['approve', 'queue', '/developers/admin/reviews?notice=verification-approved'],
      ['reject', 'queue', '/developers/admin/reviews?notice=verification-rejected'],
      ['approve', 'application', `${application}/verification?notice=verification-approved`],
      ['reject', 'application', `${application}/verification?notice=verification-rejected`],
      ['revoke', 'application', `${application}/verification?notice=verification-revoked`],
    ] as const) {
      const response = await server.inject(formPost(review, { decision, origin, revision: '7' }));
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe(location);
    }
    expect(writes).toEqual([
      ['decideVerification', appId, 'approve', 7],
      ['decideVerification', appId, 'reject', 7],
      ['decideVerification', appId, 'approve', 7],
      ['decideVerification', appId, 'reject', 7],
      ['decideVerification', appId, 'revoke', 7],
    ]);
    expect(auditEvents(logs)).toHaveLength(5);
  });

  it('reports a decision about a page that is out of date', async (): Promise<void> => {
    const logs: string[] = [];
    const server = await buildServer({ logs, unavailable: ['decideVerification'] });
    for (const [origin, location] of [
      ['queue', '/developers/admin/reviews?notice=decision-outdated'],
      ['application', `${application}/verification?notice=decision-outdated`],
    ] as const) {
      const response = await server.inject(
        formPost(review, { decision: 'approve', origin, revision: '1' }),
      );
      expect(response.headers.location).toBe(location);
    }
    expect(auditEvents(logs)).toEqual([]);
  });

  it('rejects an unreadable decision without touching the application', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    const unreadable: Record<string, string>[] = [
      { decision: 'destroy', origin: 'queue', revision: '0' },
      { decision: 'approve', origin: 'queue', revision: '-1' },
      { decision: 'approve', origin: 'queue' },
    ];
    for (const fields of unreadable) {
      const response = await server.inject(formPost(review, fields));
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe('/developers/admin/reviews?notice=invalid-form');
    }
    const elsewhere = await server.inject(
      formPost(review, { decision: 'approve', origin: 'https://attacker.example', revision: '0' }),
    );
    expect(elsewhere.headers.location).toBe(`${application}/verification?notice=invalid-form`);
    expect(writes).toEqual([]);
  });
});

describe('verification page of an administrator', (): void => {
  const buildServer = useConsoleServers();
  const url = `${application}/verification`;

  it('verifies an application nobody asked to review', async (): Promise<void> => {
    const server = await buildServer();
    const { body } = await server.inject({ method: 'GET', url });
    expect(body).toContain(strings.review.verifyAction);
    expect(body).toContain('name="origin" value="application"');
    expect(body).toContain('name="revision" value="7"');
    expect(body).toContain('<code>https://client.example/<wbr>callback</code>');
    expect(body).not.toContain('value="reject"');
    expect(body).not.toContain('name="note"');
  });

  it('removes a verification only through a confirmation that names the revision', async (): Promise<void> => {
    const server = await buildServer({ apps: [verified] });
    const page = await server.inject({ method: 'GET', url });
    expect(page.body).toContain(`href="${review}/remove"`);
    expect(page.body).not.toContain(`action="${review}"`);

    const confirm = await server.inject({ method: 'GET', url: `${review}/remove` });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.body).toContain(strings.confirm.removeVerification.heading);
    expect(confirm.body).toContain(`action="${review}"`);
    expect(confirm.body).toContain('name="decision" value="revoke"');
    expect(confirm.body).toContain('name="revision" value="7"');

    const unverified = await buildServer({ apps: [pendingApp] });
    const outdated = await unverified.inject({ method: 'GET', url: `${review}/remove` });
    expect(outdated.headers.location).toBe(`${url}?notice=decision-outdated`);
  });
});

describe('list of all applications', (): void => {
  const buildServer = useConsoleServers();
  const url = '/developers/admin/apps';

  it('lists owner, client ID and status, and searches in the storage', async (): Promise<void> => {
    const reads: ConsoleWrite[] = [];
    const server = await buildServer({ apps: [pendingApp], pageCount: 3, reads });
    const { body } = await server.inject({ method: 'GET', url: `${url}?q=+Local+%26+map+&page=2` });

    expect(reads).toEqual([['listAll', { page: 2, text: 'Local & map' }]]);
    expect(body).toContain(`<a href="${application}"><bdi>Local map client</bdi></a>`);
    expect(body).toContain('<p class="row-list-meta">OtherPlayer</p>');
    expect(body).toContain('<code class="row-list-meta">cl_local-map</code>');
    expect(body).toContain('Review pending');
    expect(body).toContain('value="Local &amp; map"');
    // The other pages keep the search.
    expect(body).toContain(`rel="prev" href="${url}?page=1&amp;q=Local+%26+map"`);
    expect(body).toContain(`rel="next" href="${url}?page=3&amp;q=Local+%26+map"`);
    expect(body).toContain('Page 2 of 3');
  });

  it('shows the last page for a page past the end', async (): Promise<void> => {
    const server = await buildServer({ pageCount: 3 });
    const { body } = await server.inject({ method: 'GET', url: `${url}?page=40` });
    expect(body).toContain('Page 3 of 3');
    expect(body).toContain(`rel="prev" href="${url}?page=2"`);
    expect(body).not.toContain('rel="next"');
  });

  it('finds nothing instead of failing for text no name can contain', async (): Promise<void> => {
    const reads: ConsoleWrite[] = [];
    const server = await buildServer({ reads });
    for (const q of ['%00', '%E2%80%8B', 'a%0Ab']) {
      const response = await server.inject({ method: 'GET', url: `${url}?q=${q}` });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain(strings.allApps.empty);
    }
    expect(reads).toEqual([]);

    // Names in Persian or Sinhala may contain an invisible joiner.
    await server.inject({ method: 'GET', url: `${url}?q=%DB%8C%E2%80%8C%D9%87` });
    expect(reads).toEqual([['listAll', { page: 1, text: 'ی\u200cه' }]]);
  });

  it('asks for no icon that a block has stopped, and still offers its removal', async (): Promise<void> => {
    const stopped = { ...pendingApp, iconHash: 'a'.repeat(64), iconStopped: true as const };
    const server = await buildServer({ apps: [stopped] });
    for (const page of [url, application]) {
      const { body } = await server.inject({ method: 'GET', url: page });
      expect(body).toContain('app-tile-monogram" aria-hidden="true">L</span>');
      expect(body).not.toContain('/icon?v=');
    }
    const general = await server.inject({ method: 'GET', url: application });
    expect(general.body).toContain(strings.general.iconRemoveAction);
  });

  it('marks an application without an owner', async (): Promise<void> => {
    const server = await buildServer({ apps: [ownerlessApp] });
    const { body } = await server.inject({ method: 'GET', url });
    expect(body).toContain(`<p class="row-list-meta">${strings.app.noOwner}</p>`);
  });
});

describe('list of developers', (): void => {
  const buildServer = useConsoleServers();
  const url = '/developers/admin/developers';

  it('links every developer and pages through the storage', async (): Promise<void> => {
    const reads: ConsoleWrite[] = [];
    const server = await buildServer({
      developers: [
        { ...otherDeveloper, role: 'admin', uuid: ownerUuid, verified: true },
        otherDeveloper,
      ],
      ownerUuid: ownerUuid.toUpperCase(),
      pageCount: 2,
      reads,
    });
    const { body } = await server.inject({ method: 'GET', url });
    expect(reads).toEqual([['listDevelopers', { page: 1 }]]);
    expect(body).toContain(`<a href="${developer}">OtherPlayer</a>`);
    expect(body).toContain(`<code>${otherUuid}</code>`);
    expect(body).toContain(strings.developers.ownerRole);
    expect(body).toContain(strings.developers.verifiedBadge);
    expect(body).toContain(`rel="next" href="${url}?page=2"`);
  });

  it('narrows the list to blocked developers', async (): Promise<void> => {
    const reads: ConsoleWrite[] = [];
    const server = await buildServer({ developers: [blockedDeveloper], pageCount: 2, reads });
    const { body } = await server.inject({ method: 'GET', url: `${url}?filter=blocked` });
    expect(reads).toEqual([['listDevelopers', { blocked: true, page: 1 }]]);
    expect(body).toContain('1 blocked developer');
    expect(body).toContain(`rel="next" href="${url}?filter=blocked&amp;page=2"`);

    const none = await buildServer();
    const empty = await none.inject({ method: 'GET', url: `${url}?filter=blocked` });
    expect(empty.body).toContain('0 blocked developers');
    expect(empty.body).toContain(`<a href="${url}">${strings.developers.showEveryone}</a>`);
  });

  it('finds a developer by name or UUID in any letter case', async (): Promise<void> => {
    const reads: ConsoleWrite[] = [];
    const server = await buildServer({ players: { OtherPlayer: otherUuid }, reads });
    for (const q of ['OtherPlayer', otherUuid.toUpperCase(), otherUuid.replaceAll('-', '')]) {
      const { body } = await server.inject({ method: 'GET', url: `${url}?q=${q}` });
      expect(body).toContain(`<a href="${developer}">OtherPlayer</a>`);
    }
    expect(reads).toEqual(Array(3).fill(['listDevelopers', { uuid: otherUuid }]));
  });

  it('tells an unknown player from one who has not opened the console', async (): Promise<void> => {
    const server = await buildServer({ developers: [], players: { NewComer: otherUuid } });
    const unknown = await server.inject({ method: 'GET', url: `${url}?q=Nobody` });
    expect(unknown.statusCode).toBe(200);
    expect(unknown.body).toContain(strings.developers.empty);

    // The name as Mojang spells it and the full UUID, whichever of the two was searched.
    for (const q of ['newcomer', otherUuid]) {
      const newcomer = await server.inject({ method: 'GET', url: `${url}?q=${q}` });
      expect(newcomer.body).toContain(strings.developers.unregistered);
      expect(newcomer.body).toContain(`<a href="${developer}">NewComer</a>`);
      expect(newcomer.body).toContain(`<code>${otherUuid}</code>`);
    }
  });

  it('names a developer whose account was deleted, but asks for one player only', async (): Promise<void> => {
    const { appCount, createdAt, role, uuid } = otherDeveloper;
    const server = await buildServer({
      developers: [{ appCount, createdAt, role, uuid, verified: false }],
      players: { OtherPlayer: otherUuid },
    });
    const found = await server.inject({ method: 'GET', url: `${url}?q=otherplayer` });
    expect(found.body).toContain(`<a href="${developer}">OtherPlayer</a>`);
    const list = await server.inject({ method: 'GET', url });
    expect(list.body).toContain(`<a href="${developer}">${otherUuid}</a>`);
    expect(list.body).not.toContain('OtherPlayer');
  });
});

describe('developer page', (): void => {
  const buildServer = useConsoleServers();

  it('offers the role, the mark and the block', async (): Promise<void> => {
    const server = await buildServer();
    const { body } = await server.inject({
      method: 'GET',
      url: `/developers/admin/developers/${otherUuid.toUpperCase()}`,
    });
    expect(body).toContain('OtherPlayer</h1>');
    expect(body).toContain(`action="${developer}/role"`);
    expect(body).toContain('<option value="developer" selected>');
    expect(body).toContain(`action="${developer}/verification"`);
    expect(body).toContain('name="decision" value="verify"');
    expect(body).toContain(`href="${developer}/block"`);
    expect(body).toContain(`href="/developers/admin/apps?q=${otherUuid}"`);
  });

  it('offers a role and a block for a player without a record', async (): Promise<void> => {
    const server = await buildServer({ developers: [] });
    const { body, statusCode } = await server.inject({ method: 'GET', url: developer });
    expect(statusCode).toBe(200);
    expect(body).toContain(strings.developers.unregisteredLead);
    expect(body).toContain(`action="${developer}/role"`);
    expect(body).toContain(`href="${developer}/block"`);
    expect(body).not.toContain(`action="${developer}/verification"`);
  });

  it('names a player without a record on every page before a decision', async (): Promise<void> => {
    const known = await buildServer({ developers: [], players: { NewComer: otherUuid } });
    const page = await known.inject({ method: 'GET', url: developer });
    expect(page.body).toContain('<h1>NewComer</h1>');
    expect(page.body).toContain(`<code>${otherUuid}</code>`);
    const block = await known.inject({ method: 'GET', url: `${developer}/block` });
    expect(block.body).toContain('NewComer');
    expect(block.body).toContain(`<code>${otherUuid}</code>`);

    // Mojang does not know the player or does not answer: the UUID stands in for the name.
    const unknown = await buildServer({ developers: [] });
    const nameless = await unknown.inject({ method: 'GET', url: developer });
    expect(nameless.body).toContain(`<h1>${otherUuid}</h1>`);
  });

  it('offers only the unblock for a blocked developer', async (): Promise<void> => {
    const server = await buildServer({ developers: [blockedDeveloper] });
    const { body } = await server.inject({ method: 'GET', url: developer });
    expect(body).toContain(`action="${developer}/unblock"`);
    expect(body).toContain('25 Dec 2026');
    expect(body).not.toContain(`action="${developer}/role"`);
    expect(body).not.toContain(`action="${developer}/verification"`);
    expect(body).not.toContain(`href="${developer}/block"`);
  });

  it('changes a role and records it', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const logs: string[] = [];
    const server = await buildServer({ logs, writes });
    const response = await server.inject(formPost(`${developer}/role`, { role: 'admin' }));
    expect(response.headers.location).toBe(`${developer}?notice=role-saved`);
    expect(writes).toEqual([['setRole', otherUuid, 'admin']]);
    expect(auditEvents(logs)).toEqual([
      { actorUuid: viewerUuid, developerUuid: otherUuid, event: 'admin_developer_access_changed' },
    ]);

    const invalid = await server.inject(formPost(`${developer}/role`, { role: 'owner' }));
    expect(invalid.headers.location).toBe(`${developer}?notice=invalid-form`);
    expect(writes).toHaveLength(1);
  });

  it('sends administrators who give up their own role to a page they can still open', async (): Promise<void> => {
    const server = await buildServer();
    const own = `/developers/admin/developers/${viewerUuid}`;
    const demoted = await server.inject(formPost(`${own}/role`, { role: 'developer' }));
    expect(demoted.headers.location).toBe('/developers?notice=role-saved');
    const kept = await server.inject(formPost(`${own}/role`, { role: 'admin' }));
    expect(kept.headers.location).toBe(`${own}?notice=role-saved`);
  });

  it('does not let a role form that predates a block lift it', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const logs: string[] = [];
    const server = await buildServer({ developers: [blockedDeveloper], logs, writes });
    const response = await server.inject(formPost(`${developer}/role`, { role: 'developer' }));

    expect(response.headers.location).toBe(`${developer}?notice=developer-is-blocked`);
    expect(writes).toEqual([]);
    expect(auditEvents(logs)).toEqual([]);
  });

  it('marks and unmarks a developer', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({
      developers: [{ ...otherDeveloper, verified: true }],
      writes,
    });
    const page = await server.inject({ method: 'GET', url: developer });
    expect(page.body).toContain('verification-badge-verified');
    expect(page.body).toContain('name="decision" value="revoke"');

    const verify = await server.inject(
      formPost(`${developer}/verification`, { decision: 'verify' }),
    );
    expect(verify.headers.location).toBe(`${developer}?notice=developer-verified`);
    const revoke = await server.inject(
      formPost(`${developer}/verification`, { decision: 'revoke' }),
    );
    expect(revoke.headers.location).toBe(`${developer}?notice=developer-unverified`);
    const invalid = await server.inject(
      formPost(`${developer}/verification`, { decision: 'approve' }),
    );
    expect(invalid.headers.location).toBe(`${developer}?notice=invalid-form`);
    expect(writes).toEqual([
      ['setVerified', otherUuid, true],
      ['setVerified', otherUuid, false],
    ]);
  });

  it('reports decisions that no longer apply', async (): Promise<void> => {
    const logs: string[] = [];
    const server = await buildServer({ logs, unavailable: ['setVerified', 'block', 'unblock'] });
    for (const request of [
      formPost(`${developer}/verification`, { decision: 'verify' }),
      formPost(`${developer}/block`),
      formPost(`${developer}/unblock`),
    ]) {
      const response = await server.inject(request);
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe(`${developer}?notice=decision-outdated`);
    }
    expect(auditEvents(logs)).toEqual([]);
  });

  it('says what a block does before it happens', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const server = await buildServer({ writes });
    const { body } = await server.inject({ method: 'GET', url: `${developer}/block` });
    for (const line of strings.confirm.blockDeveloper.body) {
      expect(body).toContain(line);
    }
    expect(body).toContain(`<code>${otherUuid}</code>`);
    expect(body).toContain(`action="${developer}/block"`);
    expect(body).not.toContain(strings.confirm.blockDeveloper.ownAccount);
    expect(writes).toEqual([]);

    const own = await server.inject({
      method: 'GET',
      url: `/developers/admin/developers/${viewerUuid}/block`,
    });
    expect(own.body).toContain(strings.confirm.blockDeveloper.ownAccount);
  });

  it('blocks and unblocks a developer, ends the sessions and records both', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const logs: string[] = [];
    const server = await buildServer({ logs, writes });

    const blocked = await server.inject(
      formPost(`/developers/admin/developers/${otherUuid.toUpperCase()}/block`),
    );
    expect(blocked.statusCode).toBe(303);
    expect(blocked.headers.location).toBe(`${developer}?notice=developer-blocked`);
    const unblocked = await server.inject(formPost(`${developer}/unblock`));
    expect(unblocked.statusCode).toBe(303);
    expect(unblocked.headers.location).toBe(`${developer}?notice=developer-unblocked`);

    // Sessions end only after the block, so none can be renewed in between.
    expect(writes).toEqual([
      ['block', otherUuid],
      ['revokeAll', otherUuid],
      ['unblock', otherUuid],
    ]);
    expect(auditEvents(logs)).toEqual([
      { actorUuid: viewerUuid, developerUuid: otherUuid, event: 'admin_developer_blocked' },
      { actorUuid: viewerUuid, developerUuid: otherUuid, event: 'admin_developer_unblocked' },
    ]);
  });

  it.each([
    ['the final administrator', new LastAdministratorError('final'), 'last-admin'],
    ['the configured owner', new OwnerAccessError('owner'), 'owner-protected'],
  ])('explains why %s cannot be blocked', async (_name, blockError, notice): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const logs: string[] = [];
    const server = await buildServer({ blockError, logs, writes });

    const response = await server.inject(formPost(`${developer}/block`));

    expect(response.headers.location).toBe(`${developer}?notice=${notice}`);
    expect(writes).toEqual([]);
    expect(auditEvents(logs)).toEqual([]);
  });

  it('keeps the configured owner read-only', async (): Promise<void> => {
    const writes: ConsoleWrite[] = [];
    const owner = `/developers/admin/developers/${ownerUuid}`;
    const server = await buildServer({
      developers: [{ ...otherDeveloper, role: 'admin', uuid: ownerUuid, verified: true }],
      ownerUuid,
      writes,
    });
    const page = await server.inject({ method: 'GET', url: owner });
    expect(page.body).toContain(strings.developers.ownerLead);
    expect(page.body).not.toContain(`"${owner}/`);

    for (const request of [
      { method: 'GET', url: `${owner}/block` } as const,
      formPost(`${owner}/block`),
      formPost(`${owner}/unblock`),
      formPost(`${owner}/role`, { role: 'developer' }),
      formPost(`${owner}/verification`, { decision: 'revoke' }),
    ]) {
      const response = await server.inject(request);
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe(`${owner}?notice=owner-protected`);
    }
    expect(writes).toEqual([]);
  });
});
