import { setTimeout as delay } from 'node:timers/promises';

import { z } from 'zod';

import {
  DeveloperRole as PrismaDeveloperRole,
  Prisma,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { authenticatedMinecraftPlayerSchema } from '../verification/types.js';
import { FIRST_PARTY_CLIENT_IDS } from './console-client.js';
import { pageWindow, type Page } from './paging.js';

// Any player can delete an account, so changes to unrelated rows conflict more often than
// administrator decisions alone would. Transactions that conflicted would only meet again if they
// all started again at once, so each one waits a random time. The upper end doubles with every
// attempt.
const FIRST_RETRY_PAUSE_MS = 25;
const MAX_RETRY_PAUSE_MS = 1_000;
// The time ends the retries and not a number of attempts, because many players may delete at once.
const RETRY_WINDOW_MS = 15_000;
// Prisma gives up after 2 and 5 seconds by default, which would drop a block on a busy
// database. These match the connection and statement limits of the client.
const TRANSACTION_LIMITS = { maxWait: 5_000, timeout: 10_000 };

export const developerRoleSchema = z.enum(['developer', 'admin']);
export const developerUuidSchema = authenticatedMinecraftPlayerSchema.shape.uuid;

export type DeveloperRole = z.infer<typeof developerRoleSchema>;

export interface DeveloperAccess {
  readonly createdAt: string;
  readonly role: DeveloperRole;
  readonly uuid: string;
  /** Manual trust label shown in the console. It never grants authorization. */
  readonly verified: boolean;
}

export interface SelfServiceAccess {
  readonly access: DeveloperAccess;
  /** True only for the call that added the developer. */
  readonly created: boolean;
}

export interface DeveloperSearch {
  /** Leave out to see every developer. */
  readonly blocked?: boolean;
  readonly page?: number;
  /** Exact match. Resolve a player name before searching. */
  readonly uuid?: string;
}

export interface DeveloperListEntry extends DeveloperAccess {
  readonly appCount: number;
  /** Set while the developer is blocked. */
  readonly blockedAt?: string;
  /** The name stored at the last sign-in; missing after account deletion. */
  readonly username?: string;
}

/** Why account deletion leaves the developer record and its applications as they are. */
export type RetainedDeveloper = 'administrator' | 'blocked';

export interface AccountDeletionPreview {
  /** Applications that would be deleted with the account. */
  readonly deletedApps: number;
  /** Verified applications that would keep running without an owner. */
  readonly keptApps: number;
  readonly retained?: RetainedDeveloper;
}

export interface DeletedAccount {
  readonly deletedApps: readonly { readonly clientId: string; readonly id: string }[];
  readonly retained?: RetainedDeveloper;
}

export interface DeveloperAccessRepository {
  /** Undefined for a missing and for a blocked developer, so callers fail closed. */
  find(uuid: string): Promise<DeveloperAccess | undefined>;
  /**
   * Self-service access for a player who has just signed in. It never changes an
   * existing role, label or block. Undefined means the developer is blocked.
   */
  ensure(uuid: string): Promise<SelfServiceAccess | undefined>;
  /** For the configured owner and the command line only, because it also lifts a block. */
  grant(uuid: string, role: DeveloperRole): Promise<DeveloperAccess>;
  /** A role change in the console. Undefined means the developer is blocked and nothing changed. */
  setRole(uuid: string, role: DeveloperRole): Promise<DeveloperAccess | undefined>;
  /** Ends access and stops the developer's applications. False when already blocked. */
  block(uuid: string): Promise<boolean>;
  /** Restores plain developer access. False when there was no block. */
  unblock(uuid: string): Promise<boolean>;
  /** Administrators only: includes blocked developers. */
  list(search?: DeveloperSearch): Promise<Page<DeveloperListEntry>>;
  previewAccountDeletion(uuid: string): Promise<AccountDeletionPreview>;
  /**
   * Deletes the player, the developer record and the applications that are not verified, all or
   * nothing. A blocked record stays, or deleting the account would lift the block. The records of
   * the configured owner and of the final administrator stay too.
   */
  deleteAccount(uuid: string): Promise<DeletedAccount>;
  setVerified(uuid: string, verified: boolean): Promise<boolean>;
}

export class LastAdministratorError extends Error {
  public override readonly name = 'LastAdministratorError';
}

export class OwnerAccessError extends Error {
  public override readonly name = 'OwnerAccessError';
}

export class PrismaDeveloperAccessRepository implements DeveloperAccessRepository {
  private readonly protectedUuid: string | undefined;

  public constructor(
    private readonly database: PrismaClient,
    protectedUuid?: string,
  ) {
    // Stored comparisons are lowercase canonical UUIDs.
    this.protectedUuid = protectedUuid?.toLowerCase();
  }

  public async find(uuidInput: string): Promise<DeveloperAccess | undefined> {
    const uuid = developerUuidSchema.parse(uuidInput);
    const developer = await this.database.developer.findUnique({ where: { uuid } });
    return developer?.blockedAt === null ? toDeveloperAccess(developer) : undefined;
  }

  public async ensure(uuidInput: string): Promise<SelfServiceAccess | undefined> {
    const uuid = developerUuidSchema.parse(uuidInput);
    // The user row is locked against deletion, so a sign-in that overlaps an account
    // deletion cannot leave a developer behind for an account that is gone.
    const inserted = await this.database.$executeRaw`
      INSERT INTO "Developer" ("uuid")
      SELECT "uuid" FROM "User" WHERE "uuid" = ${uuid}::uuid FOR KEY SHARE
      ON CONFLICT ("uuid") DO NOTHING
    `;
    const developer = await this.database.developer.findUnique({ where: { uuid } });
    if (developer === null) {
      throw new Error('The account was deleted during console sign-in');
    }
    return developer.blockedAt === null
      ? { access: toDeveloperAccess(developer), created: inserted === 1 }
      : undefined;
  }

  public async grant(uuidInput: string, roleInput: DeveloperRole): Promise<DeveloperAccess> {
    const { role, uuid } = this.parseRoleChange(uuidInput, roleInput);
    return await this.withSerializableRetry(
      async (transaction): Promise<DeveloperAccess> =>
        await writeRole(
          transaction,
          await transaction.developer.findUnique({ where: { uuid } }),
          uuid,
          role,
        ),
    );
  }

  public async setRole(
    uuidInput: string,
    roleInput: DeveloperRole,
  ): Promise<DeveloperAccess | undefined> {
    const { role, uuid } = this.parseRoleChange(uuidInput, roleInput);
    return await this.withSerializableRetry(
      async (transaction): Promise<DeveloperAccess | undefined> => {
        const current = await transaction.developer.findUnique({ where: { uuid } });
        // A block that commits after this read makes the transaction start again and see it.
        return current !== null && current.blockedAt !== null
          ? undefined
          : await writeRole(transaction, current, uuid, role);
      },
    );
  }

  public async block(uuidInput: string): Promise<boolean> {
    const uuid = developerUuidSchema.parse(uuidInput);
    if (uuid === this.protectedUuid) {
      throw new OwnerAccessError('The configured owner cannot be blocked');
    }
    return await this.withSerializableRetry(async (transaction): Promise<boolean> => {
      const current = await transaction.developer.findUnique({ where: { uuid } });
      if (current !== null && current.blockedAt !== null) {
        return false;
      }
      await assertNotFinalAdministrator(transaction, current);
      const blocked = {
        blockedAt: new Date(),
        role: PrismaDeveloperRole.DEVELOPER,
        verifiedAt: null,
      };
      // An administrator may block a player who has never opened the console.
      await transaction.developer.upsert({
        create: { ...blocked, uuid },
        update: blocked,
        where: { uuid },
      });
      return true;
    });
  }

  public async unblock(uuidInput: string): Promise<boolean> {
    const uuid = developerUuidSchema.parse(uuidInput);
    const updated = await this.database.developer.updateMany({
      data: { blockedAt: null },
      where: { blockedAt: { not: null }, uuid },
    });
    return updated.count === 1;
  }

  public async list(search: DeveloperSearch = {}): Promise<Page<DeveloperListEntry>> {
    const where = {
      ...(search.blocked === undefined ? {} : { blockedAt: search.blocked ? { not: null } : null }),
      ...(search.uuid === undefined ? {} : { uuid: developerUuidSchema.parse(search.uuid) }),
    };
    const total = await this.database.developer.count({ where });
    const window = pageWindow(total, search.page);
    const developers = await this.database.developer.findMany({
      orderBy: [{ role: 'desc' }, { createdAt: 'desc' }, { uuid: 'asc' }],
      skip: window.skip,
      take: window.take,
      where,
    });
    // Separate queries for the rows on this page; a relation count would group every application.
    const uuids = developers.map((developer): string => developer.uuid);
    const [appCounts, users] = await Promise.all([
      this.database.app.groupBy({
        _count: { _all: true },
        by: ['ownerUuid'],
        where: { ownerUuid: { in: uuids } },
      }),
      this.database.user.findMany({
        select: { username: true, uuid: true },
        where: { uuid: { in: uuids } },
      }),
    ]);
    const appCountOf = new Map(
      appCounts.map((group): [string | null, number] => [group.ownerUuid, group._count._all]),
    );
    const usernameOf = new Map(users.map((user): [string, string] => [user.uuid, user.username]));
    return {
      items: developers.map((developer): DeveloperListEntry => {
        const username = usernameOf.get(developer.uuid);
        return {
          ...toDeveloperAccess(developer),
          appCount: appCountOf.get(developer.uuid) ?? 0,
          ...(developer.blockedAt === null ? {} : { blockedAt: developer.blockedAt.toISOString() }),
          ...(username === undefined ? {} : { username }),
        };
      }),
      page: window.page,
      pageCount: window.pageCount,
      total,
    };
  }

  public async setVerified(uuidInput: string, verifiedInput: boolean): Promise<boolean> {
    const uuid = developerUuidSchema.parse(uuidInput);
    const verified = z.boolean().parse(verifiedInput);
    // Requiring the opposite state gives concurrent or stale decisions exactly one winner,
    // and a block, which clears the label, wins over a decision made before it.
    const updated = await this.database.developer.updateMany({
      data: { verifiedAt: verified ? new Date() : null },
      where: { blockedAt: null, uuid, verifiedAt: verified ? null : { not: null } },
    });
    return updated.count === 1;
  }

  public async previewAccountDeletion(uuidInput: string): Promise<AccountDeletionPreview> {
    const uuid = developerUuidSchema.parse(uuidInput);
    const retained = await this.retentionOf(
      this.database,
      await this.database.developer.findUnique({ where: { uuid } }),
    );
    if (retained !== undefined) {
      return { deletedApps: 0, keptApps: 0, retained };
    }
    const [ownedApps, deletedApps] = await Promise.all([
      this.database.app.count({ where: { ownerUuid: uuid } }),
      this.database.app.count({ where: appsDeletedWithAccount(uuid) }),
    ]);
    return { deletedApps, keptApps: ownedApps - deletedApps };
  }

  public async deleteAccount(uuidInput: string): Promise<DeletedAccount> {
    const uuid = developerUuidSchema.parse(uuidInput);
    return await this.withSerializableRetry(async (transaction): Promise<DeletedAccount> => {
      // Grants and refresh tokens go with the player. Without the player, self-service access
      // cannot add the developer back.
      await transaction.user.deleteMany({ where: { uuid } });
      // The line above waits for a console sign-in that is still running, but the developer it
      // adds is invisible to this transaction. Adding the same row reports that as a conflict,
      // so the transaction starts again and sees it.
      await transaction.developer.createMany({ data: { uuid }, skipDuplicates: true });
      const retained = await this.retentionOf(
        transaction,
        await transaction.developer.findUnique({ where: { uuid } }),
      );
      if (retained !== undefined) {
        return { deletedApps: [], retained };
      }
      const deletedApps = await transaction.app.findMany({
        select: { clientId: true, id: true },
        where: appsDeletedWithAccount(uuid),
      });
      // Every application loses its owner here, so the ones to delete are named by their ID.
      await transaction.developer.delete({ where: { uuid } });
      await transaction.app.deleteMany({
        where: { id: { in: deletedApps.map((app): string => app.id) } },
      });
      return { deletedApps };
    });
  }

  private parseRoleChange(
    uuidInput: string,
    roleInput: DeveloperRole,
  ): { readonly role: DeveloperRole; readonly uuid: string } {
    const uuid = developerUuidSchema.parse(uuidInput);
    const role = developerRoleSchema.parse(roleInput);
    if (role !== 'admin' && uuid === this.protectedUuid) {
      throw new OwnerAccessError('The configured owner cannot be demoted');
    }
    return { role, uuid };
  }

  private async retentionOf(
    database: Prisma.TransactionClient,
    developer: StoredDeveloper | null,
  ): Promise<RetainedDeveloper | undefined> {
    if (developer === null) {
      return undefined;
    }
    if (developer.blockedAt !== null) {
      return 'blocked';
    }
    return developer.uuid === this.protectedUuid ||
      (await isFinalAdministrator(database, developer))
      ? 'administrator'
      : undefined;
  }

  private async withSerializableRetry<Result>(
    operation: (transaction: Prisma.TransactionClient) => Promise<Result>,
  ): Promise<Result> {
    const startedAt = performance.now();
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.database.$transaction(operation, {
          ...TRANSACTION_LIMITS,
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error: unknown) {
        if (
          !isRetryableTransactionConflict(error) ||
          performance.now() - startedAt > RETRY_WINDOW_MS
        ) {
          throw error;
        }
      }
      await delay(
        Math.random() * Math.min(FIRST_RETRY_PAUSE_MS * 2 ** attempt, MAX_RETRY_PAUSE_MS),
      );
    }
  }
}

/** Upserts the role of a developer who may be blocked, and lifts the block. */
async function writeRole(
  transaction: Prisma.TransactionClient,
  current: StoredDeveloper | null,
  uuid: string,
  role: DeveloperRole,
): Promise<DeveloperAccess> {
  if (role === 'developer') {
    await assertNotFinalAdministrator(transaction, current);
  }
  const developer = await transaction.developer.upsert({
    create: { role: toPrismaRole(role), uuid },
    update: { blockedAt: null, role: toPrismaRole(role) },
    where: { uuid },
  });
  return toDeveloperAccess(developer);
}

async function assertNotFinalAdministrator(
  transaction: Prisma.TransactionClient,
  developer: StoredDeveloper | null,
): Promise<void> {
  if (developer !== null && (await isFinalAdministrator(transaction, developer))) {
    throw new LastAdministratorError('The final administrator must keep access');
  }
}

/**
 * Serializable isolation makes this check safe against concurrent demotions, blocks and
 * deletions. A blocked administrator could not sign in, so it does not count.
 */
async function isFinalAdministrator(
  database: Prisma.TransactionClient,
  developer: StoredDeveloper,
): Promise<boolean> {
  if (developer.role !== PrismaDeveloperRole.ADMIN || developer.blockedAt !== null) {
    return false;
  }
  const others = await database.developer.count({
    where: { blockedAt: null, role: PrismaDeveloperRole.ADMIN, uuid: { not: developer.uuid } },
  });
  return others === 0;
}

/** First-party clients are shared, so they never go with the account that owns one. */
function appsDeletedWithAccount(ownerUuid: string): Prisma.AppWhereInput {
  return { clientId: { notIn: [...FIRST_PARTY_CLIENT_IDS] }, ownerUuid, verifiedAt: null };
}

interface StoredDeveloper {
  readonly blockedAt: Date | null;
  readonly createdAt: Date;
  readonly role: (typeof PrismaDeveloperRole)[keyof typeof PrismaDeveloperRole];
  readonly uuid: string;
  readonly verifiedAt: Date | null;
}

function toDeveloperAccess(developer: StoredDeveloper): DeveloperAccess {
  return {
    createdAt: developer.createdAt.toISOString(),
    role: developer.role === PrismaDeveloperRole.ADMIN ? 'admin' : 'developer',
    uuid: developer.uuid,
    verified: developer.verifiedAt !== null,
  };
}

function toPrismaRole(
  role: DeveloperRole,
): (typeof PrismaDeveloperRole)[keyof typeof PrismaDeveloperRole] {
  return role === 'admin' ? PrismaDeveloperRole.ADMIN : PrismaDeveloperRole.DEVELOPER;
}

function isRetryableTransactionConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === 'P2034';
  }
  // Driver adapters report serialization failures without the P2034 wrapper;
  // the Postgres SQLSTATE for a serialization failure is 40001.
  if (error instanceof Error && error.name === 'DriverAdapterError') {
    const cause: unknown = error.cause;
    return (
      typeof cause === 'object' &&
      cause !== null &&
      'originalCode' in cause &&
      cause.originalCode === '40001'
    );
  }
  return false;
}
