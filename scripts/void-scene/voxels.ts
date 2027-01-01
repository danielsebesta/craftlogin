/** Voxels per block. A voxel is one pixel of a texture and of a skin. */
export const BLOCK = 16;
export const SIZE = { x: 11 * BLOCK, y: 17 * BLOCK, z: 11 * BLOCK } as const;

/** How a color gives light. `portal` and `lamp` are light sources, `gem` only glows by itself. */
export type Glow = 'gem' | 'lamp' | 'none' | 'portal';

export interface PaletteColor {
  readonly glow: Glow;
  /** Linear light, not the values of the hex color. */
  readonly rgb: readonly [number, number, number];
}

export type Ramp = readonly number[];

export function cellIndex(x: number, y: number, z: number): number {
  return x + SIZE.x * (z + SIZE.z * y);
}

export function isInside(x: number, y: number, z: number): boolean {
  return x >= 0 && y >= 0 && z >= 0 && x < SIZE.x && y < SIZE.y && z < SIZE.z;
}

/** The voxels hold palette numbers in shared memory, so the light workers read them in place. */
export class VoxelWorld {
  public readonly cells = new Uint8Array(new SharedArrayBuffer(SIZE.x * SIZE.y * SIZE.z));
  public readonly palette: PaletteColor[] = [{ glow: 'none', rgb: [0, 0, 0] }];
  private readonly numbers = new Map<string, number>();

  public color(hex: string, glow: Glow = 'none'): number {
    const key = `${hex}-${glow}`;
    const known = this.numbers.get(key);
    if (known !== undefined) {
      return known;
    }
    if (this.palette.length > 255) {
      throw new Error('The palette has room for 255 colors');
    }
    const channel = (start: number): number =>
      (Number.parseInt(hex.slice(start, start + 2), 16) / 255) ** 2.2;
    this.palette.push({ glow, rgb: [channel(0), channel(2), channel(4)] });
    this.numbers.set(key, this.palette.length - 1);
    return this.palette.length - 1;
  }

  /** Shades of one material from dark to light. */
  public ramp(hexes: readonly string[], glow: Glow = 'none'): Ramp {
    return hexes.map((hex): number => this.color(hex, glow));
  }

  public get(x: number, y: number, z: number): number {
    return isInside(x, y, z) ? (this.cells[cellIndex(x, y, z)] ?? 0) : 0;
  }

  public set(x: number, y: number, z: number, color: number): void {
    if (isInside(x, y, z)) {
      this.cells[cellIndex(x, y, z)] = color;
    }
  }
}

/** The shade of a ramp at a level from 0 to 1. */
export function shade(ramp: Ramp, level: number): number {
  const index = Math.floor(level * ramp.length);
  return ramp[Math.max(0, Math.min(ramp.length - 1, index))] ?? 0;
}
