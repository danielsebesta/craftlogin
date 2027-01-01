import { createCanvas, type Image } from '@napi-rs/canvas';

import { hash, mix, smoothNoise } from './noise.js';
import { OPENING, PORTAL_SHADES, portalShade } from './portal.js';
import { BLOCK, shade, SIZE, VoxelWorld, type Ramp } from './voxels.js';

type Point = readonly [x: number, y: number, z: number];

export interface PortalPlane {
  readonly left: number;
  readonly bottom: number;
  readonly z: number;
}

export interface VoidWorld {
  readonly lamps: readonly Point[];
  readonly portal: PortalPlane;
  readonly voxels: VoxelWorld;
}

/** The first layer of voxels above the meadow. */
const GROUND = 8 * BLOCK;
const BLOCKS = SIZE.x / BLOCK;
const CENTER = BLOCKS / 2;
const RADIUS = 5.1;
const POOL = { depth: 7, x: 141, z: 104 } as const;
const TREE = { x: 153, y: GROUND + BLOCK, z: 42 } as const;
const FRAME = { left: 56, z: 36 } as const;
/** The portal stands on a step of this height. */
const STEP = 4;
const TERRACES: ReadonlySet<string> = new Set([
  ...['1,2', '2,1', '1,3', '3,1', '2,2'],
  ...['9,2', '8,1', '9,3', '8,2', '7,1'],
]);

type RampName =
  | 'dirt'
  | 'gem'
  | 'grass'
  | 'iron'
  | 'lamp'
  | 'leaf'
  | 'log'
  | 'obsidian'
  | 'path'
  | 'petals'
  | 'plank'
  | 'portal'
  | 'slate'
  | 'stone'
  | 'water';

type Materials = Readonly<Record<RampName, Ramp>> & { readonly pollen: number };

function createMaterials(world: VoxelWorld): Materials {
  return {
    dirt: world.ramp(['5a3d2b', '6b4a34', '7a563d', '8a6448', '9a7356']),
    gem: world.ramp(['12a873', '28cf92', '7ff0c4'], 'gem'),
    grass: world.ramp(['3f7a34', '4c8c3c', '5a9c45', '6bae50', '82c261']),
    iron: world.ramp(['23262b', '2e3238', '3b4047', '4a5058', '5a616a']),
    lamp: world.ramp(['ff9d3c', 'ffc162', 'ffe3a0'], 'lamp'),
    leaf: world.ramp(['d9779d', 'e58fb0', 'eea6c1', 'f5bdd1', 'fbd6e2']),
    log: world.ramp(['3a2a20', '493529', '574032', '664c3c', '755947']),
    obsidian: world.ramp(['1d1a2b', '272338', '322d47', '3f3957', '514a6d']),
    path: world.ramp(['8f8877', '9d9684', 'aba492', 'bab3a1', 'c9c3b2']),
    petals: world.ramp(['f2e6a0', 'e9eef5', '8fb7ff', 'eea6c1']),
    plank: world.ramp(['5c4327', '6e5130', '80603a', '927046', 'a48154']),
    pollen: world.color('f5c542'),
    portal: world.ramp(PORTAL_SHADES, 'portal'),
    slate: world.ramp(['3c4049', '464b55', '515761', '5d646e', '6a717c']),
    stone: world.ramp(['5c6168', '696f76', '767c84', '848b93', '949ba3']),
    water: world.ramp(['2c6fa8', '347cb6', '3f8bc4', '55a0d4', '8cc9ea']),
  };
}

class VoidBuilder {
  public readonly lamps: Point[] = [];
  public readonly voxels = new VoxelWorld();
  private readonly materials = createMaterials(this.voxels);

  public build(skin: Image): VoidWorld {
    this.addIsland();
    this.wearEdges();
    this.addPath();
    const portal = this.addPortal();
    this.addTree();
    this.addPool();
    for (const [x, z] of [
      [62, 84],
      [66, 142],
      [118, 150],
    ] as const) {
      this.addLamp(x, z);
    }
    this.addMeadow();
    this.addRoots();
    this.addIslet(14, 52, 150, 9);
    this.addIslet(160, 30, 30, 8);
    this.addIslet(26, 84, 166, 6);
    this.addPlayer(skin, 91, 112);
    return { lamps: this.lamps, portal, voxels: this.voxels };
  }

