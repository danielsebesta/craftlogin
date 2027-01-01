import { createCanvas, type Canvas } from '@napi-rs/canvas';

import { HOVER_MASK, STARS_PICTURE } from '../src/api/ui/backdrop.js';
import { hash } from './void-scene/noise.js';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** The threshold that decides which cells of a fading area stay. */
function dither(x: number, y: number): number {
  return ((BAYER[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16;
}

/** A tile of stars that repeats behind the island and behind the sign-in pages. */
export function renderStars(): Canvas {
  const canvas = createCanvas(STARS_PICTURE.width, STARS_PICTURE.height);
  const context = canvas.getContext('2d');
  for (let star = 0; star < 24; star += 1) {
    const x = Math.floor(hash(star, 0, 0, 81) * STARS_PICTURE.width);
    const y = Math.floor(hash(star, 1, 0, 81) * STARS_PICTURE.height);
    const brightness = hash(star, 2, 0, 81);
    context.fillStyle = brightness > 0.85 ? '#4d5d61' : brightness > 0.5 ? '#2d393d' : '#1b2428';
    context.fillRect(x, y, 1, 1);
  }
  return canvas;
}

const MASK_CELL = 4;
const MASK_SOLID = 640;

/** The mask of a hover: a solid part, then an edge that falls apart into cells. */
export function renderHoverMask(): Canvas {
  const canvas = createCanvas(HOVER_MASK.width, HOVER_MASK.height);
  const context = canvas.getContext('2d');
  context.fillRect(0, 0, MASK_SOLID, HOVER_MASK.height);
  const columns = (HOVER_MASK.width - MASK_SOLID) / MASK_CELL;
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < HOVER_MASK.height / MASK_CELL; row += 1) {
      if (dither(column, row) < 1 - column / columns) {
        context.fillRect(MASK_SOLID + column * MASK_CELL, row * MASK_CELL, MASK_CELL, MASK_CELL);
      }
    }
  }
  return canvas;
}
