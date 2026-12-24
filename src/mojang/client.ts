import { createPublicFetch } from '../infrastructure/public-fetch.js';
import { createPublicKey, verify, type KeyObject } from 'node:crypto';

import { z } from 'zod';

import type { CachedValue, MinecraftCache } from './cache.js';
import { canonicalMinecraftUuid, stripMinecraftUuidDashes } from './uuid.js';

const USER_AGENT = 'CraftLogin/0.1 (+https://github.com/danielsebesta/craftlogin)';
// Mojang does not publish its quota. This is well above normal cached avatar traffic.
export const PUBLIC_MOJANG_REQUESTS_PER_MINUTE = 300;
const PLAYER_NAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/u;
// Mojang texture ids are 64-nibble hex values with leading zeros stripped, so
// observed lengths vary below 64 (e.g. a hash starting with 0 is 63 chars).
const TEXTURE_HASH_PATTERN = /^[0-9a-f]{1,64}$/u;

const PROFILE_BY_NAME_URL = 'https://api.mojang.com/users/profiles/minecraft/';
const PROFILE_BY_ID_URL = 'https://sessionserver.mojang.com/session/minecraft/profile/';
const PROFILE_KEYS_URL = 'https://api.minecraftservices.com/publickeys';

const nameProfileSchema = z.object({ id: z.string(), name: z.string() });
const texturePropertySchema = z.object({
  name: z.string(),
  signature: z.string().optional(),
  value: z.string(),
});
const sessionProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  properties: z.array(texturePropertySchema).optional(),
});
const profileKeysSchema = z.object({
  profilePropertyKeys: z.array(z.object({ publicKey: z.string() })),
});
const texturesPayloadSchema = z.object({
  profileId: z.string().optional(),
  textures: z
    .object({
      CAPE: z
        .object({
          url: z.string(),
        })
        .optional(),
      SKIN: z
        .object({
          metadata: z.object({ model: z.literal('slim') }).optional(),
          url: z.string(),
        })
        .optional(),
    })
    .optional(),
});

export interface MinecraftPlayerProfile {
  readonly uuid: string;
  readonly username: string;
}

export interface MinecraftCapeTexture {
  readonly hash: string;
}

export interface MinecraftPlayerProfileWithSkin extends MinecraftPlayerProfile {
  readonly cape?: MinecraftCapeTexture;
  readonly texture?: MinecraftSkinTexture;
}

export interface MinecraftSkinTexture {
  readonly hash: string;
  readonly model: 'classic' | 'slim';
}

export interface MinecraftPlayerLookup {
  /** Skips the name cache, for decisions that must not follow a name to its previous holder. */
  findFreshProfileByName?(username: string): Promise<MinecraftPlayerProfile | undefined>;
  findProfileByName(username: string): Promise<MinecraftPlayerProfile | undefined>;
  findProfileById(uuid: string): Promise<MinecraftPlayerProfileWithSkin | undefined>;
}

export interface FreshMinecraftPlayerLookup {
  findFreshProfileById(uuid: string): Promise<MinecraftPlayerProfileWithSkin | undefined>;
}

export interface MojangLogger {
  warn(details: Record<string, unknown>, message: string): void;
}

export class MinecraftUnavailableError extends Error {
  public override readonly name = 'MinecraftUnavailableError';
}

export class MinecraftSignatureError extends Error {
  public override readonly name = 'MinecraftSignatureError';
}

export interface HttpMojangClientOptions {
  readonly cache: MinecraftCache;
  readonly fetch?: typeof globalThis.fetch;
  readonly freshTtlSeconds?: number;
  readonly keysTtlSeconds?: number;
  readonly logger?: MojangLogger;
  readonly notFoundTtlSeconds?: number;
  readonly profileByIdUrl?: string;
  readonly profileByNameUrl?: string;
  readonly profileKeysUrl?: string;
  readonly requestsPerMinute?: number;
  readonly staleTtlSeconds?: number;
  readonly timeoutMs?: number;
}

export class HttpMojangClient implements MinecraftPlayerLookup, FreshMinecraftPlayerLookup {
  private readonly cache: MinecraftCache;
  private readonly fetchImplementation: typeof globalThis.fetch;
  private readonly freshTtlMs: number;
  private readonly keysTtlSeconds: number;
  private readonly logger: MojangLogger | undefined;
  private readonly notFoundTtlSeconds: number;
  private readonly profileByIdUrl: string;
  private readonly profileByNameUrl: string;
  private readonly profileKeysUrl: string;
  private readonly staleTtlSeconds: number;
  private readonly timeoutMs: number;

