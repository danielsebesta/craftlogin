import { z } from 'zod';

import type { PrismaClient } from '../generated/prisma/client.js';
import { canonicalMinecraftUuid } from '../mojang/uuid.js';
import { generateClientSecret, hashClientSecret } from '../oauth/client-secret.js';
import { redirectUriListSchema } from '../oauth/redirect-uri.js';
import { APP_ICON_MAX_BYTES } from './app-icon.js';
import { servesIcon } from './app-icon-store.js';
import {
  developerRoleSchema,
  developerUuidSchema,
  type DeveloperRole,
} from './developer-repository.js';
import { FIRST_PARTY_CLIENT_IDS } from './console-client.js';
import { containsOnlyDisplayCharacters, withoutJoiners } from './display-text.js';
import { ADMIN_PAGE_SIZE, pageWindow, type Page } from './paging.js';

const appIdSchema = z.uuid();
const appRevisionSchema = z.int().nonnegative();
const VERIFICATION_NOTE_MAX_LENGTH = 500;
/** An application name has at most 100 characters; client IDs and UUIDs are shorter. */
export const APP_SEARCH_MAX_LENGTH = 100;
// The label vouches for a reviewed application, so changing where sign-ins land
// or how the app presents itself sends it back through review.
const REVIEWED_CONTENT_CHANGED = {
  revision: { increment: 1 },
  verificationNote: null,
  verificationRequestedAt: null,
  verifiedAt: null,
};

// Reads for the console never load icon blobs; the hash suffices for the preview URL. A redirect
// list can be a thousand times larger than the rest, so lists that do not show it leave it out.
const APP_SUMMARY_FIELDS = {
  clientId: true,
  clientSecretHash: true,
  createdAt: true,
  iconHash: true,
  id: true,
  name: true,
  owner: { select: { blockedAt: true } },
  ownerUuid: true,
  revision: true,
  skinVerificationEnabled: true,
  verificationNote: true,
  verificationRequestedAt: true,
  verifiedAt: true,
} as const;
const MANAGED_APP_FIELDS = { ...APP_SUMMARY_FIELDS, redirectUris: true } as const;
// Every write carries this condition, so an administrator cannot break first-party sign-in.
const NOT_FIRST_PARTY = { notIn: [...FIRST_PARTY_CLIENT_IDS] };
const PENDING_REVIEW = {
  OR: [{ ownerUuid: null }, { owner: { is: { blockedAt: null } } }],
  verificationRequestedAt: { not: null },
  verifiedAt: null,
};

/** Validated before persistence so a normalized icon is the only thing stored. */
export const appIconSchema = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/u),
  png: z
    .instanceof(Buffer)
    .refine(
      (value): boolean => value.byteLength > 0 && value.byteLength <= APP_ICON_MAX_BYTES,
      'Invalid icon bytes',
    ),
});

export type AppIconInput = z.infer<typeof appIconSchema>;

export type AppVerificationStatus = 'none' | 'requested' | 'verified';

export const appVerificationNoteSchema = z
  .string()
  .min(1)
  .max(VERIFICATION_NOTE_MAX_LENGTH)
  .refine((value): boolean => value === value.trim(), 'Notes cannot have outer whitespace')
  .refine(containsOnlyDisplayCharacters, 'Notes cannot contain control characters');

/**
 * Anything that can stand in a name. The refinement keeps a NUL, which PostgreSQL text cannot
 * hold, away from the query.
 */
export const appSearchTextSchema = z
  .string()
  .trim()
  .max(APP_SEARCH_MAX_LENGTH)
  .refine(
    (value): boolean => containsOnlyDisplayCharacters(withoutJoiners(value)),
    'Searches cannot contain control characters',
  );

/** An administrator decision on a pending or existing verification. */
export const appVerificationDecisionSchema = z.enum(['approve', 'reject', 'revoke']);
export type AppVerificationDecision = z.infer<typeof appVerificationDecisionSchema>;

/** `unavailable` means the conditional write matched nothing: the row was missing or already in the requested state. */
export type AppVerificationOutcome = 'applied' | 'unavailable';

