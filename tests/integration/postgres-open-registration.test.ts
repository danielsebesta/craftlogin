import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import {
  AppLimitError,
  DeveloperAccessEndedError,
  MAX_APPS_PER_DEVELOPER,
  PrismaAppRegistrar,
  type AppRegistrationInput,
  type RegisteredApp,
} from '../../src/api/app-registration.js';
import { PrismaClientDirectory } from '../../src/api/client-directory.js';
import { PrismaCurrentUserLookup } from '../../src/api/current-user.js';
import { APP_SEARCH_MAX_LENGTH, PrismaAppManager } from '../../src/developers/app-management.js';
import { FIRST_PARTY_CLIENT_IDS } from '../../src/developers/console-client.js';
import {
  LastAdministratorError,
  OwnerAccessError,
  PrismaDeveloperAccessRepository,
} from '../../src/developers/developer-repository.js';
import { ADMIN_PAGE_SIZE } from '../../src/developers/paging.js';
import { createDatabaseClient } from '../../src/infrastructure/database.js';
import { createLogger } from '../../src/logging/logger.js';
import { verifyClientSecret } from '../../src/oauth/client-secret.js';
import { PostgresClientAdapter } from '../../src/oauth/postgres-oidc-adapters.js';
import { requireDisposableDatabaseUrl } from './disposable-database.js';

const databaseUrl = requireDisposableDatabaseUrl();
const silentLogger = createLogger('silent');
// Enough rounds for both orders of a race to win at least sometimes.
const RACE_ROUNDS = 12;
// A test that times out keeps running and would change the rows the next one counts.
const RACE_TIMEOUT_MS = 60_000;