  public constructor(options: HttpMojangClientOptions) {
    this.cache = options.cache;
    this.fetchImplementation = createPublicFetch(options.fetch ?? globalThis.fetch, {
      ...(options.requestsPerMinute === undefined
        ? {}
        : { requestsPerMinute: options.requestsPerMinute }),
    });
    this.freshTtlMs = (options.freshTtlSeconds ?? 60 * 60) * 1_000;
    this.keysTtlSeconds = options.keysTtlSeconds ?? 60 * 60;
    this.logger = options.logger;
    this.notFoundTtlSeconds = options.notFoundTtlSeconds ?? 60;
    this.profileByIdUrl = options.profileByIdUrl ?? PROFILE_BY_ID_URL;
    this.profileByNameUrl = options.profileByNameUrl ?? PROFILE_BY_NAME_URL;
    this.profileKeysUrl = options.profileKeysUrl ?? PROFILE_KEYS_URL;
    this.staleTtlSeconds = options.staleTtlSeconds ?? 24 * 60 * 60;
    this.timeoutMs = options.timeoutMs ?? 4_000;
  }

  public async findProfileByName(username: string): Promise<MinecraftPlayerProfile | undefined> {
    const normalized = username.trim();
    if (!PLAYER_NAME_PATTERN.test(normalized)) {
      return undefined;
    }

    const key = `profile-by-name:${normalized.toLowerCase()}`;
    const cached = await this.cache.read(key);
    // A null value is the negative-lookup marker, bounded by its short TTL.
    if (cached?.value === null) {
      return undefined;
    }
    const fresh = this.readFreshProfile(cached);
    if (fresh !== undefined) {
      return fresh;
    }

    try {
      const payload = await this.fetchJson(
        `${this.profileByNameUrl}${encodeURIComponent(normalized)}`,
      );
      if (payload === undefined) {
        await this.cache.write(key, null, this.notFoundTtlSeconds);
        return undefined;
      }
      const profile = profileFromNamePayload(payload);
      if (profile === undefined) {
        throw new MinecraftUnavailableError('Minecraft returned an unexpected profile payload');
      }
      await this.cache.write(key, profile, this.staleTtlSeconds);
      return profile;
    } catch (error: unknown) {
      return this.staleFallback(cached, error, 'profile-by-name');
    }
  }

  public async findFreshProfileByName(
    username: string,
  ): Promise<MinecraftPlayerProfile | undefined> {
    const normalized = username.trim();
    if (!PLAYER_NAME_PATTERN.test(normalized)) {
      return undefined;
    }
    const payload = await this.fetchJson(
      `${this.profileByNameUrl}${encodeURIComponent(normalized)}`,
      true,
    );
    return payload === undefined ? undefined : profileFromNamePayload(payload);
  }

  public async findProfileById(uuid: string): Promise<MinecraftPlayerProfileWithSkin | undefined> {
    const canonical = canonicalMinecraftUuid(uuid);
    if (canonical === undefined) {
      return undefined;
    }

    const key = `profile-by-id:${canonical}`;
    const cached = await this.cache.read(key);
    if (cached?.value === null) {
      return undefined;
    }
    const fresh = this.readFreshProfileWithSkin(cached);
    if (fresh !== undefined) {
      return fresh;
    }

    try {
      const payload = await this.fetchJson(
        `${this.profileByIdUrl}${stripMinecraftUuidDashes(canonical)}?unsigned=false`,
      );
      if (payload === undefined) {
        await this.cache.write(key, null, this.notFoundTtlSeconds);
        return undefined;
      }
      const profile = await this.profileFromSessionPayload(payload, canonical);
      await this.cache.write(key, profile, this.staleTtlSeconds);
      return profile;
    } catch (error: unknown) {
      return this.staleFallback(cached, error, 'profile-by-id');
    }
  }

  public async findFreshProfileById(
    uuid: string,
  ): Promise<MinecraftPlayerProfileWithSkin | undefined> {
    const canonical = canonicalMinecraftUuid(uuid);
    if (canonical === undefined) {
      return undefined;
    }

    const payload = await this.fetchJson(
      `${this.profileByIdUrl}${stripMinecraftUuidDashes(canonical)}?unsigned=false`,
      true,
    );
    if (payload === undefined) {
      return undefined;
    }
    const profile = await this.profileFromSessionPayload(payload, canonical);
    // Cached reads must not fall back to a name or skin older than this answer.
    // The cache is optional: losing it never fails a verification.
    await this.cache
      .write(`profile-by-id:${canonical}`, profile, this.staleTtlSeconds)
      .catch((error: unknown): void => {
        this.logger?.warn({ errorKind: errorKind(error) }, 'Minecraft profile was not cached');
      });
    return profile;
  }