/** `unavailable` means the row is missing or the actor may not manage it. */
export type RedirectUrisOutcome = 'changed' | 'unavailable' | 'unchanged';

/**
 * `replaced` means that another reset finished in the meantime and its secret is the valid
 * one. `unavailable` means the row was missing, unmanaged, or a public client.
 */
export type SecretReset =
  | { readonly clientSecret: string; readonly status: 'reset' }
  | { readonly status: 'replaced' | 'unavailable' };

/** An application without its redirect URIs. */
export interface AppSummary {
  readonly clientId: string;
  readonly clientType: 'confidential' | 'public';
  readonly createdAt: string;
  readonly iconHash?: string;
  /** Set while a block on the owner keeps the stored icon from being served. */
  readonly iconStopped?: true;
  readonly id: string;
  readonly name: string;
  readonly ownerUuid?: string;
  readonly revision: number;
  readonly skinVerificationEnabled: boolean;
  readonly verification: AppVerificationStatus;
  readonly verificationNote?: string;
  readonly verificationRequestedAt?: string;
}

export interface ManagedApp extends AppSummary {
  readonly redirectUris: readonly string[];
}

export interface AppSearch {
  readonly page?: number;
  /** Part of the name, or an exact client ID or owner UUID. Blank text matches everything. */
  readonly text?: string;
}

export interface PendingReview {
  /** Longest wait first, at most one page. */
  readonly apps: readonly ManagedApp[];
  readonly total: number;
}

export interface AppManager {
  /** The caller's own applications, newest first, for administrators too. */
  list(actorUuid: string): Promise<readonly ManagedApp[]>;
  /** The same applications as `list`, for pages that do not show redirect URIs. */
  listSummaries(actorUuid: string): Promise<readonly AppSummary[]>;
  /** The number of applications `list` returns. */
  countOwned(actorUuid: string): Promise<number>;
  /** One application the actor owns, or any application for an administrator. */
  find(appId: string, actorUuid: string, actorRole: DeveloperRole): Promise<ManagedApp | undefined>;
  /** Administrators only: every application, newest first. */
  listAll(search?: AppSearch): Promise<Page<ManagedApp>>;
  /** Administrators only. Applications of blocked developers wait until the block ends. */
  listPendingReview(): Promise<PendingReview>;
  /** Administrators only: the number of applications `listPendingReview` draws from. */
  countPendingReview(): Promise<number>;
  /** First-party clients cannot be removed or edited: that would break their sign-in. */
  remove(appId: string, actorUuid: string, actorRole: DeveloperRole): Promise<boolean>;
  removeIcon(appId: string, actorUuid: string, actorRole: DeveloperRole): Promise<boolean>;
  /**
   * Replaces the exact-match redirect URI list. The list that is already stored changes
   * nothing, so it keeps the verified label, a waiting request and the revision.
   */
  updateRedirectUris(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
    redirectUris: readonly string[],
  ): Promise<RedirectUrisOutcome>;
  /** Rotates the confidential-client secret and returns the new plaintext once. */
  resetSecret(appId: string, actorUuid: string, actorRole: DeveloperRole): Promise<SecretReset>;
  /**
   * Opts a client in or out of skin verification. Returns false when the row is
   * missing, unmanaged, or a first-party client, which never accepts that method.
   */
  setSkinVerification(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
    enabled: boolean,
  ): Promise<boolean>;
  requestVerification(
    appId: string,
    actorUuid: string,
    note: string | undefined,
  ): Promise<AppVerificationOutcome>;
  /** `revision` is the one the administrator saw; a decision about an older one is refused. */
  decideVerification(
    appId: string,
    decision: AppVerificationDecision,
    revision: number,
  ): Promise<AppVerificationOutcome>;
  setIcon(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
    icon: AppIconInput,
  ): Promise<boolean>;
}

export class PrismaAppManager implements AppManager {
  public constructor(private readonly database: PrismaClient) {}

