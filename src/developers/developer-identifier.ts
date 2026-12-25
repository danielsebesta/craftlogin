import type { MinecraftPlayerLookup } from '../mojang/client.js';
import { canonicalMinecraftUuid } from '../mojang/uuid.js';

export interface ResolvedDeveloper {
  /** Known when the identifier was a name. */
  readonly username?: string;
  readonly uuid: string;
}

export async function resolveDeveloperIdentifier(
  identifier: string,
  players?: MinecraftPlayerLookup,
): Promise<ResolvedDeveloper | undefined> {
  const trimmed = identifier.trim();
  const canonical = canonicalMinecraftUuid(trimmed);
  if (canonical !== undefined) {
    return { uuid: canonical };
  }
  if (players === undefined || trimmed.length === 0) {
    return undefined;
  }
  // Granting access by a cached name could reach the player who held it before a rename.
  const lookup = players.findFreshProfileByName?.(trimmed) ?? players.findProfileByName(trimmed);
  const profile = await lookup.catch((): undefined => undefined);
  return profile === undefined ? undefined : { username: profile.username, uuid: profile.uuid };
}

export interface OwnerProfile {
  readonly name: string;
  readonly uuid: string;
}

// The configured owner accepts either form; a name resolves through Mojang so
// the landing showcase shows the canonical casing. A configured owner must
// never silently lose protection when the upstream lookup fails.
export async function resolveOwnerProfile(
  identifier: string | undefined,
  players: MinecraftPlayerLookup,
): Promise<OwnerProfile | undefined> {
  const trimmed = identifier?.trim() ?? '';
  if (trimmed.length === 0) {
    return undefined;
  }
  const canonical = canonicalMinecraftUuid(trimmed);
  if (canonical !== undefined) {
    const profile = await players.findProfileById(canonical).catch((): undefined => undefined);
    return { name: profile?.username ?? canonical, uuid: canonical };
  }
  const profile = await players.findProfileByName(trimmed).catch((): undefined => undefined);
  if (profile === undefined) {
    throw new Error('The configured owner could not be resolved; use a canonical UUID');
  }
  return { name: profile.username, uuid: profile.uuid };
}