  private async profileFromSessionPayload(
    payload: unknown,
    requestedUuid: string,
  ): Promise<MinecraftPlayerProfileWithSkin> {
    const parsed = sessionProfileSchema.safeParse(payload);
    if (!parsed.success) {
      throw new MinecraftUnavailableError('Minecraft returned an unexpected session payload');
    }
    const uuid = canonicalMinecraftUuid(parsed.data.id);
    if (uuid !== requestedUuid) {
      throw new MinecraftUnavailableError('Minecraft returned a different profile');
    }
    const textures = await this.readTextures(parsed.data.properties ?? [], requestedUuid);
    return {
      uuid,
      username: parsed.data.name,
      ...(textures.cape === undefined ? {} : { cape: textures.cape }),
      ...(textures.skin === undefined ? {} : { texture: textures.skin }),
    };
  }

  private async readTextures(
    properties: readonly z.infer<typeof texturePropertySchema>[],
    requestedUuid: string,
  ): Promise<{ readonly cape?: MinecraftCapeTexture; readonly skin?: MinecraftSkinTexture }> {
    const textures = properties.find(
      (property): boolean => property.name === 'textures' && property.signature !== undefined,
    );
    if (textures?.signature === undefined) {
      return {};
    }

    const keys = await this.readProfileKeys();
    const signedValue = Buffer.from(textures.value, 'utf8');
    const signature = Buffer.from(textures.signature, 'base64');
    const verified = keys.some((key): boolean => {
      try {
        return verify('RSA-SHA1', signedValue, key, signature);
      } catch {
        return false;
      }
    });
    if (!verified) {
      throw new MinecraftSignatureError('Minecraft texture signature could not be verified');
    }
    // The signature covers the payload, so its profile id must match as well.
    const signedFor = signedProfileId(textures.value);
    if (signedFor !== undefined && signedFor !== requestedUuid) {
      throw new MinecraftSignatureError('Minecraft texture signature belongs to another profile');
    }

    const skin = textureFromValue(textures.value);
    const cape = capeFromValue(textures.value);
    return {
      ...(cape === undefined ? {} : { cape }),
      ...(skin === undefined ? {} : { skin }),
    };
  }

  private async readProfileKeys(): Promise<readonly KeyObject[]> {
    const key = 'profile-keys';
    const cached = await this.cache.read(key);
    const fresh = this.keysFromCache(cached);
    if (fresh !== undefined) {
      return fresh;
    }

    try {
      const payload = await this.fetchJson(this.profileKeysUrl);
      const parsed = profileKeysSchema.safeParse(payload);
      if (!parsed.success) {
        throw new MinecraftUnavailableError('Minecraft returned unexpected profile keys');
      }
      const keys = readableKeys(parsed.data);
      if (keys.length === 0) {
        throw new MinecraftUnavailableError('Minecraft returned no usable profile keys');
      }
      await this.cache.write(key, parsed.data, this.keysTtlSeconds);
      return keys;
    } catch (error: unknown) {
      if (cached !== undefined) {
        const stale = this.keysFromCache(cached, true);
        if (stale !== undefined) {
          this.logger?.warn({ errorKind: errorKind(error) }, 'Using stale Minecraft profile keys');
          return stale;
        }
      }
      throw error;
    }
  }

  private keysFromCache(
    cached: CachedValue | undefined,
    includeStale = false,
  ): readonly KeyObject[] | undefined {
    if (cached === undefined || (!includeStale && !this.isFresh(cached))) {
      return undefined;
    }
    const parsed = profileKeysSchema.safeParse(cached.value);
    if (!parsed.success) {
      return undefined;
    }
    const keys = readableKeys(parsed.data);
    return keys.length === 0 ? undefined : keys;
  }

  private readFreshProfile(cached: CachedValue | undefined): MinecraftPlayerProfile | undefined {
    if (cached === undefined || !this.isFresh(cached)) {
      return undefined;
    }
    const parsed = cachedProfileSchema.safeParse(cached.value);
    return parsed.success ? { username: parsed.data.username, uuid: parsed.data.uuid } : undefined;
  }

  private readFreshProfileWithSkin(
    cached: CachedValue | undefined,
  ): MinecraftPlayerProfileWithSkin | undefined {
    if (cached === undefined || !this.isFresh(cached)) {
      return undefined;
    }
    const parsed = cachedProfileSchema.safeParse(cached.value);
    return parsed.success ? toProfileWithSkin(parsed.data) : undefined;
  }

  private staleFallback(
    cached: CachedValue | undefined,
    error: unknown,
    operation: string,
  ): MinecraftPlayerProfileWithSkin | undefined {
    if (cached !== undefined && cached.value !== null) {
      const parsed = cachedProfileSchema.safeParse(cached.value);
      if (parsed.success) {
        this.logger?.warn(
          { errorKind: errorKind(error), operation },
          'Using stale Minecraft profile',
        );
        return toProfileWithSkin(parsed.data);
      }
    }
    throw error;
  }