  public async list(actorUuid: string): Promise<readonly ManagedApp[]> {
    const uuid = developerUuidSchema.parse(actorUuid);
    const apps = await this.database.app.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: MANAGED_APP_FIELDS,
      where: { ownerUuid: uuid },
    });
    return apps.map(toManagedApp);
  }

  public async listSummaries(actorUuid: string): Promise<readonly AppSummary[]> {
    const uuid = developerUuidSchema.parse(actorUuid);
    const apps = await this.database.app.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: APP_SUMMARY_FIELDS,
      where: { ownerUuid: uuid },
    });
    return apps.map(toAppSummary);
  }

  public async countOwned(actorUuid: string): Promise<number> {
    return await this.database.app.count({
      where: { ownerUuid: developerUuidSchema.parse(actorUuid) },
    });
  }

  public async find(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
  ): Promise<ManagedApp | undefined> {
    const id = appIdSchema.parse(appId);
    const uuid = developerUuidSchema.parse(actorUuid);
    const role = developerRoleSchema.parse(actorRole);
    const app = await this.database.app.findFirst({
      select: MANAGED_APP_FIELDS,
      where: { id, ...(role === 'admin' ? {} : { ownerUuid: uuid }) },
    });
    return app === null ? undefined : toManagedApp(app);
  }

  public async listAll(search: AppSearch = {}): Promise<Page<ManagedApp>> {
    const where = appSearchFilter(appSearchTextSchema.parse(search.text ?? ''));
    const total = await this.database.app.count({ where });
    const window = pageWindow(total, search.page);
    const apps = await this.database.app.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: MANAGED_APP_FIELDS,
      skip: window.skip,
      take: window.take,
      where,
    });
    return {
      items: apps.map(toManagedApp),
      page: window.page,
      pageCount: window.pageCount,
      total,
    };
  }

  public async listPendingReview(): Promise<PendingReview> {
    const [apps, total] = await Promise.all([
      this.database.app.findMany({
        orderBy: [{ verificationRequestedAt: 'asc' }, { id: 'asc' }],
        select: MANAGED_APP_FIELDS,
        take: ADMIN_PAGE_SIZE,
        where: PENDING_REVIEW,
      }),
      this.countPendingReview(),
    ]);
    return { apps: apps.map(toManagedApp), total };
  }

  public async countPendingReview(): Promise<number> {
    return await this.database.app.count({ where: PENDING_REVIEW });
  }

  public async setIcon(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
    icon: AppIconInput,
  ): Promise<boolean> {
    const id = appIdSchema.parse(appId);
    const uuid = developerUuidSchema.parse(actorUuid);
    const role = developerRoleSchema.parse(actorRole);
    const parsedIcon = appIconSchema.parse(icon);
    const updated = await this.database.app.updateMany({
      data: {
        ...REVIEWED_CONTENT_CHANGED,
        iconHash: parsedIcon.hash,
        iconPng: Uint8Array.from(parsedIcon.png),
      },
      where: {
        clientId: NOT_FIRST_PARTY,
        id,
        ...(role === 'admin' ? {} : { ownerUuid: uuid }),
      },
    });
    return updated.count === 1;
  }

  public async removeIcon(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
  ): Promise<boolean> {
    const id = appIdSchema.parse(appId);
    const uuid = developerUuidSchema.parse(actorUuid);
    const role = developerRoleSchema.parse(actorRole);
    // The iconPng condition makes a double removal a no-op.
    const updated = await this.database.app.updateMany({
      data: { ...REVIEWED_CONTENT_CHANGED, iconHash: null, iconPng: null },
      where: {
        clientId: NOT_FIRST_PARTY,
        iconPng: { not: null },
        id,
        ...(role === 'admin' ? {} : { ownerUuid: uuid }),
      },
    });
    return updated.count === 1;
  }

  public async remove(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
  ): Promise<boolean> {
    const id = appIdSchema.parse(appId);
    const uuid = developerUuidSchema.parse(actorUuid);
    const role = developerRoleSchema.parse(actorRole);
    const removed = await this.database.app.deleteMany({
      where: {
        clientId: NOT_FIRST_PARTY,
        id,
        ...(role === 'admin' ? {} : { ownerUuid: uuid }),
      },
    });
    return removed.count === 1;
  }

  public async updateRedirectUris(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
    redirectUris: readonly string[],
  ): Promise<RedirectUrisOutcome> {
    const id = appIdSchema.parse(appId);
    const uuid = developerUuidSchema.parse(actorUuid);
    const role = developerRoleSchema.parse(actorRole);
    const uris = redirectUriListSchema.parse(redirectUris);
    const managed = {
      clientId: NOT_FIRST_PARTY,
      id,
      ...(role === 'admin' ? {} : { ownerUuid: uuid }),
    };
    // The comparison is part of the write, so the second of two equal submissions finds the
    // list already stored and does not count as another change.
    const updated = await this.database.app.updateMany({
      data: { ...REVIEWED_CONTENT_CHANGED, redirectUris: uris },
      where: { ...managed, NOT: { redirectUris: { equals: uris } } },
    });
    if (updated.count === 1) {
      return 'changed';
    }
    return (await this.database.app.count({ where: managed })) === 1 ? 'unchanged' : 'unavailable';
  }

  public async resetSecret(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
  ): Promise<SecretReset> {
    const id = appIdSchema.parse(appId);
    const uuid = developerUuidSchema.parse(actorUuid);
    const role = developerRoleSchema.parse(actorRole);
    const managed = {
      clientId: NOT_FIRST_PARTY,
      id,
      ...(role === 'admin' ? {} : { ownerUuid: uuid }),
    };
    const current = await this.database.app.findFirst({
      select: { clientSecretHash: true },
      where: managed,
    });
    const currentHash = current?.clientSecretHash ?? null;
    // A public client stays public: it can never gain a secret through the rotation path.
    if (currentHash === null) {
      return { status: 'unavailable' };
    }
    // Hashing is slow and waits in a queue, so it holds neither a row lock nor a connection.
    // The old hash in the condition makes overlapping resets agree on one winner instead,
    // also between processes, and nobody is shown a secret that is no longer stored.
    const clientSecret = generateClientSecret();
    const clientSecretHash = await hashClientSecret(clientSecret);
    const updated = await this.database.app.updateMany({
      data: { clientSecretHash },
      where: { ...managed, clientSecretHash: currentHash },
    });
    return updated.count === 1 ? { clientSecret, status: 'reset' } : { status: 'replaced' };
  }

  public async setSkinVerification(
    appId: string,
    actorUuid: string,
    actorRole: DeveloperRole,
    enabled: boolean,
  ): Promise<boolean> {
    const id = appIdSchema.parse(appId);
    const uuid = developerUuidSchema.parse(actorUuid);
    const role = developerRoleSchema.parse(actorRole);
    const updated = await this.database.app.updateMany({
      data: { skinVerificationEnabled: enabled },
      where: {
        clientId: NOT_FIRST_PARTY,
        id,
        ...(role === 'admin' ? {} : { ownerUuid: uuid }),
      },
    });
    return updated.count === 1;
  }

  public async requestVerification(
    appId: string,
    actorUuid: string,
    note: string | undefined,
  ): Promise<AppVerificationOutcome> {
    const id = appIdSchema.parse(appId);
    const owner = developerUuidSchema.parse(actorUuid);
    const parsedNote = note === undefined ? null : appVerificationNoteSchema.parse(note);
    // The condition lives in the write so concurrent requests can't both claim
    // the queue slot or overwrite a fresh admin decision.
    const requested = await this.database.app.updateMany({
      data: { verificationNote: parsedNote, verificationRequestedAt: new Date() },
      where: {
        clientId: NOT_FIRST_PARTY,
        id,
        ownerUuid: owner,
        verificationRequestedAt: null,
        verifiedAt: null,
      },
    });
    return requested.count === 1 ? 'applied' : 'unavailable';
  }

  public async decideVerification(
    appId: string,
    decision: AppVerificationDecision,
    revision: number,
  ): Promise<AppVerificationOutcome> {
    const id = appIdSchema.parse(appId);
    const parsedDecision = appVerificationDecisionSchema.parse(decision);
    const reviewed = appRevisionSchema.parse(revision);
    // An exact starting state and revision keep a stale console page from deciding an
    // application that changed after the administrator loaded it.
    const decisionWrite = verificationWrite(parsedDecision);
    const decided = await this.database.app.updateMany({
      data: decisionWrite.data,
      where: {
        clientId: NOT_FIRST_PARTY,
        id,
        revision: reviewed,
        ...decisionWrite.where,
      },
    });
    return decided.count === 1 ? 'applied' : 'unavailable';
  }
}