  private soil(x: number, y: number, z: number): number {
    const level = 0.5 * hash(x >> 1, y >> 1, z >> 1, 21) + 0.5 * hash(x, y, z, 22);
    return shade(this.materials.dirt, level);
  }

  private rock(ramp: Ramp, x: number, y: number, z: number): number {
    const layers = smoothNoise(x / 5, y / 2.2, z / 5, 31);
    return shade(ramp, 0.15 + 0.5 * layers + 0.35 * hash(x >> 1, y, z >> 1, 32));
  }

  private addIsland(): void {
    for (let blockX = 0; blockX < BLOCKS; blockX += 1) {
      for (let blockZ = 0; blockZ < BLOCKS; blockZ += 1) {
        const dx = blockX + 0.5 - CENTER;
        const dz = blockZ + 0.5 - CENTER;
        const angle = Math.atan2(dz, dx);
        const coast = smoothNoise(Math.cos(angle) * 2 + 9, 0, Math.sin(angle) * 2 + 9, 5);
        const distance = Math.hypot(dx, dz) / (RADIUS * (0.9 + 0.2 * coast));
        if (distance > 1) {
          continue;
        }
        const top = TERRACES.has(`${blockX.toString()},${blockZ.toString()}`) ? 1 : 0;
        const uneven = (hash(blockX, 0, blockZ, 9) - 0.5) * 1.5;
        const depth = Math.max(2, Math.round(1.6 + (1 - distance ** 1.3) * 5.6 + uneven));
        for (let blockY = top - 1; blockY >= -depth; blockY -= 1) {
          this.addGroundBlock(blockX, blockY, blockZ, top - 1 - blockY);
        }
      }
    }
  }

  private addGroundBlock(blockX: number, blockY: number, blockZ: number, below: number): void {
    const { gem, grass, slate, stone } = this.materials;
    const isSoil = below <= 1 || (below === 2 && hash(blockX, blockY, blockZ, 3) < 0.45);
    const hasGems = !isSoil && hash(blockX, blockY, blockZ, 77) < 0.2;
    for (let y = 0; y < BLOCK; y += 1) {
      for (let z = 0; z < BLOCK; z += 1) {
        for (let x = 0; x < BLOCK; x += 1) {
          const at = [blockX * BLOCK + x, GROUND + blockY * BLOCK + y, blockZ * BLOCK + z] as const;
          const [ax, ay, az] = at;
          let color = isSoil ? this.soil(...at) : this.rock(blockY < -3 ? slate : stone, ...at);
          if (below === 0 && BLOCK - 1 - y < 3 + Math.floor(hash(ax, 1, az, 11) * 4)) {
            const patch = 0.5 * smoothNoise(ax / 9, 0, az / 9, 13);
            color = shade(grass, 0.25 + patch + 0.35 * (hash(ax, ay, az, 12) - 0.4));
          }
          const vein = hasGems ? smoothNoise(ax / 2.6, ay / 2.6, az / 2.6, 41) : 0;
          if (vein > 0.72) {
            color = gem[Math.floor((vein - 0.72) * 14) % gem.length] ?? color;
          }
          this.voxels.set(ax, ay, az, color);
        }
      }
    }
  }

  /** Breaks single voxels out of the edges below the meadow, so no block looks machine-made. */
  private wearEdges(): void {
    const { voxels } = this;
    const worn: Point[] = [];
    for (let y = 0; y < GROUND - 8; y += 1) {
      for (let z = 0; z < SIZE.z; z += 1) {
        for (let x = 0; x < SIZE.x; x += 1) {
          if (voxels.get(x, y, z) === 0 || voxels.get(x, y + 1, z) === 0) {
            continue;
          }
          const open = [
            voxels.get(x - 1, y, z),
            voxels.get(x + 1, y, z),
            voxels.get(x, y, z - 1),
            voxels.get(x, y, z + 1),
            voxels.get(x, y - 1, z),
          ].filter((neighbour): boolean => neighbour === 0).length;
          if (open >= 2 && hash(x >> 1, y >> 1, z >> 1, 50) < 0.5) {
            worn.push([x, y, z]);
          }
        }
      }
    }
    for (const at of worn) {
      voxels.set(...at, 0);
    }
  }

