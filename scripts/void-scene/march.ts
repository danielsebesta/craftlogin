import { cellIndex, isInside, SIZE, type VoxelWorld } from './voxels.js';

/** The sides of a voxel, in the order of their numbers in a face ID. */
export const NORMALS = [
  [-1, 0, 0],
  [1, 0, 0],
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
] as const;

const FARTHEST = 24;

/**
 * For every empty voxel, how many steps in any direction stay empty. A ray crosses that cube at
 * once. Two passes over the neighbours that come before and after a voxel are enough.
 */
export function measureSpace(cells: Uint8Array): Uint8Array {
  const space = new Uint8Array(new SharedArrayBuffer(cells.length));
  for (let index = 0; index < cells.length; index += 1) {
    space[index] = cells[index] === 0 ? FARTHEST : 0;
  }
  const before: (readonly [number, number, number])[] = [];
  for (let y = -1; y <= 0; y += 1) {
    for (let z = -1; z <= 1; z += 1) {
      for (let x = -1; x <= 1; x += 1) {
        if (y < 0 || z < 0 || (z === 0 && x < 0)) {
          before.push([x, y, z]);
        }
      }
    }
  }
  const relax = (x: number, y: number, z: number, direction: 1 | -1): void => {
    const index = cellIndex(x, y, z);
    let nearest = space[index] ?? 0;
    for (const [dx, dy, dz] of nearest === 0 ? [] : before) {
      const at = [x + dx * direction, y + dy * direction, z + dz * direction] as const;
      if (isInside(...at)) {
        nearest = Math.min(nearest, (space[cellIndex(...at)] ?? 0) + 1);
      }
    }
    space[index] = nearest;
  };
  for (let y = 0; y < SIZE.y; y += 1) {
    for (let z = 0; z < SIZE.z; z += 1) {
      for (let x = 0; x < SIZE.x; x += 1) {
        relax(x, y, z, 1);
      }
    }
  }
  for (let y = SIZE.y - 1; y >= 0; y -= 1) {
    for (let z = SIZE.z - 1; z >= 0; z -= 1) {
      for (let x = SIZE.x - 1; x >= 0; x -= 1) {
        relax(x, y, z, -1);
      }
    }
  }
  return space;
}

/** Follows rays through the world. The last hit stays readable until the next ray. */
export class RayMarcher {
  /** The side that was hit, or -1 when the ray began inside a voxel. */
  public side = -1;
  public cell = 0;
  public distance = 0;

  public constructor(
    private readonly cells: VoxelWorld['cells'],
    private readonly space: Uint8Array,
  ) {}

  /** The palette number of the first voxel on the way, or 0 for none within `limit`. */
  public cast(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    limit = Number.POSITIVE_INFINITY,
  ): number {
    const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
    const sideX = dx > 0 ? 0 : 1;
    const sideY = dy > 0 ? 2 : 3;
    const sideZ = dz > 0 ? 4 : 5;
    const nearX = ((dx > 0 ? 0 : SIZE.x) - ox) * ix;
    const nearY = ((dy > 0 ? 0 : SIZE.y) - oy) * iy;
    const nearZ = ((dz > 0 ? 0 : SIZE.z) - oz) * iz;
    const enter = Math.max(nearX, nearY, nearZ);
    const leave = Math.min(
      ((dx > 0 ? SIZE.x : 0) - ox) * ix,
      ((dy > 0 ? SIZE.y : 0) - oy) * iy,
      ((dz > 0 ? SIZE.z : 0) - oz) * iz,
    );
    if (leave <= Math.max(0, enter)) {
      return 0;
    }
    let at = 0;
    this.side = -1;
    if (enter > 0) {
      this.side = enter === nearX ? sideX : enter === nearY ? sideY : sideZ;
      at = enter + 1e-4;
    }
    while (at <= limit) {
      const x = Math.floor(ox + dx * at);
      const y = Math.floor(oy + dy * at);
      const z = Math.floor(oz + dz * at);
      if (!isInside(x, y, z)) {
        return 0;
      }
      const cell = cellIndex(x, y, z);
      const space = this.space[cell] ?? 0;
      if (space === 0) {
        this.cell = cell;
        this.distance = at;
        return this.cells[cell] ?? 0;
      }
      const nextX = ((dx > 0 ? x + space : x - space + 1) - ox) * ix;
      const nextY = ((dy > 0 ? y + space : y - space + 1) - oy) * iy;
      const nextZ = ((dz > 0 ? z + space : z - space + 1) - oz) * iz;
      if (nextX < nextY && nextX < nextZ) {
        at = nextX;
        this.side = sideX;
      } else if (nextY < nextZ) {
        at = nextY;
        this.side = sideY;
      } else {
        at = nextZ;
        this.side = sideZ;
      }
      at += 1e-4;
    }
    return 0;
  }
}
