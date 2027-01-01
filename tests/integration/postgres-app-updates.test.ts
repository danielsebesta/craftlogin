import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  PrismaAppManager,
  type ManagedApp,
  type SecretReset,
} from '../../src/developers/app-management.js';
import { FIRST_PARTY_CLIENT_IDS } from '../../src/developers/console-client.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { ArrivalQueue } from '../../src/infrastructure/arrival-queue.js';
import { createDatabaseClient } from '../../src/infrastructure/database.js';
import { hashClientSecret, verifyClientSecret } from '../../src/oauth/client-secret.js';

const databaseUrl = requireDatabaseUrl();
const hashing = vi.hoisted(() => ({ before: (): Promise<unknown> => Promise.resolve() }));

vi.mock(import('../../src/oauth/client-secret.js'), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    hashClientSecret: async (secret: string): Promise<string> => {
      await hashing.before();
      return await original.hashClientSecret(secret);
    },
  };
});

describe('PostgreSQL application updates', (): void => {
  const ownerUuid = randomUUID();
  const otherDeveloperUuid = randomUUID();
  // The admin path takes the role argument directly — a persisted admin row
  // would change the global count the developer-access suite asserts on.
  const adminRoleUuid = randomUUID();
  const confidentialClientId = `update-test-conf-${randomUUID()}`;
  const publicClientId = `update-test-pub-${randomUUID()}`;
  let database: PrismaClient | null = null;

  beforeAll(async (): Promise<void> => {
    database = createDatabaseClient(databaseUrl);
    await database.$connect();
    await database.developer.createMany({
      data: [{ uuid: ownerUuid }, { uuid: otherDeveloperUuid }],
      skipDuplicates: true,
    });
    await database.app.createMany({
      data: [
        {
          clientId: confidentialClientId,
          clientSecretHash: await hashClientSecret('cls_initial-secret'),
          name: 'Update test confidential client',
          ownerUuid,
          redirectUris: ['https://app.example/callback'],
        },
        {
          clientId: publicClientId,
          name: 'Update test public client',
          ownerUuid,
          redirectUris: ['https://app.example/callback'],
        },
      ],
    });
  });

  afterAll(async (): Promise<void> => {
    if (database === null) {
      return;
    }
    await database.app.deleteMany({
      where: { clientId: { in: [confidentialClientId, publicClientId] } },
    });
    await database.developer.deleteMany({
      where: { uuid: { in: [ownerUuid, otherDeveloperUuid] } },
    });
    await database.$disconnect();
  });

  it('replaces redirect URIs only for the owner or an administrator', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);

    // Another developer must not be able to change the list.
    await expect(
      apps.updateRedirectUris(appId, otherDeveloperUuid, 'developer', [
        'https://attacker.example/callback',
      ]),
    ).resolves.toBe('unavailable');
    await expect(storedRedirectUris(databaseClient, appId)).resolves.toEqual([
      'https://app.example/callback',
    ]);

    const updatedList = [
      'https://app.example/callback',
      'https://app.example/secondary',
      'http://localhost:3000/oauth/return',
    ];
    await expect(apps.updateRedirectUris(appId, ownerUuid, 'developer', updatedList)).resolves.toBe(
      'changed',
    );
    await expect(storedRedirectUris(databaseClient, appId)).resolves.toEqual(updatedList);

    await expect(
      apps.updateRedirectUris(appId, adminRoleUuid, 'admin', ['https://admin.example/cb']),
    ).resolves.toBe('changed');
    await expect(storedRedirectUris(databaseClient, appId)).resolves.toEqual([
      'https://admin.example/cb',
    ]);
  });

  it('sends a verified application back through review when it changes', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const markVerified = async (): Promise<void> => {
      await databaseClient.app.update({ data: { verifiedAt: new Date() }, where: { id: appId } });
    };
    const verification = async (): Promise<string | undefined> =>
      (await apps.find(appId, ownerUuid, 'developer'))?.verification;

    await markVerified();
    await expect(
      apps.updateRedirectUris(appId, ownerUuid, 'developer', ['https://app.example/moved']),
    ).resolves.toBe('changed');
    await expect(verification()).resolves.toBe('none');

    await markVerified();
    await expect(
      apps.setIcon(appId, ownerUuid, 'developer', {
        hash: 'a'.repeat(64),
        png: Buffer.from('icon-bytes'),
      }),
    ).resolves.toBe(true);
    await expect(verification()).resolves.toBe('none');

    // A refused edit leaves the label alone.
    await markVerified();
    await expect(
      apps.updateRedirectUris(appId, otherDeveloperUuid, 'developer', ['https://x.example/cb']),
    ).resolves.toBe('unavailable');
    await expect(verification()).resolves.toBe('verified');
    await expect(apps.removeIcon(appId, ownerUuid, 'developer')).resolves.toBe(true);
    await expect(verification()).resolves.toBe('none');
  });

  it('leaves the label, the request and the revision alone when the list stays the same', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const list = ['https://same.example/a', 'https://same.example/b'];
    const save = async (redirectUris: string[]): Promise<string> =>
      await apps.updateRedirectUris(appId, ownerUuid, 'developer', redirectUris);
    await expect(save(list)).resolves.toBe('changed');

    for (const reviewed of [
      { verifiedAt: new Date('2026-03-04T05:06:07.000Z') },
      { verificationNote: 'Please', verificationRequestedAt: new Date('2026-03-04T05:06:07.000Z') },
    ]) {
      await databaseClient.app.update({ data: reviewed, where: { id: appId } });
      const before = await databaseClient.app.findUniqueOrThrow({ where: { id: appId } });

      await expect(save(list)).resolves.toBe('unchanged');

      await expect(databaseClient.app.findUniqueOrThrow({ where: { id: appId } })).resolves.toEqual(
        before,
      );
      await databaseClient.app.update({
        data: { verificationNote: null, verificationRequestedAt: null, verifiedAt: null },
        where: { id: appId },
      });
    }

    // Of two equal submissions at once, one is the change and the other one finds it made.
    for (let round = 0; round < 10; round += 1) {
      const { revision } = await databaseClient.app.findUniqueOrThrow({ where: { id: appId } });
      const next = [`https://same.example/${round.toString()}`];
      expect((await Promise.all([save(next), save(next)])).toSorted()).toEqual([
        'changed',
        'unchanged',
      ]);
      const after = await databaseClient.app.findUniqueOrThrow({ where: { id: appId } });
      expect(after.revision).toBe(revision + 1);
    }
  });

  it('lists and counts applications without reading their redirect URIs', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);

    const full = await apps.list(ownerUuid);
    const summaries = await apps.listSummaries(ownerUuid);

    expect(full.length).toBeGreaterThan(1);
    expect(summaries).toEqual(full.map((app) => ({ ...app, redirectUris: undefined })));
    expect(summaries[0]).not.toHaveProperty('redirectUris');
    await expect(apps.countOwned(ownerUuid)).resolves.toBe(full.length);
    await expect(apps.countOwned(otherDeveloperUuid)).resolves.toBe(0);
  });

  it('refuses an approval for a version the administrator did not see', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const current = async (): Promise<ManagedApp | undefined> =>
      await apps.find(appId, ownerUuid, 'developer');
    await expect(apps.requestVerification(appId, ownerUuid, undefined)).resolves.toBe('applied');
    const reviewed = (await current())?.revision ?? -1;

    await apps.updateRedirectUris(appId, ownerUuid, 'developer', ['https://swapped.example/cb']);
    await expect(apps.requestVerification(appId, ownerUuid, undefined)).resolves.toBe('applied');

    await expect(apps.decideVerification(appId, 'approve', reviewed)).resolves.toBe('unavailable');
    expect((await current())?.verification).toBe('requested');
    await expect(apps.decideVerification(appId, 'approve', reviewed + 1)).resolves.toBe('applied');
    await expect(apps.decideVerification(appId, 'revoke', reviewed + 1)).resolves.toBe('applied');
  });

  it('switches skin verification only for the owner', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const enabled = async (): Promise<boolean | undefined> =>
      (await apps.find(appId, ownerUuid, 'developer'))?.skinVerificationEnabled;

    await expect(enabled()).resolves.toBe(false);
    await expect(
      apps.setSkinVerification(appId, otherDeveloperUuid, 'developer', true),
    ).resolves.toBe(false);
    await expect(enabled()).resolves.toBe(false);

    await expect(apps.setSkinVerification(appId, ownerUuid, 'developer', true)).resolves.toBe(true);
    await expect(enabled()).resolves.toBe(true);
    await expect(apps.setSkinVerification(appId, adminRoleUuid, 'admin', false)).resolves.toBe(
      true,
    );
    await expect(enabled()).resolves.toBe(false);
  });

  it.each(FIRST_PARTY_CLIENT_IDS)('never edits or removes %s', async (clientId): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);

    // A database that has served the application already holds the seeded clients.
    const seeded = await databaseClient.app.findUnique({ where: { clientId } });
    const firstParty =
      seeded ??
      (await databaseClient.app.create({ data: { clientId, name: clientId, redirectUris: [] } }));
    try {
      await expect(
        apps.setSkinVerification(firstParty.id, adminRoleUuid, 'admin', true),
      ).resolves.toBe(false);
      await expect(
        apps.updateRedirectUris(firstParty.id, adminRoleUuid, 'admin', ['https://x.example/cb']),
      ).resolves.toBe('unavailable');
      await expect(
        apps.setIcon(firstParty.id, adminRoleUuid, 'admin', {
          hash: 'a'.repeat(64),
          png: Buffer.from('icon-bytes'),
        }),
      ).resolves.toBe(false);
      await expect(apps.remove(firstParty.id, adminRoleUuid, 'admin')).resolves.toBe(false);
      await expect(apps.removeIcon(firstParty.id, adminRoleUuid, 'admin')).resolves.toBe(false);

      // Even a row with a secret, an owner and no label stays out of reach.
      await databaseClient.app.update({
        data: {
          clientSecretHash: await hashClientSecret('cls_first-party'),
          ownerUuid,
          verifiedAt: null,
        },
        where: { id: firstParty.id },
      });
      await expect(apps.resetSecret(firstParty.id, adminRoleUuid, 'admin')).resolves.toEqual({
        status: 'unavailable',
      });
      await expect(apps.requestVerification(firstParty.id, ownerUuid, undefined)).resolves.toBe(
        'unavailable',
      );
      await expect(
        apps.decideVerification(firstParty.id, 'approve', firstParty.revision),
      ).resolves.toBe('unavailable');
    } finally {
      if (seeded === null) {
        await databaseClient.app.delete({ where: { id: firstParty.id } });
      } else {
        await databaseClient.app.update({ data: seeded, where: { id: seeded.id } });
      }
    }
  });

  it('rejects redirect lists that violate the exact-match rules', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const before = await storedRedirectUris(databaseClient, appId);

    for (const redirectUris of [
      [],
      ['http://app.example/callback'],
      ['https://*.example/callback'],
      ['https://app.example/cb#fragment'],
      ['https://app.example/cb', 'https://app.example/cb'],
      ['https://app.example/\u0000'],
      Array.from({ length: 5 }, (_unused, index): string =>
        `https://app.example/${index.toString()}`.padEnd(2_000, 'x'),
      ),
    ]) {
      await expect(
        apps.updateRedirectUris(appId, ownerUuid, 'developer', redirectUris),
      ).rejects.toThrow();
    }
    await expect(storedRedirectUris(databaseClient, appId)).resolves.toEqual(before);
  });

  it('rotates the confidential secret so only the new value verifies', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);

    // Another developer must not rotate the secret.
    await expect(apps.resetSecret(appId, otherDeveloperUuid, 'developer')).resolves.toEqual({
      status: 'unavailable',
    });

    const rotated = await apps.resetSecret(appId, ownerUuid, 'developer');
    const clientSecret = rotated.status === 'reset' ? rotated.clientSecret : '';
    expect(clientSecret).toMatch(/^cls_[A-Za-z0-9_-]{43}$/u);
    expect(clientSecret).not.toBe('cls_initial-secret');

    await expect(isStoredSecret(databaseClient, appId, clientSecret)).resolves.toBe(true);
    await expect(isStoredSecret(databaseClient, appId, 'cls_initial-secret')).resolves.toBe(false);
  });

  it('cannot rotate a secret for a public client or a missing application', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const publicAppId = await requireAppId(databaseClient, publicClientId);

    for (const appId of [publicAppId, randomUUID()]) {
      await expect(apps.resetSecret(appId, ownerUuid, 'developer')).resolves.toEqual({
        status: 'unavailable',
      });
    }

    const stored = await databaseClient.app.findUniqueOrThrow({
      select: { clientSecretHash: true },
      where: { id: publicAppId },
    });
    expect(stored.clientSecretHash).toBeNull();
  });

  it('never shows a secret that an overlapping reset has replaced', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    // Two managers stand for two processes, which share nothing but the database.
    const managers = [new PrismaAppManager(databaseClient), new PrismaAppManager(databaseClient)];

    for (let round = 0; round < 5; round += 1) {
      const resets = await Promise.all(
        managers.map((apps) => apps.resetSecret(appId, ownerUuid, 'developer')),
      );

      const shown = resets.flatMap((reset): string[] =>
        reset.status === 'reset' ? [reset.clientSecret] : [],
      );
      expect(resets.map(({ status }) => status).toSorted()).toEqual(['replaced', 'reset']);
      await expect(isStoredSecret(databaseClient, appId, shown[0] ?? '')).resolves.toBe(true);
    }
  });

  it('leaves the only database connection free while a reset hashes', async (): Promise<void> => {
    const single = createDatabaseClient(databaseUrl, 1);
    let otherQuery: number | undefined;
    // The hash waits for this query. If the reset kept the connection, neither could finish.
    hashing.before = async (): Promise<void> => {
      otherQuery = await single.app.count();
    };
    try {
      const apps = new PrismaAppManager(single);
      const appId = await requireAppId(single, confidentialClientId);

      const reset = await apps.resetSecret(appId, ownerUuid, 'developer');

      expect(reset.status).toBe('reset');
      expect(otherQuery).toBeGreaterThan(0);
    } finally {
      hashing.before = (): Promise<void> => Promise.resolve();
      await single.$disconnect();
    }
  });

  it('stores the secret of the last answer when resets wait for each other', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const queue = new ArrivalQueue();

    const answers = await Promise.all(
      Array.from({ length: 6 }, async (): Promise<SecretReset> => {
        const turn = queue.join(appId);
        await turn.ready;
        const reset = await apps.resetSecret(appId, ownerUuid, 'developer');
        turn.leave();
        return reset;
      }),
    );

    expect(answers.every(({ status }): boolean => status === 'reset')).toBe(true);
    const last = answers.at(-1);
    await expect(
      isStoredSecret(databaseClient, appId, last?.status === 'reset' ? last.clientSecret : ''),
    ).resolves.toBe(true);
  });

  async function isStoredSecret(
    databaseClient: PrismaClient,
    appId: string,
    clientSecret: string,
  ): Promise<boolean> {
    const { clientSecretHash } = await databaseClient.app.findUniqueOrThrow({
      select: { clientSecretHash: true },
      where: { id: appId },
    });
    return await verifyClientSecret(clientSecretHash ?? '', clientSecret, '203.0.113.7');
  }

  async function requireAppId(databaseClient: PrismaClient, clientId: string): Promise<string> {
    const app = await databaseClient.app.findUnique({ select: { id: true }, where: { clientId } });
    if (app === null) {
      throw new Error('The update test application was not created');
    }
    return app.id;
  }

  async function storedRedirectUris(
    databaseClient: PrismaClient,
    appId: string,
  ): Promise<readonly string[]> {
    const app = await databaseClient.app.findUniqueOrThrow({
      select: { redirectUris: true },
      where: { id: appId },
    });
    return app.redirectUris;
  }
});

function requireDatabase(database: PrismaClient | null): PrismaClient {
  if (database === null) {
    throw new Error('PostgreSQL integration test client is not initialized');
  }
  return database;
}

function requireDatabaseUrl(): string {
  const value = process.env['TEST_DATABASE_URL'];
  if (value === undefined) {
    throw new Error('TEST_DATABASE_URL is required for PostgreSQL application update tests');
  }
  return value;
}
