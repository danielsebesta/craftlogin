import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaAppManager, type ManagedApp } from '../../src/developers/app-management.js';
import { CONSOLE_CLIENT_ID } from '../../src/developers/console-client.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { createDatabaseClient } from '../../src/infrastructure/database.js';
import { hashClientSecret, verifyClientSecret } from '../../src/oauth/client-secret.js';

const databaseUrl = requireDatabaseUrl();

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
    ).resolves.toBe(false);
    await expect(storedRedirectUris(databaseClient, appId)).resolves.toEqual([
      'https://app.example/callback',
    ]);

    const updatedList = [
      'https://app.example/callback',
      'https://app.example/secondary',
      'http://localhost:3000/oauth/return',
    ];
    await expect(apps.updateRedirectUris(appId, ownerUuid, 'developer', updatedList)).resolves.toBe(
      true,
    );
    await expect(storedRedirectUris(databaseClient, appId)).resolves.toEqual(updatedList);

    await expect(
      apps.updateRedirectUris(appId, adminRoleUuid, 'admin', ['https://admin.example/cb']),
    ).resolves.toBe(true);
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
      (await apps.list(ownerUuid, 'developer')).find((app): boolean => app.id === appId)
        ?.verification;

    await markVerified();
    await expect(
      apps.updateRedirectUris(appId, ownerUuid, 'developer', ['https://app.example/moved']),
    ).resolves.toBe(true);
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
    ).resolves.toBe(false);
    await expect(verification()).resolves.toBe('verified');
    await expect(apps.removeIcon(appId, ownerUuid, 'developer')).resolves.toBe(true);
    await expect(verification()).resolves.toBe('none');
  });

  it('refuses an approval for a version the administrator did not see', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const current = async (): Promise<ManagedApp | undefined> =>
      (await apps.list(ownerUuid, 'developer')).find((app): boolean => app.id === appId);
    await expect(apps.requestVerification(appId, ownerUuid, undefined)).resolves.toBe('applied');
    const reviewed = (await current())?.revision ?? -1;

    await apps.updateRedirectUris(appId, ownerUuid, 'developer', ['https://swapped.example/cb']);
    await expect(apps.requestVerification(appId, ownerUuid, undefined)).resolves.toBe('applied');

    await expect(apps.decideVerification(appId, 'approve', reviewed)).resolves.toBe('unavailable');
    expect((await current())?.verification).toBe('requested');
    await expect(apps.decideVerification(appId, 'approve', reviewed + 1)).resolves.toBe('applied');
    await expect(apps.decideVerification(appId, 'revoke', reviewed + 1)).resolves.toBe('applied');
  });

  it('switches skin verification only for the owner and never edits the console', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const appId = await requireAppId(databaseClient, confidentialClientId);
    const enabled = async (): Promise<boolean | undefined> =>
      (await apps.list(ownerUuid, 'developer')).find((app): boolean => app.id === appId)
        ?.skinVerificationEnabled;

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

    // A database that has served the application already holds the seeded console client.
    const seeded = await databaseClient.app.findUnique({ where: { clientId: CONSOLE_CLIENT_ID } });
    const consoleApp =
      seeded ??
      (await databaseClient.app.create({
        data: { clientId: CONSOLE_CLIENT_ID, name: 'Developer Console', redirectUris: [] },
      }));
    try {
      await expect(
        apps.setSkinVerification(consoleApp.id, adminRoleUuid, 'admin', true),
      ).resolves.toBe(false);
      await expect(
        apps.updateRedirectUris(consoleApp.id, adminRoleUuid, 'admin', ['https://x.example/cb']),
      ).resolves.toBe(false);
      await expect(
        apps.setIcon(consoleApp.id, adminRoleUuid, 'admin', {
          hash: 'a'.repeat(64),
          png: Buffer.from('icon-bytes'),
        }),
      ).resolves.toBe(false);
      await expect(apps.remove(consoleApp.id, adminRoleUuid, 'admin')).resolves.toBe(false);
    } finally {
      if (seeded === null) {
        await databaseClient.app.delete({ where: { id: consoleApp.id } });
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
    await expect(apps.resetSecret(appId, otherDeveloperUuid, 'developer')).resolves.toBeUndefined();

    const rotated = await apps.resetSecret(appId, ownerUuid, 'developer');
    expect(rotated).toMatch(/^cls_[A-Za-z0-9_-]{43}$/u);
    expect(rotated).not.toBe('cls_initial-secret');

    const stored = await databaseClient.app.findUniqueOrThrow({
      select: { clientSecretHash: true },
      where: { id: appId },
    });
    expect(stored.clientSecretHash).not.toBeNull();
    const hash = stored.clientSecretHash ?? '';
    await expect(verifyClientSecret(hash, rotated ?? '', '203.0.113.7')).resolves.toBe(true);
    await expect(verifyClientSecret(hash, 'cls_initial-secret', '203.0.113.7')).resolves.toBe(
      false,
    );
  });

  it('cannot rotate a secret for a public client or a missing application', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const apps = new PrismaAppManager(databaseClient);
    const publicAppId = await requireAppId(databaseClient, publicClientId);

    await expect(apps.resetSecret(publicAppId, ownerUuid, 'developer')).resolves.toBeUndefined();
    await expect(apps.resetSecret(randomUUID(), ownerUuid, 'developer')).resolves.toBeUndefined();

    const stored = await databaseClient.app.findUniqueOrThrow({
      select: { clientSecretHash: true },
      where: { id: publicAppId },
    });
    expect(stored.clientSecretHash).toBeNull();
  });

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
