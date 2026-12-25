import type { FastifyBaseLogger } from 'fastify';

import { FIRST_PARTY_CLIENT_IDS } from '../developers/console-client.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { getErrorKind } from '../logging/error-kind.js';
import type { ClientDirectoryEntry, ClientDirectoryLookup } from './interaction-routes.js';

export interface RegisteredOriginLookup {
  isAllowedOrigin(origin: string): Promise<boolean>;
}

// The origin allowlist scans at most once per window. A stale answer is fine, for this
// long and while a new scan runs, since CORS here only gates reads on public endpoints.
const ALLOWED_ORIGINS_TTL_MS = 30 * 1_000;

const MAX_SCANNED_CLIENTS = 10_000;
// Everything up to the end of the host and port, for every spelling the URL parser accepts.
// It takes any number of slashes, forward or backward, and also none.
const ORIGIN_PREFIX_PATTERN = String.raw`^[^:]*:[/\\]*[^/\\?#]*`;

/** Keeps answering while the database is slow or down: anyone can send an Origin header. */
export class OriginAllowlistCache {
  private checkedAt: number | undefined;
  private origins: ReadonlySet<string> = new Set();
  private refreshing: Promise<void> | undefined;

  public constructor(
    private readonly load: () => Promise<ReadonlySet<string>>,
    private readonly onFailure: (error: unknown) => void,
    private readonly ttlMs: number = ALLOWED_ORIGINS_TTL_MS,
  ) {}

  /** Never rejects. Without a successful scan, no origin is allowed. */
  public async has(origin: string): Promise<boolean> {
    const refreshing = this.refreshIfStale();
    if (this.origins.has(origin)) {
      return true;
    }
    // The origin may belong to an application that is newer than the last scan. Only
    // unknown origins wait, so a slow scan does not delay the established ones.
    await refreshing;
    return this.origins.has(origin);
  }

  private async refreshIfStale(): Promise<void> {
    if (this.checkedAt !== undefined && Date.now() - this.checkedAt <= this.ttlMs) {
      return;
    }
    // Concurrent misses share one scan instead of stampeding the database.
    this.refreshing ??= this.refresh().finally((): void => {
      this.refreshing = undefined;
    });
    await this.refreshing;
  }

  private async refresh(): Promise<void> {
    try {
      this.origins = await this.load();
    } catch (error: unknown) {
      // The last known origins stay, and the next try waits for a whole window.
      this.onFailure(error);
    }
    this.checkedAt = Date.now();
  }
}

export class PrismaClientDirectory implements ClientDirectoryLookup, RegisteredOriginLookup {
  private readonly allowedOrigins: OriginAllowlistCache;

  public constructor(
    private readonly database: PrismaClient,
    logger: Pick<FastifyBaseLogger, 'warn'>,
    private readonly maxScannedClients = MAX_SCANNED_CLIENTS,
  ) {
    this.allowedOrigins = new OriginAllowlistCache(
      (): Promise<ReadonlySet<string>> => this.scanOrigins(),
      (error): void => {
        logger.warn({ errorKind: getErrorKind(error) }, 'Origin allowlist scan failed');
      },
    );
  }

  public async findClient(clientId: string): Promise<ClientDirectoryEntry | undefined> {
    const client = await this.database.app.findUnique({
      select: {
        createdAt: true,
        iconHash: true,
        name: true,
        skinVerificationEnabled: true,
        verifiedAt: true,
      },
      where: { clientId },
    });
    return client === null
      ? undefined
      : {
          createdAt: client.createdAt,
          ...(client.iconHash === null ? {} : { iconHash: client.iconHash }),
          name: client.name,
          skinVerificationEnabled: client.skinVerificationEnabled,
          verified: client.verifiedAt !== null,
        };
  }

  public async findClientOwnerUuid(clientId: string): Promise<string | undefined> {
    const client = await this.database.app.findUnique({
      select: { ownerUuid: true },
      where: { clientId },
    });
    return client?.ownerUuid ?? undefined;
  }

  public async isAllowedOrigin(origin: string): Promise<boolean> {
    const parsedOrigin = URL.parse(origin);
    if (parsedOrigin?.origin !== origin) {
      return false;
    }

    return await this.allowedOrigins.has(origin);
  }

  private async scanOrigins(): Promise<ReadonlySet<string>> {
    // Anyone can register applications, so a hard ceiling bounds the periodic rescan and
    // reviewed, then older, applications come first: new ones cannot push them out. The
    // database cuts the lists down to their distinct origins, because full lists are large
    // enough for a few accounts to make the scan time out.
    const rows = await this.database.$queryRaw<{ prefix: string | null }[]>`
      SELECT DISTINCT substring(redirect."uri", ${ORIGIN_PREFIX_PATTERN}::text) AS "prefix"
      FROM (
        SELECT app."redirectUris"
        FROM "App" app
        LEFT JOIN "Developer" owner ON owner."uuid" = app."ownerUuid"
        WHERE owner."blockedAt" IS NULL OR app."clientId" = ANY(${FIRST_PARTY_CLIENT_IDS}::text[])
        ORDER BY app."verifiedAt" ASC NULLS LAST, app."createdAt" ASC, app."id" ASC
        LIMIT ${this.maxScannedClients}
      ) client
      CROSS JOIN LATERAL unnest(client."redirectUris") AS redirect("uri")
    `;
    const origins = new Set<string>();
    for (const { prefix } of rows) {
      // The URL parser stays the one place that knows letter case, default ports and IDNs.
      const origin = prefix === null ? undefined : URL.parse(prefix)?.origin;
      if (origin !== undefined && origin !== 'null') {
        origins.add(origin);
      }
    }
    return origins;
  }
}
