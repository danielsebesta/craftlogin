import type { PrismaClient } from '../generated/prisma/client.js';
import type { MinecraftUsernameResolver } from '../users/username-resolver.js';

export interface CurrentUser {
  readonly username: string;
  readonly uuid: string;
}

export interface CurrentUserLookup {
  findCurrentUser(uuid: string): Promise<CurrentUser | undefined>;
}

export interface StoredUsernameLookup {
  /**
   * Names for a list, by UUID. They come from storage in one query, because a Mojang request
   * for every row would exhaust the shared allowance. Unknown UUIDs are left out.
   */
  findStoredUsernames(uuids: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export class PrismaCurrentUserLookup implements CurrentUserLookup, StoredUsernameLookup {
  public constructor(
    private readonly database: PrismaClient,
    private readonly usernames?: MinecraftUsernameResolver,
  ) {}

  public async findCurrentUser(uuid: string): Promise<CurrentUser | undefined> {
    const user = await this.database.user.findUnique({
      where: { uuid },
      select: { username: true, uuid: true },
    });
    if (user === null) {
      return undefined;
    }
    const username =
      this.usernames === undefined
        ? user.username
        : await this.usernames.resolve(user.uuid, user.username);
    return { username, uuid: user.uuid };
  }

  public async findStoredUsernames(uuids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const users = await this.database.user.findMany({
      select: { username: true, uuid: true },
      where: { uuid: { in: [...new Set(uuids)] } },
    });
    return new Map(users.map((user): [string, string] => [user.uuid, user.username]));
  }
}
