import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaAppManager } from '../../src/developers/app-management.js';
import {
  OwnerAccessError,
  PrismaDeveloperAccessRepository,
} from '../../src/developers/developer-repository.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { createDatabaseClient } from '../../src/infrastructure/database.js';
import { requireDisposableDatabaseUrl } from './disposable-database.js';

const databaseUrl = requireDisposableDatabaseUrl();

describe('PostgreSQL developer access', (): void => {
  const firstAdminUuid = randomUUID();
  const secondAdminUuid = randomUUID();
  const developerUuid = randomUUID();
  const ownedClientId = `developer-test-${randomUUID()}`;
  const unownedClientId = `developer-test-${randomUUID()}`;
  const clientIds = [ownedClientId, unownedClientId];
  let database: PrismaClient | null = null;

  beforeAll(async (): Promise<void> => {
    database = createDatabaseClient(databaseUrl);
    await database.$connect();
  });

  afterAll(async (): Promise<void> => {
    if (database === null) {
      return;
    }
    await database.app.deleteMany({ where: { clientId: { in: clientIds } } });
    await database.developer.deleteMany({
      where: { uuid: { in: [firstAdminUuid, secondAdminUuid, developerUuid] } },
    });
    await database.$disconnect();
  });

  it('preserves at least one administrator when all delete their accounts at once', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    // The last-administrator check only exists when the two granted rows are
    // the only admins.
    // Wiping every row is why the Postgres suite runs with --no-file-parallelism.
    await databaseClient.developer.deleteMany();
    const access = new PrismaDeveloperAccessRepository(databaseClient);
    await access.grant(firstAdminUuid, 'admin');
    await access.grant(secondAdminUuid, 'admin');

    const deletions = await Promise.all([
      access.deleteAccount(firstAdminUuid),
      access.deleteAccount(secondAdminUuid),
    ]);
    expect(deletions.map((deletion) => deletion.retained).toSorted()).toEqual([
      'administrator',
      undefined,
    ]);
    const remaining = await access.list();
    expect(remaining.items.filter((developer): boolean => developer.role === 'admin')).toHaveLength(
      1,
    );
  });

  it('refuses to remove or demote the configured owner', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const protectedAccess = new PrismaDeveloperAccessRepository(databaseClient, secondAdminUuid);
    await protectedAccess.grant(secondAdminUuid, 'admin');

    await expect(protectedAccess.deleteAccount(secondAdminUuid)).resolves.toMatchObject({
      retained: 'administrator',
    });
    await expect(protectedAccess.grant(secondAdminUuid, 'developer')).rejects.toBeInstanceOf(
      OwnerAccessError,
    );
    await expect(protectedAccess.setRole(secondAdminUuid, 'developer')).rejects.toBeInstanceOf(
      OwnerAccessError,
    );
    await expect(protectedAccess.find(secondAdminUuid)).resolves.toMatchObject({ role: 'admin' });
  });

  it('isolates developer-owned apps while allowing administrators to find all clients', async (): Promise<void> => {
    const databaseClient = requireDatabase(database);
    const access = new PrismaDeveloperAccessRepository(databaseClient);
    await access.grant(developerUuid, 'developer');
    await databaseClient.app.createMany({
      data: [
        {
          clientId: ownedClientId,
          clientSecretHash: null,
          name: 'Owned app',
          ownerUuid: developerUuid,
          redirectUris: ['https://owned.example/callback'],
        },
        {
          clientId: unownedClientId,
          clientSecretHash: null,
          name: 'Unowned app',
          redirectUris: ['https://unowned.example/callback'],
        },
      ],
    });
    const apps = new PrismaAppManager(databaseClient);

    await expect(apps.list(developerUuid)).resolves.toMatchObject([{ clientId: ownedClientId }]);
    // An administrator's own list holds only their own applications.
    await expect(apps.list(firstAdminUuid)).resolves.toEqual([]);
    const visibleToAdministrator = (await apps.listAll()).items.filter((app): boolean =>
      clientIds.includes(app.clientId),
    );
    expect(visibleToAdministrator).toHaveLength(2);

    const unownedId =
      visibleToAdministrator.find((app): boolean => app.clientId === unownedClientId)?.id ?? '';
    await expect(apps.find(unownedId, firstAdminUuid, 'admin')).resolves.toMatchObject({
      clientId: unownedClientId,
    });
    await expect(apps.find(unownedId, developerUuid, 'developer')).resolves.toBeUndefined();
    await expect(apps.remove(unownedId, developerUuid, 'developer')).resolves.toBe(false);
  });
});

function requireDatabase(database: PrismaClient | null): PrismaClient {
  if (database === null) {
    throw new Error('PostgreSQL integration test client is not initialized');
  }
  return database;
}
