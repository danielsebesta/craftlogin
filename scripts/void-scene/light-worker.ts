import { parentPort, workerData } from 'node:worker_threads';

import { NORMALS, RayMarcher } from './march.js';
import { OPENING } from './portal.js';
import { SIZE, type PaletteColor, type VoxelWorld } from './voxels.js';
import type { PortalPlane } from './world.js';

export interface LightJob {
  readonly cells: VoxelWorld['cells'];
  /** Cell index times six plus the side, for every face the camera sees. */
  readonly faces: Float64Array;
  readonly from: number;
  readonly lamps: readonly (readonly [number, number, number])[];
  readonly palette: readonly PaletteColor[];
  readonly portal: PortalPlane;
  readonly result: Float32Array;
  readonly samples: number;
  readonly space: Uint8Array;
  readonly to: number;
}

type Vector = readonly [number, number, number];

/** A night in the void: a cool moon and sky, the portal, and the warm lamps. */
const MOON = { color: [0.55, 0.66, 1], direction: [0.3, 0.9, 0.95], softness: 0.12 } as const;
const PORTAL_LIGHT: Vector = [3, 34, 19];
const LAMP_LIGHT: Vector = [10, 5, 1.6];
const SKY: Vector = [0.11, 0.17, 0.33];
const BELOW: Vector = [0.03, 0.08, 0.11];
const SEEN = { gem: 0.5, lamp: 2.2, none: 0, portal: 1.7 } as const;
const BOUNCES = 3;
const LIFT = 2e-3;

class FaceLight {
  private readonly light = [0, 0, 0];
  private readonly rays: RayMarcher;
  private seed = 0;

  public constructor(private readonly job: LightJob) {
    this.rays = new RayMarcher(job.cells, job.space);
  }

  /** The light that leaves one face, averaged over random paths. */
  public measure(face: number): Vector {
    const { cells, palette, samples } = this.job;
    const side = face % 6;
    const cell = (face - side) / 6;
    const corner = [
      cell % SIZE.x,
      Math.floor(cell / (SIZE.x * SIZE.z)),
      Math.floor(cell / SIZE.x) % SIZE.z,
    ] as const;
    const own = palette[cells[cell] ?? 0];
    const normal = NORMALS[side];
    if (own === undefined || normal === undefined) {
      return [0, 0, 0];
    }
    const seen = SEEN[own.glow];
    if (own.glow === 'lamp' || own.glow === 'portal') {
      return [own.rgb[0] * seen, own.rgb[1] * seen, own.rgb[2] * seen];
    }
    // The seed belongs to the face, so the number of workers never changes the picture.
    this.seed = Math.imul(face, 2654435761) | 0;
    const total: [number, number, number] = [
      own.rgb[0] * seen,
      own.rgb[1] * seen,
      own.rgb[2] * seen,
    ];
    for (let sample = 0; sample < samples; sample += 1) {
      const start = corner.map((at, axis): number => {
        const direction = normal[axis] ?? 0;
        return direction === 0 ? at + this.random() : at + (direction > 0 ? 1 + LIFT : -LIFT);
      });
      this.follow(start, normal, own.rgb, total, 1 / samples);
    }
    return total;
  }