  private isFresh(cached: CachedValue): boolean {
    return Date.now() - cached.fetchedAt <= this.freshTtlMs;
  }

  private async fetchJson(url: string, requireFresh = false): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImplementation(url, {
        ...(requireFresh ? { cache: 'no-store' } : {}),
        headers: {
          accept: 'application/json',
          ...(requireFresh ? { 'cache-control': 'no-cache' } : {}),
          'user-agent': USER_AGENT,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error: unknown) {
      throw new MinecraftUnavailableError('Minecraft service is unreachable', { cause: error });
    }

    if (response.status === 204 || response.status === 404) {
      return undefined;
    }
    if (!response.ok) {
      throw new MinecraftUnavailableError(
        `Minecraft service returned HTTP ${response.status.toString()}`,
      );
    }
    try {
      return await response.json();
    } catch (error: unknown) {
      throw new MinecraftUnavailableError('Minecraft service returned invalid JSON', {
        cause: error,
      });
    }
  }
}

const cachedProfileSchema = z.object({
  cape: z.object({ hash: z.string() }).optional(),
  texture: z.object({ hash: z.string(), model: z.enum(['classic', 'slim']) }).optional(),
  textureHash: z.string().optional(),
  username: z.string(),
  uuid: z.string(),
});

type CachedProfile = z.infer<typeof cachedProfileSchema>;

function toProfileWithSkin(profile: CachedProfile): MinecraftPlayerProfileWithSkin {
  const texture: MinecraftSkinTexture | undefined =
    profile.texture ??
    (profile.textureHash === undefined
      ? undefined
      : { hash: profile.textureHash, model: 'classic' });
  return {
    username: profile.username,
    uuid: profile.uuid,
    ...(profile.cape === undefined ? {} : { cape: profile.cape }),
    ...(texture === undefined ? {} : { texture }),
  };
}

function profileFromNamePayload(payload: unknown): MinecraftPlayerProfile | undefined {
  const parsed = nameProfileSchema.safeParse(payload);
  if (!parsed.success) {
    return undefined;
  }
  const uuid = canonicalMinecraftUuid(parsed.data.id);
  return uuid === undefined ? undefined : { uuid, username: parsed.data.name };
}

// One malformed entry must not disable the valid keys beside it.
function readableKeys(payload: z.infer<typeof profileKeysSchema>): readonly KeyObject[] {
  return payload.profilePropertyKeys.flatMap((entry): KeyObject[] => {
    try {
      return [
        createPublicKey({
          format: 'der',
          key: Buffer.from(entry.publicKey, 'base64'),
          type: 'spki',
        }),
      ];
    } catch {
      return [];
    }
  });
}

function signedProfileId(value: string): string | undefined {
  const profileId = decodeTexturesPayload(value)?.profileId;
  return profileId === undefined ? undefined : canonicalMinecraftUuid(profileId);
}

function textureFromValue(value: string): MinecraftSkinTexture | undefined {
  const skin = decodeTexturesPayload(value)?.textures?.SKIN;
  if (skin === undefined) {
    return undefined;
  }
  const hash = textureHashFromUrl(skin.url);
  return hash === undefined
    ? undefined
    : { hash, model: skin.metadata?.model === 'slim' ? 'slim' : 'classic' };
}

function capeFromValue(value: string): MinecraftCapeTexture | undefined {
  const cape = decodeTexturesPayload(value)?.textures?.CAPE;
  if (cape === undefined) {
    return undefined;
  }
  const hash = textureHashFromUrl(cape.url);
  return hash === undefined ? undefined : { hash };
}

function decodeTexturesPayload(value: string): z.infer<typeof texturesPayloadSchema> | undefined {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(value, 'base64').toString('utf8'));
  } catch {
    return undefined;
  }
  const parsed = texturesPayloadSchema.safeParse(decoded);
  return parsed.success ? parsed.data : undefined;
}

function textureHashFromUrl(rawUrl: string): string | undefined {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return undefined;
  }
  if (
    // Signed payloads still carry the historical HTTP URL; only its identifier
    // is kept and HttpSkinStore always fetches over HTTPS.
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.hostname !== 'textures.minecraft.net' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== '' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    return undefined;
  }

  const pathMatch = /^\/texture\/([0-9a-f]{1,64})$/u.exec(url.pathname);
  const hash = pathMatch?.[1];
  return hash === undefined || !TEXTURE_HASH_PATTERN.test(hash) ? undefined : hash;
}

function errorKind(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}
