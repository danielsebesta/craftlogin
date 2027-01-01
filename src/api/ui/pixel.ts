import { HOVER_MASK, pictureRoute } from './backdrop.js';

const edge = 'linear-gradient(var(--edge), var(--edge))';
const corners = ['0 0', '100% 0', '0 100%', '100% 100%'];

const bars = `background-image: ${corners.flatMap((): string[] => [edge, edge]).join(', ')};
  background-repeat: no-repeat;
  background-position: ${corners.flatMap((at): string[] => [at, at]).join(', ')};
  background-size: ${corners.flatMap((): string[] => ['4px 2px', '2px 4px']).join(', ')};`;

/**
 * A frame with stepped corners, for a rule that sets `--edge` and a `background-color`. The clip
 * cuts a notch out of each corner, where the border would simply end. Two bars per corner, drawn
 * in the color of the border, lead it around the notch. A step is as wide as the border.
 */
export const pixelFrame = `border: 2px solid var(--edge);
  ${bars}
  clip-path: var(--pixel-clip);`;

/** For a pseudo-element of a frame whose children reach into the corners and cover the bars. */
export const pixelFrameTop = `position: absolute;
  inset: 0;
  content: "";
  pointer-events: none;
  ${bars}`;

/** Every second cell, for a surface that reacts to the pointer. */
export const pixelDither = (color: string): string =>
  `conic-gradient(${color} 25%, transparent 0 50%, ${color} 0 75%, transparent 0) 0 0 / 4px 4px`;

/** The mask that lets a fill run in from the left with an edge that falls apart into cells. */
export const hoverMask = `url("${pictureRoute(HOVER_MASK.file)}")`;

type Point = readonly [across: number, down: number];

/** A polygon from the steps of one corner, listed from the left edge to the top edge. */
function steppedPolygon(steps: readonly Point[]): string {
  const at = (far: boolean, step: number): string => {
    const offset = `${(step * 2).toString()}px`;
    return far ? `calc(100% - ${offset})` : offset;
  };
  const corner = (right: boolean, bottom: boolean): string[] => {
    const points = steps.map(
      ([across, down]): string => `${at(right, across)} ${at(bottom, down)}`,
    );
    return right === bottom ? points : points.reverse();
  };
  return `polygon(${[
    ...corner(false, false),
    ...corner(true, false),
    ...corner(true, true),
    ...corner(false, true),
  ].join(', ')})`;
}

/** The outline of `pixelFrame`. Elements without a border use it alone. */
export const pixelClip = steppedPolygon([
  [0, 3],
  [1, 3],
  [1, 1],
  [3, 1],
  [3, 0],
]);

/** The area inside the border and its bars. */
export const pixelClipInside = steppedPolygon([
  [0, 2],
  [1, 2],
  [1, 1],
  [2, 1],
  [2, 0],
]);