interface AppSearchFilter {
  readonly OR?: (
    | { readonly clientId: string }
    | { readonly name: { readonly contains: string; readonly mode: 'insensitive' } }
    | { readonly ownerUuid: string }
  )[];
}

function appSearchFilter(text: string): AppSearchFilter {
  if (text.length === 0) {
    return {};
  }
  const ownerUuid = canonicalMinecraftUuid(text.toLowerCase());
  return {
    OR: [
      // Prisma passes LIKE wildcards through, so "%" would match every name.
      { name: { contains: text.replace(/[\\%_]/gu, '\\$&'), mode: 'insensitive' } },
      { clientId: text },
      ...(ownerUuid === undefined ? [] : [{ ownerUuid }]),
    ],
  };
}

interface VerificationWrite {
  readonly data: {
    readonly verificationNote: null;
    readonly verificationRequestedAt: Date | null;
    readonly verifiedAt: Date | null;
  };
  readonly where: {
    readonly verificationRequestedAt?: { readonly not: null };
    readonly verifiedAt: Date | null | { readonly not: null };
  };
}

function verificationWrite(decision: AppVerificationDecision): VerificationWrite {
  if (decision === 'approve') {
    return {
      data: { verificationNote: null, verificationRequestedAt: null, verifiedAt: new Date() },
      where: { verifiedAt: null },
    };
  }
  if (decision === 'reject') {
    return {
      data: { verificationNote: null, verificationRequestedAt: null, verifiedAt: null },
      where: { verificationRequestedAt: { not: null }, verifiedAt: null },
    };
  }
  return {
    data: { verificationNote: null, verificationRequestedAt: null, verifiedAt: null },
    where: { verifiedAt: { not: null } },
  };
}