  private follow(
    start: readonly number[],
    firstNormal: Vector,
    color: Vector,
    total: [number, number, number],
    weight: number,
  ): void {
    let [x = 0, y = 0, z = 0] = start;
    let normal = firstNormal;
    let [red, green, blue] = color;
    for (let bounce = 0; bounce <= BOUNCES; bounce += 1) {
      this.collect(x, y, z, normal);
      total[0] += red * (this.light[0] ?? 0) * weight;
      total[1] += green * (this.light[1] ?? 0) * weight;
      total[2] += blue * (this.light[2] ?? 0) * weight;
      if (bounce === BOUNCES) {
        return;
      }
      // A point on a sphere that rests on the surface gives the directions of matte material.
      const turn = this.random() * 2 * Math.PI;
      const height = this.random() * 2 - 1;
      const ring = Math.sqrt(1 - height * height);
      let dx = normal[0] * 1.0001 + ring * Math.cos(turn);
      let dy = normal[1] * 1.0001 + height;
      let dz = normal[2] * 1.0001 + ring * Math.sin(turn);
      const length = Math.hypot(dx, dy, dz);
      dx = dx / length || 1e-9;
      dy = dy / length || 1e-9;
      dz = dz / length || 1e-9;
      const hit = this.rays.cast(x, y, z, dx, dy, dz);
      if (hit === 0) {
        const up = dy * 0.5 + 0.5;
        total[0] += red * (BELOW[0] + (SKY[0] - BELOW[0]) * up) * weight;
        total[1] += green * (BELOW[1] + (SKY[1] - BELOW[1]) * up) * weight;
        total[2] += blue * (BELOW[2] + (SKY[2] - BELOW[2]) * up) * weight;
        return;
      }
      const next = this.job.palette[hit];
      const nextNormal = NORMALS[this.rays.side];
      // Lamps and the portal are counted by `collect` already.
      if (
        next === undefined ||
        nextNormal === undefined ||
        next.glow === 'lamp' ||
        next.glow === 'portal'
      ) {
        return;
      }
      red *= next.rgb[0];
      green *= next.rgb[1];
      blue *= next.rgb[2];
      normal = nextNormal;
      x += dx * this.rays.distance + normal[0] * LIFT;
      y += dy * this.rays.distance + normal[1] * LIFT;
      z += dz * this.rays.distance + normal[2] * LIFT;
    }
  }

  /** Direct light at a point: one ray each to the moon, the portal and one of the lamps. */
  private collect(x: number, y: number, z: number, normal: Vector): void {
    const { lamps, portal } = this.job;
    this.light.fill(0);
    const [moonX, moonY, moonZ] = MOON.direction;
    const moonLength = Math.hypot(moonX, moonY, moonZ);
    const spread = (): number => (this.random() - 0.5) * MOON.softness;
    this.add(
      [x, y, z],
      normal,
      [moonX / moonLength + spread(), moonY / moonLength + spread(), moonZ / moonLength + spread()],
      MOON.color,
      { radius: Number.NEGATIVE_INFINITY, strength: (): number => 1 },
    );

    const toPlane = portal.z + 0.5 - z;
    this.add(
      [x, y, z],
      normal,
      [
        portal.left + this.random() * OPENING.width - x,
        portal.bottom + this.random() * OPENING.height - y,
        // The ray ends in front of the opening, which is a voxel thick.
        toPlane - Math.sign(toPlane) * 0.6,
      ],
      PORTAL_LIGHT,
      {
        radius: 0.2,
        strength: (distance, direction): number =>
          (Math.abs(direction[2]) * OPENING.width * OPENING.height) /
          (Math.PI * (distance * distance + 30)),
      },
    );

    const lamp = lamps[Math.floor(this.random() * lamps.length)];
    if (lamp !== undefined) {
      const inside = (): number => (this.random() - 0.5) * 6;
      this.add(
        [x, y, z],
        normal,
        [lamp[0] + inside() - x, lamp[1] + inside() - y, lamp[2] + inside() - z],
        LAMP_LIGHT,
        {
          radius: 6.5,
          strength: (distance): number => (lamps.length * 60) / (distance * distance + 40),
        },
      );
    }
  }

  private add(
    from: Vector,
    normal: Vector,
    to: Vector,
    color: Vector,
    source: {
      /** How far before its center the light begins. */
      readonly radius: number;
      readonly strength: (distance: number, direction: Vector) => number;
    },
  ): void {
    const distance = Math.hypot(...to);
    const direction = [
      to[0] / distance || 1e-9,
      to[1] / distance || 1e-9,
      to[2] / distance || 1e-9,
    ] as const;
    const facing = direction[0] * normal[0] + direction[1] * normal[1] + direction[2] * normal[2];
    if (facing <= 0 || this.rays.cast(...from, ...direction, distance - source.radius) > 0) {
      return;
    }
    const strength = facing * source.strength(distance, direction);
    for (let channel = 0; channel < 3; channel += 1) {
      this.light[channel] = (this.light[channel] ?? 0) + (color[channel] ?? 0) * strength;
    }
  }

  private random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let value = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}

function run(job: LightJob): void {
  const light = new FaceLight(job);
  for (let index = job.from; index < job.to; index += 1) {
    job.result.set(light.measure(job.faces[index] ?? 0), index * 3);
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- render.ts is the only caller and passes a LightJob.
run(workerData);
parentPort?.postMessage('done');