  private addPath(): void {
    const { dirt, path } = this.materials;
    for (let z = 52; z < 10.6 * BLOCK; z += 1) {
      const row = Math.floor(z / 8);
      for (let x = 0; x < SIZE.x; x += 1) {
        const middle = 88 + Math.sin(z / 17) * 5;
        const width = 13 + 4 * smoothNoise(x / 6, 0, z / 6, 61);
        const shifted = x + (row & 1) * 6;
        const slab = Math.floor(shifted / 12);
        const isMeadow =
          this.voxels.get(x, GROUND - 1, z) > 0 && this.voxels.get(x, GROUND, z) === 0;
        if (Math.abs(x - middle) > width || !isMeadow || hash(slab, row, 0, 62) < 0.12) {
          continue;
        }
        const isJoint = z % 8 === 0 || shifted % 12 === 0;
        const level = 0.15 + 0.5 * hash(slab, 0, row, 63) + 0.35 * hash(x, 0, z, 64);
        this.voxels.set(x, GROUND - 1, z, isJoint ? shade(dirt, 0.2) : shade(path, level));
      }
    }
  }

  private addPortal(): PortalPlane {
    const { portal, stone } = this.materials;
    for (let z = FRAME.z - 6; z < FRAME.z + 24; z += 1) {
      for (let x = FRAME.left - 8; x < FRAME.left + 4 * BLOCK + 8; x += 1) {
        for (let y = 0; y < STEP; y += 1) {
          const slab = 0.6 * hash(x >> 3, y >> 2, z >> 3, 71);
          this.voxels.set(x, GROUND + y, z, shade(stone, 0.2 + slab + 0.2 * hash(x, y, z, 72)));
        }
      }
    }
    for (let blockY = 0; blockY < 5; blockY += 1) {
      for (let blockX = 0; blockX < 4; blockX += 1) {
        if (blockY % 4 === 0 || blockX % 3 === 0) {
          this.addFrameBlock(blockX, blockY);
        }
      }
    }
    const plane = {
      bottom: GROUND + STEP + BLOCK,
      left: FRAME.left + BLOCK,
      z: FRAME.z + BLOCK / 2,
    };
    for (let y = 0; y < OPENING.height; y += 1) {
      for (let x = 0; x < OPENING.width; x += 1) {
        const color = portal[portalShade(x, OPENING.height - 1 - y, 0)] ?? 0;
        this.voxels.set(plane.left + x, plane.bottom + y, plane.z, color);
      }
    }
    return plane;
  }

  /** A block of the frame with broken edges. Every block but the corners carries a sign. */
  private addFrameBlock(blockX: number, blockY: number): void {
    const { gem, obsidian } = this.materials;
    const isCorner = blockY % 4 === 0 && blockX % 3 === 0;
    const toEdge = (at: number): number => Math.min(at, BLOCK - 1 - at);
    for (let y = 0; y < BLOCK; y += 1) {
      for (let x = 0; x < BLOCK; x += 1) {
        for (let z = 0; z < BLOCK; z += 1) {
          const edges = [x, y, z].filter((at): boolean => toEdge(at) === 0).length;
          if (edges >= 2) {
            continue;
          }
          const clump = hash(x >> 1, (y >> 1) + blockY * 9, (z >> 1) + blockX * 9, 81);
          const single = hash(x + blockX * BLOCK, y + blockY * BLOCK, z, 82);
          const level = 0.1 + 0.35 * clump + 0.35 * single + edges * 0.28;
          let color = shade(obsidian, level);
          if (toEdge(z) === 0) {
            const distance = Math.abs(x - 7.5) + Math.abs(y - 7.5);
            if (isCorner && toEdge(x) > 3 && toEdge(y) > 3) {
              color = shade(obsidian, 0.9);
            } else if (!isCorner && distance > 3.5 && distance < 5.2) {
              color = gem[1] ?? color;
            } else if (!isCorner && distance < 1.2) {
              color = gem[2] ?? color;
            }
          }
          this.voxels.set(
            FRAME.left + blockX * BLOCK + x,
            GROUND + STEP + blockY * BLOCK + y,
            FRAME.z + z,
            color,
          );
        }
      }
    }
  }