interface StoredAppSummary {
  readonly clientId: string;
  readonly clientSecretHash: string | null;
  readonly createdAt: Date;
  readonly iconHash: string | null;
  readonly id: string;
  readonly name: string;
  readonly owner: { readonly blockedAt: Date | null } | null;
  readonly ownerUuid: string | null;
  readonly revision: number;
  readonly skinVerificationEnabled: boolean;
  readonly verificationNote: string | null;
  readonly verificationRequestedAt: Date | null;
  readonly verifiedAt: Date | null;
}

function toManagedApp(
  app: StoredAppSummary & { readonly redirectUris: readonly string[] },
): ManagedApp {
  return { ...toAppSummary(app), redirectUris: app.redirectUris };
}

function toAppSummary(app: StoredAppSummary): AppSummary {
  return {
    clientId: app.clientId,
    clientType: app.clientSecretHash === null ? 'public' : 'confidential',
    createdAt: app.createdAt.toISOString(),
    ...(app.iconHash === null ? {} : { iconHash: app.iconHash }),
    ...(servesIcon(app) ? {} : { iconStopped: true }),
    id: app.id,
    name: app.name,
    ...(app.ownerUuid === null ? {} : { ownerUuid: app.ownerUuid }),
    revision: app.revision,
    skinVerificationEnabled: app.skinVerificationEnabled,
    verification: verificationStatusOf(app),
    ...(app.verificationNote === null ? {} : { verificationNote: app.verificationNote }),
    ...(app.verificationRequestedAt === null
      ? {}
      : { verificationRequestedAt: app.verificationRequestedAt.toISOString() }),
  };
}

function verificationStatusOf(app: StoredAppSummary): AppVerificationStatus {
  if (app.verifiedAt !== null) {
    return 'verified';
  }
  return app.verificationRequestedAt === null ? 'none' : 'requested';
}
