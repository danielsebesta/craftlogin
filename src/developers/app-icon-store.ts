import type { PrismaClient } from '../generated/prisma/client.js';
import { FIRST_PARTY_CLIENT_IDS } from './console-client.js';

export interface StoredAppIcon {
  readonly data: Buffer;
  readonly hash: string;
}

export interface AppIconStore {
  /** Undefined also while the owner is blocked: a stopped application publishes nothing. */
  findIcon(clientId: string): Promise<StoredAppIcon | undefined>;
}

/** The rule of `findIcon`, for pages that show a monogram instead of a broken image. */
export function servesIcon(app: {
  readonly clientId: string;
  readonly owner: { readonly blockedAt: Date | null } | null;
}): boolean {
  return FIRST_PARTY_CLIENT_IDS.includes(app.clientId) || (app.owner?.blockedAt ?? null) === null;
}

export class PrismaAppIconStore implements AppIconStore {
  public constructor(private readonly database: PrismaClient) {}

  public async findIcon(clientId: string): Promise<StoredAppIcon | undefined> {
    const app = await this.database.app.findUnique({
      select: { iconHash: true, iconPng: true },
      where: {
        clientId,
        OR: [
          { clientId: { in: [...FIRST_PARTY_CLIENT_IDS] } },
          { ownerUuid: null },
          { owner: { is: { blockedAt: null } } },
        ],
      },
    });
    const iconPng = app?.iconPng ?? null;
    const iconHash = app?.iconHash ?? null;
    if (iconPng === null || iconHash === null) {
      return undefined;
    }
    return { data: Buffer.from(iconPng), hash: iconHash };
  }
}
