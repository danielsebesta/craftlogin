import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

import { createCanvas, type Canvas, type Image } from '@napi-rs/canvas';

import type { LightJob } from './light-worker.js';
import { measureSpace, RayMarcher } from './march.js';
import { OPENING, PORTAL_SHADES, portalShade } from './portal.js';
import { SIZE } from './voxels.js';
import { buildVoidWorld } from './world.js';

/** Pixels of the picture per voxel. The page shows it at half of that or less. */
const SCALE = 6;
const RAYS_PER_SIDE = 3;
const SAMPLES = 160;
const MARGIN = 2;

// The camera looks down on a corner at 30 degrees, without perspective.
const DIAGONAL = Math.SQRT1_2;
const PITCH = Math.PI / 6;
const [FLAT, STEEP] = [Math.cos(PITCH), Math.sin(PITCH)];
const VIEW = [-DIAGONAL * FLAT, -STEEP, -DIAGONAL * FLAT] as const;
const UP = [-DIAGONAL * STEEP, FLAT, -DIAGONAL * STEEP] as const;
const CAMERA_DISTANCE = 600;

export interface VoidPicture {
  readonly canvas: Canvas;
  /** Where the page has to put the top left corner of the opening, in voxels. */
  readonly opening: { readonly x: number; readonly y: number };
  readonly size: { readonly height: number; readonly width: number };
}

function project(x: number, y: number, z: number): readonly [across: number, up: number] {
  return [DIAGONAL * (x - z), UP[0] * (x + z) + UP[1] * y];
}

/** Light as a screen shows it, with soft highlights. */
function develop(light: number): number {
  const curve = (light * (2.51 * light + 0.03)) / (light * (2.43 * light + 0.59) + 0.14);
  return Math.max(0, Math.min(1, curve)) ** (1 / 2.2) * 255;
}

/**
 * Renders the island. Every face of a voxel gets one color, so the light keeps the pixels of the
 * textures. The opening of the portal stays empty, because the page turns the portal behind it.
 */
export async function renderVoidPicture(skin: Image): Promise<VoidPicture> {
  const { lamps, portal, voxels } = buildVoidWorld(skin);
  const { cells, palette } = voxels;
  const space = measureSpace(cells);

  let [left, right, top, bottom] = [Infinity, -Infinity, -Infinity, Infinity];
  for (let cell = 0; cell < cells.length; cell += 1) {
    if (cells[cell] === 0) {
      continue;
    }
    const [across, up] = project(
      (cell % SIZE.x) + 0.5,
      Math.floor(cell / (SIZE.x * SIZE.z)) + 0.5,
      (Math.floor(cell / SIZE.x) % SIZE.z) + 0.5,
    );
    left = Math.min(left, across - MARGIN);
    right = Math.max(right, across + MARGIN);
    top = Math.max(top, up + MARGIN);
    bottom = Math.min(bottom, up - MARGIN);
  }
  const size = { height: Math.ceil(top - bottom), width: Math.ceil(right - left) };
  const [width, height] = [size.width * SCALE, size.height * SCALE];

  const rays = new RayMarcher(cells, space);
  const raysPerPixel = RAYS_PER_SIDE * RAYS_PER_SIDE;
  const seen = new Int32Array(width * height * raysPerPixel).fill(-1);
  const numbers = new Map<number, number>();
  for (let index = 0; index < seen.length; index += 1) {
    const pixel = Math.floor(index / raysPerPixel);
    const ray = index % raysPerPixel;
    const column = (pixel % width) + ((ray % RAYS_PER_SIDE) + 0.5) / RAYS_PER_SIDE;
    const row = Math.floor(pixel / width) + (Math.floor(ray / RAYS_PER_SIDE) + 0.5) / RAYS_PER_SIDE;
    const across = left + column / SCALE;
    const up = top - row / SCALE;
    const color = rays.cast(
      DIAGONAL * across + UP[0] * up - VIEW[0] * CAMERA_DISTANCE,
      UP[1] * up - VIEW[1] * CAMERA_DISTANCE,
      -DIAGONAL * across + UP[2] * up - VIEW[2] * CAMERA_DISTANCE,
      ...VIEW,
    );
    if (color === 0 || palette[color]?.glow === 'portal') {
      continue;
    }
    const face = rays.cell * 6 + rays.side;
    const number = numbers.get(face) ?? numbers.size;
    numbers.set(face, number);
    seen[index] = number;
  }

  const faces = new Float64Array(new SharedArrayBuffer(numbers.size * 8));
  faces.set([...numbers.keys()]);
  const result = new Float32Array(new SharedArrayBuffer(numbers.size * 3 * 4));
  const workers = Math.max(1, availableParallelism() - 2);
  const share = Math.ceil(numbers.size / workers);
  await Promise.all(
    Array.from({ length: workers }, async (_, index): Promise<void> => {
      await light({
        cells,
        faces,
        from: index * share,
        lamps,
        palette,
        portal,
        result,
        samples: SAMPLES,
        space,
        to: Math.min(numbers.size, (index + 1) * share),
      });
    }),
  );

  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const colors = Float32Array.from(result, develop);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const sum = [0, 0, 0];
    let hits = 0;
    for (let ray = 0; ray < raysPerPixel; ray += 1) {
      const number = seen[pixel * raysPerPixel + ray] ?? -1;
      if (number < 0) {
        continue;
      }
      hits += 1;
      for (let channel = 0; channel < 3; channel += 1) {
        sum[channel] = (sum[channel] ?? 0) + (colors[number * 3 + channel] ?? 0);
      }
    }
    if (hits > 0) {
      const shares = sum.map((value): number => Math.round(value / hits));
      image.data.set([...shares, Math.round((hits / raysPerPixel) * 255)], pixel * 4);
    }
  }
  context.putImageData(image, 0, 0);

  const [across, up] = project(portal.left, portal.bottom + OPENING.height, portal.z + 1);
  return { canvas, opening: { x: across - left, y: top - up }, size };
}

async function light(job: LightJob): Promise<void> {
  const worker = new Worker(new URL('./light-worker.ts', import.meta.url), {
    execArgv: ['--import', 'tsx'],
    workerData: job,
  });
  await new Promise<void>((done, fail): void => {
    worker.once('message', (): void => {
      done();
    });
    worker.once('error', fail);
  });
  await worker.terminate();
}

/** The opening of the portal, all frames side by side. */
export function renderPortalFrames(): Canvas {
  const canvas = createCanvas(OPENING.width * OPENING.frames, OPENING.height);
  const context = canvas.getContext('2d');
  for (let frame = 0; frame < OPENING.frames; frame += 1) {
    for (let y = 0; y < OPENING.height; y += 1) {
      for (let x = 0; x < OPENING.width; x += 1) {
        context.fillStyle = `#${PORTAL_SHADES[portalShade(x, y, frame)] ?? '000000'}`;
        context.fillRect(frame * OPENING.width + x, y, 1, 1);
      }
    }
  }
  return canvas;
}

/** How a side that faces the lower left of the picture lies on the screen. */
export const OPENING_SLANT = [DIAGONAL, DIAGONAL * STEEP, 0, FLAT] as const;