describe('PostgreSQL open developer registration', { timeout: RACE_TIMEOUT_MS }, (): void => {
  // Enough connections for racing transactions to really overlap.
  const database = createDatabaseClient(databaseUrl, 20);
  const access = new PrismaDeveloperAccessRepository(database);
  const apps = new PrismaAppManager(database);
  const registrar = new PrismaAppRegistrar(database);
  const clients = new PostgresClientAdapter(database);

  async function wipe(): Promise<void> {
    await database.app.deleteMany();
    await database.developer.deleteMany();
    await database.user.deleteMany();
  }

  // The administrator count and the page totals are global, so tests that need them start
  // empty. The suite runs file by file.
  beforeAll(async (): Promise<void> => {
    await database.$connect();
  });

  afterAll(async (): Promise<void> => {
    await wipe();
    await database.$disconnect();
  });

  async function player(username = 'Player'): Promise<string> {
    const uuid = randomUUID();
    await database.user.create({ data: { lastVerifiedAt: new Date(), username, uuid } });
    return uuid;
  }

  async function developer(): Promise<string> {
    const uuid = await player();
    await access.ensure(uuid);
    return uuid;
  }

  /** Blocked without any role that an unblock would bring back. */
  async function isBlockedDeveloper(uuid: string): Promise<boolean> {
    const stored = await database.developer.findUnique({ where: { uuid } });
    return stored?.role === 'DEVELOPER' && stored.blockedAt !== null;
  }

  async function register(ownerUuid: string, name = 'Race app'): Promise<RegisteredApp> {
    return await registrar.register(
      { clientType: 'public', name, redirectUris: ['https://race.example/callback'] },
      ownerUuid,
    );
  }

  async function seedApps(ownerUuid: string | null, count: number, name = 'Seed'): Promise<void> {
    await database.app.createMany({
      data: Array.from({ length: count }, (_value, index) => ({
        clientId: `open-${randomUUID()}`,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
        name: `${name} ${index.toString()}`,
        ownerUuid,
        redirectUris: ['https://seed.example/callback'],
      })),
    });
  }

  describe('self-service access', (): void => {
    it('adds a developer once for concurrent first sign-ins', async (): Promise<void> => {
      const uuid = await player();

      const results = await Promise.all(Array.from({ length: 10 }, () => access.ensure(uuid)));

      expect(results.filter((result): boolean => result?.created === true)).toHaveLength(1);
      for (const result of results) {
        expect(result?.access).toMatchObject({ role: 'developer', uuid, verified: false });
      }
      expect(await database.developer.count({ where: { uuid } })).toBe(1);
    });

    it('never changes an existing role or label', async (): Promise<void> => {
      const uuid = await player();
      await access.grant(uuid, 'admin');
      await access.setVerified(uuid, true);

      await expect(access.ensure(uuid)).resolves.toMatchObject({
        access: { role: 'admin', verified: true },
        created: false,
      });
    });

    it('adds nobody without a player record', async (): Promise<void> => {
      const uuid = randomUUID();

      await expect(access.ensure(uuid)).rejects.toThrow('deleted during console sign-in');

      expect(await database.developer.count({ where: { uuid } })).toBe(0);
    });

    it('waits for an account deletion that has not finished', async (): Promise<void> => {
      const uuid = await player();
      let signIn: Promise<unknown> = Promise.resolve();

      await database.$transaction(async (transaction): Promise<void> => {
        await transaction.user.delete({ where: { uuid } });
        signIn = access.ensure(uuid).catch((error: unknown): unknown => error);
        // Without the row lock the sign-in would finish here and see the old player record.
        await Promise.race([signIn, setTimeout(400)]);
      });

      expect(await signIn).toBeInstanceOf(Error);
      expect(await database.developer.count({ where: { uuid } })).toBe(0);
    });

    it('leaves no developer behind when an account deletion overlaps a sign-in', async (): Promise<void> => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const uuid = await player();

        await Promise.allSettled([
          access.ensure(uuid),
          access.deleteAccount(uuid),
          access.ensure(uuid),
        ]);

        expect(await database.developer.count({ where: { uuid } })).toBe(0);
        expect(await database.user.count({ where: { uuid } })).toBe(0);
      }
    });

    it('lets many players delete their accounts at the same moment', async (): Promise<void> => {
      await wipe();
      // With statistics about a few rows PostgreSQL reads whole tables, so deletions of
      // unrelated players conflict. This is what a small installation looks like.
      await Promise.all(Array.from({ length: 5 }, developer));
      await database.$executeRaw`ANALYZE "User", "Developer", "App", "OidcGrant"`;
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const uuids = await Promise.all(Array.from({ length: 20 }, developer));

        const deletions = await Promise.allSettled(uuids.map((uuid) => access.deleteAccount(uuid)));

        expect(deletions.filter((deletion) => deletion.status === 'rejected')).toEqual([]);
        expect(await database.user.count({ where: { uuid: { in: uuids } } })).toBe(0);
      }
    });

    it('leaves no developer behind when a sign-in commits while the deletion waits for it', async (): Promise<void> => {
      const uuid = await player();
      let deletion: Promise<unknown> = Promise.resolve();

      await database.$transaction(async (transaction): Promise<void> => {
        await transaction.$queryRaw`
          SELECT "uuid" FROM "User" WHERE "uuid" = ${uuid}::uuid FOR KEY SHARE
        `;
        await transaction.developer.create({ data: { uuid } });
        deletion = access.deleteAccount(uuid);
        // Long enough for the deletion to take its snapshot, which cannot show this developer.
        await setTimeout(400);
      });

      await expect(deletion).resolves.toEqual({ deletedApps: [] });
      expect(await database.developer.count({ where: { uuid } })).toBe(0);
    });
  });

  describe('blocking', (): void => {
    it('ends access, the role and the label until an administrator unblocks', async (): Promise<void> => {
      await access.grant(await player(), 'admin');
      const uuid = await player();
      await access.grant(uuid, 'admin');
      await access.setVerified(uuid, true);

      await expect(access.block(uuid)).resolves.toBe(true);
      await expect(access.block(uuid)).resolves.toBe(false);

      await expect(access.find(uuid)).resolves.toBeUndefined();
      await expect(access.ensure(uuid)).resolves.toBeUndefined();
      await expect(access.setVerified(uuid, true)).resolves.toBe(false);

      await expect(access.unblock(uuid)).resolves.toBe(true);
      await expect(access.unblock(uuid)).resolves.toBe(false);
      await expect(access.find(uuid)).resolves.toMatchObject({
        role: 'developer',
        verified: false,
      });
    });

    it('works before the player has ever opened the console', async (): Promise<void> => {
      const uuid = await player();

      await expect(access.block(uuid)).resolves.toBe(true);

      await expect(access.ensure(uuid)).resolves.toBeUndefined();
      await expect(access.unblock(randomUUID())).resolves.toBe(false);
    });

    it('lets a grant lift the block', async (): Promise<void> => {
      const uuid = await developer();
      await access.block(uuid);

      await access.grant(uuid, 'admin');

      await expect(access.find(uuid)).resolves.toMatchObject({ role: 'admin' });
    });

    it('survives account deletion and a new sign-in', async (): Promise<void> => {
      const uuid = await developer();
      const app = await register(uuid);
      await access.block(uuid);

      await expect(access.deleteAccount(uuid)).resolves.toEqual({
        deletedApps: [],
        retained: 'blocked',
      });
      await expect(clients.find(app.clientId)).resolves.toBeUndefined();

      await database.user.create({
        data: { lastVerifiedAt: new Date(), username: 'Returning', uuid },
      });
      await expect(access.ensure(uuid)).resolves.toBeUndefined();
      await expect(clients.find(app.clientId)).resolves.toBeUndefined();
    });

    it('wins every race against a self-registration', async (): Promise<void> => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const uuid = await player();

        const [, blocked] = await Promise.all([
          access.ensure(uuid),
          access.block(uuid),
          access.ensure(uuid),
        ]);

        expect(blocked).toBe(true);
        await expect(access.find(uuid)).resolves.toBeUndefined();
        await expect(access.ensure(uuid)).resolves.toBeUndefined();
      }
    });

    it('wins every race against an account deletion', async (): Promise<void> => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const uuid = await developer();

        const [blocked] = await Promise.all([access.block(uuid), access.deleteAccount(uuid)]);

        expect(blocked).toBe(true);
        await expect(access.ensure(uuid)).resolves.toBeUndefined();
      }
    });

    it('is applied once by concurrent administrators', async (): Promise<void> => {
      const uuid = await developer();

      const results = await Promise.all([access.block(uuid), access.block(uuid)]);

      expect(results.toSorted()).toEqual([false, true]);
    });

    it('refuses the configured owner', async (): Promise<void> => {
      const uuid = await player();
      const guarded = new PrismaDeveloperAccessRepository(database, uuid.toUpperCase());
      await guarded.grant(uuid, 'admin');

      await expect(guarded.block(uuid)).rejects.toBeInstanceOf(OwnerAccessError);

      await expect(guarded.find(uuid)).resolves.toMatchObject({ role: 'admin' });
    });

    it('always leaves one administrator who can sign in', async (): Promise<void> => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        await database.developer.deleteMany();
        const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
        for (const uuid of [first, second, third]) {
          await access.grant(uuid, 'admin');
        }

        const [blocked, deleted, demoted] = await Promise.allSettled([
          access.block(first),
          access.deleteAccount(second),
          access.setRole(third, 'developer'),
        ]);

        const refused = [blocked, demoted].flatMap((outcome): unknown[] =>
          outcome.status === 'rejected' ? [outcome.reason] : [],
        );
        // An account can always be deleted, so there the record of the administrator stays.
        const retained = deleted.status === 'fulfilled' ? deleted.value.retained : undefined;
        expect(refused).toEqual(
          retained === 'administrator' ? [] : [expect.any(LastAdministratorError)],
        );
        expect(await database.developer.count({ where: { blockedAt: null, role: 'ADMIN' } })).toBe(
          1,
        );
      }
    });

    it('does not count a blocked administrator', async (): Promise<void> => {
      await database.developer.deleteMany();
      const active = randomUUID();
      await access.grant(active, 'admin');
      // The repository never stores this state; a manual database edit could.
      await database.developer.create({
        data: { blockedAt: new Date(), role: 'ADMIN', uuid: randomUUID() },
      });

      await expect(access.block(active)).rejects.toBeInstanceOf(LastAdministratorError);
      await expect(access.grant(active, 'developer')).rejects.toBeInstanceOf(
        LastAdministratorError,
      );
      await expect(access.setRole(active, 'developer')).rejects.toBeInstanceOf(
        LastAdministratorError,
      );
      await expect(access.deleteAccount(active)).resolves.toMatchObject({
        retained: 'administrator',
      });
    });

    it('is not lifted by a role change', async (): Promise<void> => {
      const uuid = await developer();
      await access.block(uuid);

      for (const role of ['developer', 'admin'] as const) {
        await expect(access.setRole(uuid, role)).resolves.toBeUndefined();
      }

      expect(await isBlockedDeveloper(uuid)).toBe(true);
    });

    it('wins against a role change that started before the block committed', async (): Promise<void> => {
      const uuid = await developer();
      let change: Promise<unknown> = Promise.resolve();

      await database.$transaction(async (transaction): Promise<void> => {
        await transaction.developer.update({ data: { blockedAt: new Date() }, where: { uuid } });
        change = access.setRole(uuid, 'admin');
        // Long enough for the role change to read the developer as not blocked.
        await setTimeout(400);
      });

      await expect(change).resolves.toBeUndefined();
      await expect(access.find(uuid)).resolves.toBeUndefined();
    });

    it('wins every race against role changes', async (): Promise<void> => {
      await access.grant(await player(), 'admin');
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        // Every other round without a developer record, which both sides then add.
        const uuid = round % 2 === 0 ? await developer() : await player();

        const [, blocked] = await Promise.all([
          access.setRole(uuid, 'admin'),
          access.block(uuid),
          access.setRole(uuid, 'developer'),
        ]);

        expect(blocked).toBe(true);
        expect(await isBlockedDeveloper(uuid)).toBe(true);
      }
    });
  });

  describe('account deletion', (): void => {
    /** Deleting applications is the last step, so its failure has to undo every other one. */
    async function withAppDeletionFailing(run: () => Promise<void>): Promise<void> {
      await database.$executeRaw`
        CREATE FUNCTION "refuse_app_deletion"() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$
      `;
      try {
        await database.$executeRaw`
          CREATE TRIGGER "refuse_app_deletion" BEFORE DELETE ON "App"
          FOR EACH ROW EXECUTE FUNCTION "refuse_app_deletion"()
        `;
        await run();
      } finally {
        await database.$executeRaw`DROP FUNCTION "refuse_app_deletion"() CASCADE`;
      }
    }

    async function verify(app: RegisteredApp): Promise<void> {
      await database.app.update({ data: { verifiedAt: new Date() }, where: { id: app.id } });
    }

    it('takes the applications nobody reviewed and leaves the verified ones without an owner', async (): Promise<void> => {
      const uuid = await developer();
      const neighbour = await developer();
      const [first, second, verified, foreign] = [
        await register(uuid, 'First'),
        await register(uuid, 'Second'),
        await register(uuid, 'Reviewed'),
        await register(neighbour, 'Foreign'),
      ];
      await verify(verified);
      await database.oidcGrant.create({
        data: {
          adapterPayload: {},
          clientId: first.clientId,
          expiresAt: new Date(Date.now() + 60_000),
          grantIdHash: randomUUID(),
          userUuid: neighbour,
        },
      });

      await expect(access.previewAccountDeletion(uuid)).resolves.toEqual({
        deletedApps: 2,
        keptApps: 1,
      });
      const deletion = await access.deleteAccount(uuid);

      expect(deletion.retained).toBeUndefined();
      expect(deletion.deletedApps.map((app): string => app.clientId).sort()).toEqual(
        [first.clientId, second.clientId].sort(),
      );
      expect(await database.user.count({ where: { uuid } })).toBe(0);
      expect(await database.developer.count({ where: { uuid } })).toBe(0);
      await expect(clients.find(first.clientId)).resolves.toBeUndefined();
      await expect(clients.find(verified.clientId)).resolves.toBeDefined();
      expect(
        await database.app.count({
          where: { id: verified.id, ownerUuid: null, verifiedAt: { not: null } },
        }),
      ).toBe(1);
      await expect(database.app.findUnique({ where: { id: foreign.id } })).resolves.toMatchObject({
        ownerUuid: neighbour,
      });
      // Players of a deleted application lose that connection, not their account.
      expect(await database.oidcGrant.count({ where: { userUuid: neighbour } })).toBe(0);
      expect(await database.user.count({ where: { uuid: neighbour } })).toBe(1);
      // Asking again for an account that is gone changes nothing.
      await expect(access.deleteAccount(uuid)).resolves.toEqual({ deletedApps: [] });
    });

    it('deletes the account of a player who never opened the console', async (): Promise<void> => {
      const uuid = await player();

      await expect(access.previewAccountDeletion(uuid)).resolves.toEqual({
        deletedApps: 0,
        keptApps: 0,
      });
      await expect(access.deleteAccount(uuid)).resolves.toEqual({ deletedApps: [] });

      expect(await database.user.count({ where: { uuid } })).toBe(0);
      expect(await database.developer.count({ where: { uuid } })).toBe(0);
    });

    it('changes nothing when it fails half way and works when repeated', async (): Promise<void> => {
      const uuid = await developer();
      const [app, verified] = [await register(uuid, 'Plain'), await register(uuid, 'Reviewed')];
      await verify(verified);

      await withAppDeletionFailing(async (): Promise<void> => {
        await expect(access.deleteAccount(uuid)).rejects.toThrow();
      });

      expect(await database.user.count({ where: { uuid } })).toBe(1);
      await expect(access.find(uuid)).resolves.toMatchObject({ role: 'developer' });
      expect(await database.app.count({ where: { ownerUuid: uuid } })).toBe(2);

      await expect(access.deleteAccount(uuid)).resolves.toEqual({
        deletedApps: [{ clientId: app.clientId, id: app.id }],
      });
    });

    it.each([
      ['a blocked developer', 'blocked'],
      ['the configured owner', 'administrator'],
      ['the final administrator', 'administrator'],
    ] as const)(
      'leaves the record and the applications of %s alone',
      async (who, retained): Promise<void> => {
        await database.developer.deleteMany();
        const uuid = await developer();
        const app = await register(uuid);
        const guarded = new PrismaDeveloperAccessRepository(
          database,
          who === 'the configured owner' ? uuid.toUpperCase() : undefined,
        );
        if (who === 'a blocked developer') {
          await guarded.block(uuid);
        } else {
          await guarded.grant(uuid, 'admin');
        }
        if (who === 'the configured owner') {
          await guarded.grant(randomUUID(), 'admin');
        }

        await expect(guarded.previewAccountDeletion(uuid)).resolves.toEqual({
          deletedApps: 0,
          keptApps: 0,
          retained,
        });
        await expect(guarded.deleteAccount(uuid)).resolves.toEqual({ deletedApps: [], retained });

        expect(await database.user.count({ where: { uuid } })).toBe(0);
        expect(await database.developer.count({ where: { uuid } })).toBe(1);
        await expect(database.app.findUnique({ where: { id: app.id } })).resolves.toMatchObject({
          ownerUuid: uuid,
        });
      },
    );

    it('never takes a first-party client with it', async (): Promise<void> => {
      const uuid = await developer();
      const [clientId = ''] = FIRST_PARTY_CLIENT_IDS;
      // A server that ran against this database may have added the client.
      await database.app.deleteMany({ where: { clientId } });
      await database.app.create({
        data: { clientId, name: 'Shared', ownerUuid: uuid, redirectUris: ['https://a.example/'] },
      });

      await expect(access.deleteAccount(uuid)).resolves.toEqual({ deletedApps: [] });

      await expect(database.app.findUnique({ where: { clientId } })).resolves.toMatchObject({
        ownerUuid: null,
      });
      await database.app.delete({ where: { clientId } });
    });
  });

  describe('application limit', (): void => {
    it('holds for concurrent registrations', async (): Promise<void> => {
      const uuid = await developer();
      await seedApps(uuid, MAX_APPS_PER_DEVELOPER - 1);

      const outcomes = await Promise.allSettled(Array.from({ length: 8 }, () => register(uuid)));

      expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') {
          expect(outcome.reason).toBeInstanceOf(AppLimitError);
        }
      }
      expect(await database.app.count({ where: { ownerUuid: uuid } })).toBe(MAX_APPS_PER_DEVELOPER);
    });

    it('does not spend secret hashing on a request that must fail', async (): Promise<void> => {
      const uuid = await developer();
      await seedApps(uuid, MAX_APPS_PER_DEVELOPER);

      // More requests than the hashing queue holds: hashing first would report overload.
      const outcomes = await Promise.allSettled(
        Array.from({ length: 48 }, () =>
          registrar.register(
            {
              clientType: 'confidential',
              name: 'Past the limit',
              redirectUris: ['https://race.example/callback'],
            },
            uuid,
          ),
        ),
      );

      for (const outcome of outcomes) {
        expect(outcome.status === 'rejected' && outcome.reason).toBeInstanceOf(AppLimitError);
      }
    });

    it('exempts administrators, and applies again after a demotion', async (): Promise<void> => {
      await access.grant(await player(), 'admin');
      const uuid = await player();
      await access.grant(uuid, 'admin');
      await seedApps(uuid, MAX_APPS_PER_DEVELOPER);

      await expect(register(uuid, 'CraftLogin Status')).resolves.toBeDefined();
      await access.grant(uuid, 'developer');
      await expect(register(uuid)).rejects.toBeInstanceOf(AppLimitError);
    });

    it('never lets a registration outrun a block', async (): Promise<void> => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const uuid = await developer();

        const [blocked, ...registrations] = await Promise.allSettled([
          access.block(uuid),
          register(uuid),
          register(uuid),
          register(uuid),
        ]);

        expect(blocked.status).toBe('fulfilled');
        for (const registration of registrations) {
          if (registration.status === 'rejected') {
            expect(registration.reason).toBeInstanceOf(DeveloperAccessEndedError);
          } else {
            await expect(clients.find(registration.value.clientId)).resolves.toBeUndefined();
          }
        }
        await expect(register(uuid)).rejects.toBeInstanceOf(DeveloperAccessEndedError);
      }
    });

    it('leaves no application behind when an account deletion overlaps registrations', async (): Promise<void> => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const uuid = await developer();

        const [deleted, ...registrations] = await Promise.allSettled([
          access.deleteAccount(uuid),
          register(uuid),
          register(uuid),
        ]);

        expect(deleted.status).toBe('fulfilled');
        for (const registration of registrations) {
          if (registration.status === 'rejected') {
            expect(registration.reason).toBeInstanceOf(DeveloperAccessEndedError);
          } else {
            const { id } = registration.value;
            expect(await database.app.count({ where: { id } })).toBe(0);
          }
        }
      }
    });
  });

  describe('a creation form that is sent twice', (): void => {
    const submit = async (
      owner: string,
      changes: Partial<AppRegistrationInput> = {},
      repeatsSince = new Date(Date.now() - 10_000),
    ): Promise<RegisteredApp> =>
      await registrar.register(
        {
          clientType: 'confidential',
          name: 'Twice',
          redirectUris: ['https://twice.example/a', 'https://twice.example/b'],
          ...changes,
        },
        owner,
        repeatsSince,
      );

    it('stores one application, whose last secret works', async (): Promise<void> => {
      const uuid = await developer();
      // The first click takes the last place, and the second one still succeeds.
      await seedApps(uuid, MAX_APPS_PER_DEVELOPER - 1);

      const first = await submit(uuid);
      const second = await submit(uuid);

      expect(first.repeated).toBeUndefined();
      expect(second).toEqual({ ...first, clientSecret: second.clientSecret, repeated: true });
      expect(second.clientSecret).not.toBe(first.clientSecret);
      const stored = await database.app.findMany({ where: { name: 'Twice', ownerUuid: uuid } });
      expect(stored).toHaveLength(1);
      const hash = stored[0]?.clientSecretHash ?? '';
      await expect(verifyClientSecret(hash, second.clientSecret ?? '', 'test')).resolves.toBe(true);
      await expect(submit(uuid, { name: 'Another' })).rejects.toBeInstanceOf(AppLimitError);
    });

    it('stores one application when the requests overlap', async (): Promise<void> => {
      for (let round = 0; round < RACE_ROUNDS; round += 1) {
        const uuid = await developer();
        const answers = await Promise.all(
          Array.from({ length: 4 }, () => submit(uuid, { clientType: 'public' })),
        );
        expect(new Set(answers.map(({ id }) => id)).size).toBe(1);
        expect(answers.filter(({ repeated }) => repeated !== true)).toHaveLength(1);
        expect(await database.app.count({ where: { ownerUuid: uuid } })).toBe(1);
      }
    });

    it('stores another one for a different or a later form', async (): Promise<void> => {
      const uuid = await developer();
      const first = await submit(uuid);
      const answers = [
        await submit(uuid, { name: 'twice' }),
        await submit(uuid, { clientType: 'public' }),
        await submit(uuid, { redirectUris: ['https://twice.example/a'] }),
        await submit(uuid, {
          redirectUris: ['https://twice.example/b', 'https://twice.example/a'],
        }),
        await submit(await developer()),
        await submit(uuid, {}, new Date(Date.now() + 60_000)),
        // The API does not ask for repeats, so a program can register equal applications.
        await registrar.register(
          { clientType: 'confidential', name: 'Twice', redirectUris: [...first.redirectUris] },
          uuid,
        ),
      ];
      expect(answers.every(({ repeated }) => repeated === undefined)).toBe(true);
      expect(new Set([first, ...answers].map(({ id }) => id)).size).toBe(answers.length + 1);
    });

    it('is refused after a block', async (): Promise<void> => {
      const uuid = await developer();
      await submit(uuid);
      await access.block(uuid);
      await expect(submit(uuid)).rejects.toBeInstanceOf(DeveloperAccessEndedError);
    });

    it('is refused for invalid input before it reaches the database', async (): Promise<void> => {
      const uuid = await developer();
      await expect(submit(uuid, { name: 'nul\0byte' })).rejects.toBeInstanceOf(ZodError);
    });
  });

  describe('applications of a blocked developer', (): void => {
    it('stop resolving and leave the CORS allowlist until the block ends', async (): Promise<void> => {
      const blockedUuid = await developer();
      const otherUuid = await developer();
      const [stopped, running] = await Promise.all([
        registrar.register(
          {
            clientType: 'confidential',
            name: 'Stopped',
            redirectUris: ['https://stopped.example/callback'],
          },
          blockedUuid,
        ),
        registrar.register(
          {
            clientType: 'public',
            name: 'Running',
            redirectUris: ['https://running.example/callback'],
          },
          otherUuid,
        ),
      ]);
      // A new directory for each check, because one directory caches its scan.
      const allowed = async (origin: string): Promise<boolean> =>
        await new PrismaClientDirectory(database, silentLogger).isAllowedOrigin(origin);
      const before = await clients.find(stopped.clientId);
      expect(before).toBeDefined();
      await expect(allowed('https://stopped.example')).resolves.toBe(true);

      await access.block(blockedUuid);

      await expect(clients.find(stopped.clientId)).resolves.toBeUndefined();
      await expect(allowed('https://stopped.example')).resolves.toBe(false);
      await expect(clients.find(running.clientId)).resolves.toBeDefined();
      await expect(allowed('https://running.example')).resolves.toBe(true);

      await access.unblock(blockedUuid);

      await expect(clients.find(stopped.clientId)).resolves.toEqual(before);
      await expect(allowed('https://stopped.example')).resolves.toBe(true);
    });

    it.each(FIRST_PARTY_CLIENT_IDS)('do not include %s', async (clientId): Promise<void> => {
      await database.app.deleteMany({ where: { clientId } });
      const uuid = await developer();
      await database.app.create({
        data: {
          clientId,
          name: 'First-party client',
          ownerUuid: uuid,
          redirectUris: ['https://first-party.example/callback'],
          verifiedAt: new Date(),
        },
      });

      await access.block(uuid);

      await expect(clients.find(clientId)).resolves.toMatchObject({ client_id: clientId });
      await expect(
        new PrismaClientDirectory(database, silentLogger).isAllowedOrigin(
          'https://first-party.example',
        ),
      ).resolves.toBe(true);
      await database.app.delete({ where: { clientId } });
    });

    it('cannot push established origins past the scan ceiling', async (): Promise<void> => {
      await wipe();
      const app = async (host: string, createdAt: Date, verifiedAt?: Date): Promise<void> => {
        await database.app.create({
          data: {
            clientId: `open-${randomUUID()}`,
            createdAt,
            name: host,
            redirectUris: [`https://${host}/callback`],
            ...(verifiedAt === undefined ? {} : { verifiedAt }),
          },
        });
      };
      await app('flood-1.example', new Date('2026-12-03T00:00:00Z'));
      await app('flood-2.example', new Date('2026-12-04T00:00:00Z'));
      await app('older.example', new Date('2026-12-01T00:00:00Z'));
      await app('reviewed.example', new Date('2026-12-05T00:00:00Z'), new Date());

      const directory = new PrismaClientDirectory(database, silentLogger, 2);

      await expect(directory.isAllowedOrigin('https://reviewed.example')).resolves.toBe(true);
      await expect(directory.isAllowedOrigin('https://older.example')).resolves.toBe(true);
      await expect(directory.isAllowedOrigin('https://flood-1.example')).resolves.toBe(false);
      await expect(directory.isAllowedOrigin('https://flood-2.example')).resolves.toBe(false);
    });
  });

  describe('the CORS allowlist', (): void => {
    it('reads every spelling of an origin the way the URL parser does', async (): Promise<void> => {
      await wipe();
      const redirectUris = [
        'https://plain.example/callback?next=https://query.example/#',
        'HTTPS://Upper.Example:443/callback',
        'https://port.example:8443?x=1',
        'https://zero.example:0443/',
        'https://ex\u00e4mple.example/callback',
        'https://b\u00fccher.example:444\\callback',
        'https://%65ncoded.example/',
        'https://dot\u3002example/',
        'https:slashless.example/callback',
        'https:/one.example/callback',
        'https:////four.example/callback',
        'https:\\\\backslash.example\\callback',
        'https://@empty-user.example/@path.example/',
        'https://trailing.example./callback',
        'http://LOCALHOST:3000/callback',
        'http://127.1:80/callback',
        'http://[0:0::1]:8080/callback',
        '\u0001https://control.example/',
      ];
      await database.app.create({
        data: { clientId: `open-${randomUUID()}`, name: 'Spellings', redirectUris },
      });

      const directory = new PrismaClientDirectory(database, silentLogger);

      for (const uri of redirectUris) {
        const { origin } = new URL(uri);
        await expect(directory.isAllowedOrigin(origin), uri).resolves.toBe(true);
      }
      for (const origin of ['https://query.example', 'https://path.example', 'https://example']) {
        await expect(directory.isAllowedOrigin(origin), origin).resolves.toBe(false);
      }
    });

    it('answers without an error when the scan fails', async (): Promise<void> => {
      const lines: string[] = [];
      const logger = createLogger('info', {
        write: (line): void => {
          lines.push(line);
        },
      });
      // Nothing listens on this port.
      const unreachable = createDatabaseClient('postgresql://nobody@127.0.0.1:1/unreachable');
      const directory = new PrismaClientDirectory(unreachable, logger);

      await expect(directory.isAllowedOrigin('https://plain.example')).resolves.toBe(false);
      await expect(directory.isAllowedOrigin('https://plain.example')).resolves.toBe(false);

      // One line for the window: the second request did not try again.
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('Origin allowlist scan failed');
      await unreachable.$disconnect();
    });
  });

  describe('administrator lists', (): void => {
    it('page and filter developers with their application count and stored name', async (): Promise<void> => {
      await wipe();
      const administrator = await player('BossPlayer');
      await access.grant(administrator, 'admin');
      const blocked = await player('BlockedPlayer');
      await access.ensure(blocked);
      await seedApps(blocked, 3);
      await access.block(blocked);
      await database.developer.createMany({
        data: Array.from({ length: ADMIN_PAGE_SIZE }, () => ({ uuid: randomUUID() })),
      });

      const first = await access.list();
      expect(first).toMatchObject({ page: 1, pageCount: 2, total: ADMIN_PAGE_SIZE + 2 });
      expect(first.items).toHaveLength(ADMIN_PAGE_SIZE);
      expect(first.items[0]).toMatchObject({
        appCount: 0,
        role: 'admin',
        username: 'BossPlayer',
        uuid: administrator,
      });
      const last = await access.list({ page: 99 });
      expect(last.page).toBe(2);
      expect(last.items).toHaveLength(2);
      expect(new Set([...first.items, ...last.items].map((entry) => entry.uuid)).size).toBe(
        ADMIN_PAGE_SIZE + 2,
      );

      const onlyBlocked = await access.list({ blocked: true });
      expect(onlyBlocked.total).toBe(1);
      expect(onlyBlocked.items[0]).toMatchObject({
        appCount: 3,
        role: 'developer',
        username: 'BlockedPlayer',
        uuid: blocked,
        verified: false,
      });
      expect(onlyBlocked.items[0]?.blockedAt).toBeTypeOf('string');
      expect((await access.list({ blocked: false })).total).toBe(ADMIN_PAGE_SIZE + 1);
      expect((await access.list({ uuid: administrator })).items).toHaveLength(1);
      expect((await access.list({ blocked: true, uuid: administrator })).total).toBe(0);
      expect((await access.list({ uuid: randomUUID() })).items).toEqual([]);
      await expect(access.list({ uuid: "' OR 1=1 --" })).rejects.toThrow();
    });

    it('page and search applications', async (): Promise<void> => {
      await wipe();
      const owner = await developer();
      await seedApps(null, ADMIN_PAGE_SIZE);
      await seedApps(owner, 1, '100% Wool_Shop');
      await database.app.updateMany({
        data: { iconHash: 'a'.repeat(64), iconPng: Uint8Array.from([1, 2, 3]) },
        where: { ownerUuid: owner },
      });

      const first = await apps.listAll();
      expect(first).toMatchObject({ page: 1, pageCount: 2, total: ADMIN_PAGE_SIZE + 1 });
      expect(first.items).toHaveLength(ADMIN_PAGE_SIZE);
      expect((await apps.listAll({ page: 2 })).items).toHaveLength(1);

      const [shop] = await apps.list(owner);
      if (shop === undefined) {
        throw new Error('Expected the seeded application');
      }
      expect(shop.iconHash).toBe('a'.repeat(64));
      expect(shop).not.toHaveProperty('iconPng');
      for (const text of [
        'wool',
        ' WOOL_shop ',
        '100%',
        shop.clientId,
        owner,
        owner.toUpperCase(),
        owner.replaceAll('-', ''),
      ]) {
        const found = await apps.listAll({ text });
        expect(
          found.items.map((app) => app.id),
          text,
        ).toEqual([shop.id]);
      }
      // Wildcards and escapes match themselves, not every name.
      for (const text of ['%%', '1_0', '\\', '%wool', shop.clientId.slice(0, -1), "' OR 1=1 --"]) {
        expect((await apps.listAll({ text })).total, text).toBe(0);
      }
      // Persian and Sinhala names contain invisible joiners, also in a pasted search.
      const persian = 'بازی\u200cها';
      await seedApps(owner, 1, persian);
      expect((await apps.listAll({ text: persian })).total).toBe(1);
      await database.app.deleteMany({ where: { name: { startsWith: persian } } });
      expect((await apps.listAll({ text: '   ' })).total).toBe(ADMIN_PAGE_SIZE + 1);
      expect((await apps.listAll({ text: 'x'.repeat(APP_SEARCH_MAX_LENGTH) })).total).toBe(0);
      for (const text of ['x'.repeat(APP_SEARCH_MAX_LENGTH + 1), 'nul\0byte']) {
        await expect(apps.listAll({ text })).rejects.toThrow();
      }
    });

    it('show the longest waiting reviews first and pause those of blocked developers', async (): Promise<void> => {
      await wipe();
      const waiting = await developer();
      const blocked = await developer();
      await seedApps(waiting, ADMIN_PAGE_SIZE + 2, 'Waiting');
      await seedApps(blocked, 3, 'Paused');
      await seedApps(waiting, 1, 'Not requested');
      const requested = await database.app.findMany({
        orderBy: { createdAt: 'desc' },
        where: { name: { not: { startsWith: 'Not requested' } } },
      });
      for (const [index, app] of requested.entries()) {
        await database.app.update({
          data: { verificationRequestedAt: new Date(Date.UTC(2026, 5, 1, 0, index)) },
          where: { id: app.id },
        });
      }
      await access.block(blocked);

      const review = await apps.listPendingReview();

      expect(review.total).toBe(ADMIN_PAGE_SIZE + 2);
      await expect(apps.countPendingReview()).resolves.toBe(review.total);
      expect(review.apps).toHaveLength(ADMIN_PAGE_SIZE);
      expect(review.apps.every((app): boolean => app.ownerUuid === waiting)).toBe(true);
      const times = review.apps.map((app): string => app.verificationRequestedAt ?? '');
      expect(times).toEqual(times.toSorted());

      await access.unblock(blocked);
      await expect(apps.countPendingReview()).resolves.toBe(ADMIN_PAGE_SIZE + 5);
    });

    it('read stored names in one batch without unknown players', async (): Promise<void> => {
      const known = await player('KnownPlayer');
      const names = await new PrismaCurrentUserLookup(database).findStoredUsernames([
        known,
        known,
        randomUUID(),
      ]);

      expect([...names]).toEqual([[known, 'KnownPlayer']]);
    });
  });
});