  private addTree(): void {
    const { x, y, z } = TREE;
    this.addLimb([x, y - 4, z], [x - 1, y + 40, z + 2], 5, 4);
    this.addLimb([x - 1, y + 34, z + 2], [x - 16, y + 54, z + 10], 3.4, 2);
    this.addLimb([x - 1, y + 36, z + 2], [x + 12, y + 56, z - 6], 3.4, 2);
    this.addLimb([x, y, z + 4], [x + 3, y - 2, z + 12], 2.4, 1);
    this.addLimb([x - 4, y, z], [x - 11, y - 2, z + 3], 2.4, 1);
    this.addCrown([x + 2, y + 62, z], [25, 15, 24], 111);
    this.addCrown([x - 12, y + 52, z + 14], [16, 10, 16], 121);
    this.addCrown([x + 15, y + 50, z + 14], [16, 10, 16], 131);
    this.addCrown([x - 2, y + 76, z - 2], [16, 10, 16], 141);
  }

  private addLimb(from: Point, to: Point, thick: number, thin: number): void {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]));
    for (let step = 0; step <= steps; step += 1) {
      const share = step / steps;
      const radius = mix(thick, thin, share);
      const reach = Math.ceil(radius);
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -reach; dz <= radius; dz += 1) {
          for (let dx = -reach; dx <= radius; dx += 1) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) > radius) {
              continue;
            }
            const x = Math.round(mix(from[0], to[0], share) + dx);
            const y = Math.round(mix(from[1], to[1], share) + dy);
            const z = Math.round(mix(from[2], to[2], share) + dz);
            const level = 0.15 + 0.5 * hash(x, y >> 3, z, 101) + 0.3 * hash(x, y, z, 102);
            this.voxels.set(x, y, z, shade(this.materials.log, level));
          }
        }
      }
    }
  }

  private addCrown(center: Point, radii: Point, seed: number): void {
    const [rx, ry, rz] = radii;
    for (let dy = -ry - 3; dy <= ry + 3; dy += 1) {
      for (let dz = -rz - 3; dz <= rz + 3; dz += 1) {
        for (let dx = -rx - 3; dx <= rx + 3; dx += 1) {
          const [x, y, z] = [center[0] + dx, center[1] + dy, center[2] + dz] as const;
          const distance = Math.hypot(dx / rx, dy / ry, dz / rz);
          const ragged = (smoothNoise(x / 5, y / 5, z / 5, seed) - 0.5) * 0.55;
          const isGap = distance > 0.6 && hash(x >> 1, y >> 1, z >> 1, seed + 1) < 0.3;
          if (distance + ragged > 1 || isGap || this.voxels.get(x, y, z) > 0) {
            continue;
          }
          const clump = 0.5 * (hash(x >> 1, y >> 1, z >> 1, seed + 2) - 0.25);
          this.voxels.set(x, y, z, shade(this.materials.leaf, 0.3 + 0.35 * (dy / ry) + clump));
        }
      }
    }
  }

  private addPool(): void {
    const { voxels } = this;
    const { water } = this.materials;
    let edge = SIZE.x - 1;
    while (edge > 0 && voxels.get(edge, GROUND - 4, POOL.z) === 0) {
      edge -= 1;
    }
    for (let z = 70; z < 140; z += 1) {
      for (let x = 105; x <= edge; x += 1) {
        const isSpout = x > POOL.x && Math.abs(z - POOL.z) < 8;
        const shore = 0.25 * (smoothNoise(x / 7, 0, z / 7, 151) - 0.5);
        const isPool = Math.hypot((x - POOL.x) / 21, (z - POOL.z) / 17) + shore < 1;
        // The shore stays whole where the pool comes close to the rim of the island.
        const hasShore =
          voxels.get(x + 5, GROUND - 4, z) > 0 && voxels.get(x, GROUND - 4, z + 5) > 0;
        if (voxels.get(x, GROUND - 1, z) === 0 || !(isSpout || (isPool && hasShore))) {
          continue;
        }
        const ripple = 0.45 * smoothNoise(x / 6, 0, z / 3, 153) + 0.2 * hash(x, 0, z, 154);
        for (let y = GROUND - POOL.depth; y < GROUND; y += 1) {
          voxels.set(x, y, z, y < GROUND - 2 ? shade(water, 0.25 + ripple) : 0);
        }
      }
    }
    for (let y = GROUND - 4; y > 26; y -= 1) {
      const fall = GROUND - 4 - y;
      const x = Math.round(edge + Math.min(5, Math.sqrt(fall) * 1.1));
      const half = 7.5 - fall * 0.02;
      for (let z = Math.round(POOL.z - half); z <= POOL.z + half; z += 1) {
        // The water breaks up into strands on its way down.
        if (fall > 45 && hash(0, y >> 3, z >> 1, 161) < (fall - 45) / 75) {
          continue;
        }
        const strand = hash(0, (y + Math.floor(hash(z, 0, 0, 163) * 16)) >> 3, z, 162);
        const color = shade(water, 0.3 + 0.75 * strand * (0.6 + fall / 200));
        voxels.set(x, y, z, color);
        voxels.set(x + 1, y, z, color);
      }
    }
  }

  private addLamp(x: number, z: number): void {
    const { iron, lamp, plank } = this.materials;
    const height = 19;
    for (let y = 0; y < height; y += 1) {
      for (let dz = 0; dz < 4; dz += 1) {
        for (let dx = 0; dx < 4; dx += 1) {
          const level = 0.15 + 0.6 * hash(x + dx, (GROUND + y) >> 2, z + dz, 181);
          this.voxels.set(x + dx, GROUND + y, z + dz, shade(plank, level));
        }
      }
    }
    const [left, bottom, front] = [x - 1, GROUND + height, z - 1] as const;
    for (let dy = 0; dy < 10; dy += 1) {
      for (let dz = 0; dz < 7; dz += 1) {
        for (let dx = 0; dx < 7; dx += 1) {
          const isPost = dx % 6 === 0 && dz % 6 === 0;
          const isKnob = dy === 9;
          if (isKnob && (Math.abs(dx - 3) > 1 || Math.abs(dz - 3) > 1)) {
            continue;
          }
          const isIron = isPost || isKnob || dy % 8 === 0;
          const color = isIron
            ? shade(iron, 0.5 + 0.4 * hash(dx, dy, dz, 171))
            : lamp[dy > 2 && dy < 6 ? 2 : 1];
          this.voxels.set(left + dx, bottom + dy, front + dz, color ?? 0);
        }
      }
    }
    this.lamps.push([left + 3.5, bottom + 4.5, front + 3.5]);
  }

  private addMeadow(): void {
    const { grass, leaf, petals, pollen } = this.materials;
    for (let z = 0; z < SIZE.z; z += 1) {
      for (let x = 0; x < SIZE.x; x += 1) {
        let y = GROUND + BLOCK;
        while (y >= GROUND - 1 && this.voxels.get(x, y, z) === 0) {
          y -= 1;
        }
        const isCovered = this.voxels.get(x, y + 1, z) > 0;
        if (isCovered || !grass.includes(this.voxels.get(x, y, z))) {
          continue;
        }
        const growth = smoothNoise(x / 10, 0, z / 10, 191);
        const chance = hash(x, 0, z, 192);
        if (chance < 0.1 + growth * 0.16) {
          const height = 1 + Math.floor(hash(x, 1, z, 193) * (2 + growth * 4));
          for (let blade = 1; blade <= height; blade += 1) {
            this.voxels.set(x, y + blade, z, shade(grass, 0.45 + blade * 0.13));
          }
        } else if (chance > 0.993) {
          const petal = petals[Math.floor(hash(x, 2, z, 194) * petals.length)] ?? 0;
          for (let stem = 1; stem < 4; stem += 1) {
            this.voxels.set(x, y + stem, z, shade(grass, 0.5));
          }
          for (const [dx, dz] of [
            [0, 0],
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            this.voxels.set(x + dx, y + 4, z + dz, petal);
          }
          this.voxels.set(x, y + 5, z, pollen);
        } else if (Math.hypot(x - TREE.x, z - TREE.z - 8) < 40 && hash(x, 3, z, 195) < 0.08) {
          this.voxels.set(x, y + 1, z, shade(leaf, 0.7));
        }
      }
    }
  }

  private addRoots(): void {
    const { grass, log } = this.materials;
    for (let root = 0; root < 70; root += 1) {
      let x = Math.floor(hash(root, 0, 0, 201) * SIZE.x);
      const z = Math.floor(hash(root, 1, 0, 201) * SIZE.z);
      let y = 0;
      while (y < GROUND && this.voxels.get(x, y, z) === 0) {
        y += 1;
      }
      if (y >= GROUND - 8) {
        continue;
      }
      const length = 5 + hash(root, 2, 0, 201) * 16;
      for (let step = 1; step < length; step += 1) {
        this.voxels.set(x, y - step, z, shade(step % 5 === 0 ? grass : log, 0.4));
        if (hash(root, step, 1, 202) < 0.25) {
          x += hash(root, step, 2, 202) < 0.5 ? -1 : 1;
        }
      }
    }
  }

  private addIslet(centerX: number, centerY: number, centerZ: number, radius: number): void {
    const { grass, stone } = this.materials;
    for (let dy = -radius * 2; dy <= 3; dy += 1) {
      const width = dy > 0 ? radius : radius + dy / 2;
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const at = [centerX + dx, centerY + dy, centerZ + dz] as const;
          const ragged = (hash(at[0] >> 1, at[1] >> 1, at[2] >> 1, 211) - 0.5) * 5;
          if (Math.max(Math.abs(dx), Math.abs(dz)) + ragged > width) {
            continue;
          }
          const color =
            dy > 1
              ? shade(grass, hash(dx, dy, dz, 212))
              : dy > -4
                ? this.soil(...at)
                : this.rock(stone, ...at);
          this.voxels.set(...at, color);
        }
      }
    }
  }

  /** Builds the showcase player out of a skin texture, on the way out of the portal. */
  private addPlayer(skin: Image, centerX: number, centerZ: number): void {
    const canvas = createCanvas(64, 64);
    const context = canvas.getContext('2d');
    context.drawImage(skin, 0, 0);
    const { data } = context.getImageData(0, 0, 64, 64);
    // Near colors become one, because the palette of the world is small.
    const channel = (value: number): string =>
      (Math.min(255, value + 6) & ~3).toString(16).padStart(2, '0');
    const texel = (u: number, v: number): string | undefined => {
      const [red = 0, green = 0, blue = 0, alpha = 0] = data.subarray((v * 64 + u) * 4);
      return alpha < 128 ? undefined : `${channel(red)}${channel(green)}${channel(blue)}`;
    };
    const armWidth = texel(54, 20) === undefined ? 3 : 4;
    const [left, back] = [centerX - 4, centerZ - 2] as const;
    // Position and size of each part, its place in the texture, its second layer, and its swing.
    for (const part of [
      { at: [left, 0, back], layer: [0, 16], size: [4, 12, 4], swing: 4, uv: [0, 16] },
      { at: [left + 4, 0, back], layer: [-16, 0], size: [4, 12, 4], swing: -4, uv: [16, 48] },
      { at: [left, 12, back], layer: [0, 16], size: [8, 12, 4], swing: 0, uv: [16, 16] },
      {
        at: [left - armWidth, 12, back],
        layer: [0, 16],
        size: [armWidth, 12, 4],
        swing: -4,
        uv: [40, 16],
      },
      { at: [left + 8, 12, back], layer: [16, 0], size: [armWidth, 12, 4], swing: 4, uv: [32, 48] },
      { at: [left, 24, back - 2], layer: [32, 0], size: [8, 8, 8], swing: 0, uv: [0, 0] },
    ] as const) {
      const [width, height, depth] = part.size;
      const [u, v] = part.uv;
      for (let y = 0; y < height; y += 1) {
        const row = v + depth + (height - 1 - y);
        const swing = Math.round(((height - 1 - y) / height) * part.swing);
        for (let z = 0; z < depth; z += 1) {
          for (let x = 0; x < width; x += 1) {
            const faces: (readonly [number, number])[] = [];
            if (z === depth - 1) faces.push([u + depth + x, row]);
            if (x === width - 1) faces.push([u + 2 * depth + width - 1 - z, row]);
            if (x === 0) faces.push([u + z, row]);
            if (y === height - 1) faces.push([u + depth + x, v + z]);
            if (z === 0) faces.push([u + 2 * depth + 2 * width - 1 - x, row]);
            if (y === 0) faces.push([u + depth + width + x, v + z]);
            const color = faces
              .map(
                ([du, dv]): string | undefined =>
                  texel(du + part.layer[0], dv + part.layer[1]) ?? texel(du, dv),
              )
              .find((found): boolean => found !== undefined);
            this.voxels.set(
              part.at[0] + x,
              GROUND + part.at[1] + y,
              part.at[2] + z + swing,
              this.voxels.color(color ?? '101010'),
            );
          }
        }
      }
    }
  }
}

export function buildVoidWorld(skin: Image): VoidWorld {
  return new VoidBuilder().build(skin);
}
