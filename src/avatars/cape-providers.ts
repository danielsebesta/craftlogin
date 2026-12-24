import { BoundedResponseError, readBoundedResponseBody } from '../mojang/bounded-body.js';
import { isBoundedTexturePng } from './skin-texture.js';
import type { SpecificCapeProvider } from './types.js';

const CRAFTLOGIN_USER_AGENT = 'CraftLogin/0.1 (+https://github.com/danielsebesta/craftlogin)';
const FETCH_TIMEOUT_MS = 3_000;
// OptiFine is cleartext HTTP and the rest are third-party, so reads stay
// bounded against hostile or broken providers.
const MAX_CAPE_BYTES = 256 * 1_024;

export class CapeProviderUnavailableError extends Error {
  public override readonly name = 'CapeProviderUnavailableError';
}

/**
 * Undefined means the provider has no usable cape, which callers remember for a while.
 * A failure that may pass throws instead, so an outage is never remembered as a miss.
 */
async function fetchCapeBytes(url: string, fetchFn: typeof fetch): Promise<Buffer | undefined> {
  const response = await fetchFn(url, {
    headers: { 'User-Agent': CRAFTLOGIN_USER_AGENT },
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (response.status === 429 || response.status >= 500) {
    throw new CapeProviderUnavailableError(
      `Cape provider returned HTTP ${response.status.toString()}`,
    );
  }
  if (!response.ok) {
    return undefined;
  }
  try {
    return await readBoundedResponseBody(response, MAX_CAPE_BYTES, 'Cape');
  } catch (error: unknown) {
    if (error instanceof BoundedResponseError) {
      return undefined;
    }
    throw error;
  }
}

async function fetchCapePng(url: string, fetchFn: typeof fetch): Promise<Buffer | undefined> {
  const body = await fetchCapeBytes(url, fetchFn);
  return body !== undefined && isBoundedTexturePng(body) ? body : undefined;
}

export async function fetchOptifineCape(
  username: string,
  fetchFn: typeof fetch = fetch,
): Promise<Buffer | undefined> {
  const sanitized = username.trim();
  if (sanitized.length < 2 || sanitized.length > 16) {
    return undefined;
  }
  return await fetchCapePng(
    `http://s.optifine.net/capes/${encodeURIComponent(sanitized)}.png`,
    fetchFn,
  );
}

export async function fetchLabymodCape(
  canonicalUuid: string,
  fetchFn: typeof fetch = fetch,
): Promise<Buffer | undefined> {
  return await fetchCapePng(
    `https://dl.labymod.net/capes/${encodeURIComponent(canonicalUuid)}`,
    fetchFn,
  );
}

export async function fetchMinecraftcapesCape(
  undashedUuid: string,
  fetchFn: typeof fetch = fetch,
): Promise<Buffer | undefined> {
  return await fetchCapePng(
    `https://api.minecraftcapes.net/profile/${encodeURIComponent(undashedUuid)}/cape`,
    fetchFn,
  );
}

export async function fetch5zigCape(
  canonicalUuid: string,
  fetchFn: typeof fetch = fetch,
): Promise<Buffer | undefined> {
  const body = await fetchCapeBytes(
    `https://textures.5zigreborn.eu/profile/${encodeURIComponent(canonicalUuid)}`,
    fetchFn,
  );
  const encoded = body === undefined ? undefined : read5zigPayload(body);
  if (encoded === undefined) {
    return undefined;
  }
  const buffer = Buffer.from(encoded, 'base64');
  return buffer.length <= MAX_CAPE_BYTES && isBoundedTexturePng(buffer) ? buffer : undefined;
}

function read5zigPayload(body: Buffer): string | undefined {
  let json: unknown;
  try {
    json = JSON.parse(body.toString('utf8'));
  } catch {
    return undefined;
  }
  const data = isRecord(json) ? json['d'] : undefined;
  return typeof data === 'string' ? data : undefined;
}

export async function fetchSkinmcCape(
  canonicalUuid: string,
  fetchFn: typeof fetch = fetch,
): Promise<Buffer | undefined> {
  return await fetchCapePng(
    `https://skinmc.net/api/v1/skinmcCape/${encodeURIComponent(canonicalUuid)}`,
    fetchFn,
  );
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface PlayerIdentityForCapes {
  readonly canonicalUuid: string;
  readonly undashedUuid: string;
  readonly username: string;
}

export async function fetchThirdPartyCape(
  provider: Exclude<SpecificCapeProvider, 'mojang'>,
  identity: PlayerIdentityForCapes,
  fetchFn: typeof fetch = fetch,
): Promise<Buffer | undefined> {
  switch (provider) {
    case 'optifine':
      return await fetchOptifineCape(identity.username, fetchFn);
    case 'labymod':
      return await fetchLabymodCape(identity.canonicalUuid, fetchFn);
    case 'minecraftcapes':
      return await fetchMinecraftcapesCape(identity.undashedUuid, fetchFn);
    case '5zig':
      return await fetch5zigCape(identity.canonicalUuid, fetchFn);
    case 'skinmc':
      return await fetchSkinmcCape(identity.canonicalUuid, fetchFn);
  }
}
