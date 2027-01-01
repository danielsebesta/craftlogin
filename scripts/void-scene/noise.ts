/** A fixed pseudo-random value from 0 to 1 per cell, so every run builds the same world. */
export function hash(x: number, y: number, z: number, seed: number): number {
  let value =
    Math.imul(x + 101, 374761393) ^
    Math.imul(y + 57, 668265263) ^
    Math.imul(z + 211, 1440662683) ^
    Math.imul(seed + 7, 974634777);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  value = Math.imul(value ^ (value >>> 15), 2246822519);
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
}

export function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** Smooth noise: the hashes of the eight cells around a point, blended. */
export function smoothNoise(x: number, y: number, z: number, seed: number): number {
  const cell = [x, y, z].map(Math.floor);
  const [cx = 0, cy = 0, cz = 0] = cell;
  const ease = (share: number): number => share * share * (3 - 2 * share);
  const [fx, fy, fz] = [ease(x - cx), ease(y - cy), ease(z - cz)] as const;
  const row = (dy: number, dz: number): number =>
    mix(hash(cx, cy + dy, cz + dz, seed), hash(cx + 1, cy + dy, cz + dz, seed), fx);
  return mix(mix(row(0, 0), row(1, 0), fy), mix(row(0, 1), row(1, 1), fy), fz);
}
