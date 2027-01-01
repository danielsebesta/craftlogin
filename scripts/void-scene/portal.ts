import { hash } from './noise.js';

/** The opening of the portal, in voxels, and the loop that turns inside it. */
export const OPENING = { frames: 16, height: 48, width: 32 } as const;
export const PORTAL_SHADES = ['0b6b4c', '0f8f66', '17b582', '3fdca0', '8df5c8', 'e6fff4'] as const;

/** The shade of a pixel of the opening, counted from its top left corner. */
export function portalShade(x: number, y: number, frame: number): number {
  const turn = (frame / OPENING.frames) * 2 * Math.PI;
  const dx = x - OPENING.width / 2 + 0.5;
  const dy = (y - OPENING.height / 2 + 0.5) * 0.72;
  const radius = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const arms = Math.sin(2 * angle + radius * 0.62 - turn) * 1.35;
  const waves = Math.sin(radius * 0.9 + 3 * angle + turn) * 0.5;
  const core = Math.max(0, 4 - radius) * 0.5 - Math.max(0, radius - 11) * 0.07;
  const level = Math.floor(2.3 + arms + waves + core + hash(x, y, 0, 91) * 0.5);
  return Math.max(0, Math.min(PORTAL_SHADES.length - 1, level));
}
