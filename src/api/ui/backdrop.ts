// Made by `npm run assets:generate`, see scripts/void-scene and scripts/pixel-scene.ts.
// Each name carries a hash of the picture, so a new one is fetched again everywhere.

/** A floating island. Its size is in voxels, and a voxel is as large as a pixel of a skin. */
export const ISLAND_PICTURE = { file: 'island-0952899f.webp', height: 226, width: 219 } as const;
/**
 * The opening of the portal is a hole in the island picture, and these frames turn behind it.
 * `x` and `y` are its top left corner on the picture, `slant` is how the wall lies in the view.
 */
export const PORTAL_PICTURE = {
  file: 'portal-27fd61c9.png',
  frames: 16,
  height: 48,
  slant: [0.7071, 0.3536, 0, 0.866],
  width: 32,
  x: 129.28,
  y: 23.2,
} as const;
export const STARS_PICTURE = { file: 'stars-dc25a6bb.png', height: 128, width: 128 } as const;
export const HOVER_MASK = { file: 'hover-mask-b3f404ea.png', height: 16, width: 832 } as const;

export const SCENE_PICTURES = [ISLAND_PICTURE, PORTAL_PICTURE, STARS_PICTURE, HOVER_MASK] as const;

export function pictureRoute(file: string): string {
  return `/assets/${file}`;
}

const length = (voxels: number): string => `calc(${voxels.toString()} * var(--voxel))`;
const frames = PORTAL_PICTURE.width * PORTAL_PICTURE.frames;

/** For a box with `--voxel`. Its two pseudo-elements are the portal and the island around it. */
export function islandStyles(selector: string): string {
  return `
${selector} {
  isolation: isolate;
  width: ${length(ISLAND_PICTURE.width)};
  height: ${length(ISLAND_PICTURE.height)};
}

${selector}::before {
  position: absolute;
  top: ${length(PORTAL_PICTURE.y)};
  left: ${length(PORTAL_PICTURE.x)};
  z-index: -1;
  width: ${length(PORTAL_PICTURE.width)};
  height: ${length(PORTAL_PICTURE.height)};
  content: "";
  background: url("${pictureRoute(PORTAL_PICTURE.file)}") 0 0 / ${length(frames)} 100% no-repeat;
  image-rendering: pixelated;
  transform: matrix(${PORTAL_PICTURE.slant.join(', ')}, 0, 0);
  transform-origin: 0 0;
}

${selector}::after {
  position: absolute;
  inset: 0;
  content: "";
  background: url("${pictureRoute(ISLAND_PICTURE.file)}") 0 0 / 100% 100%;
}

@media (prefers-reduced-motion: no-preference) {
  ${selector}::before {
    animation: portal-turn 1.6s steps(${PORTAL_PICTURE.frames.toString()}) infinite;
  }
}
`;
}

export const portalKeyframes = `
@keyframes portal-turn {
  to {
    background-position-x: ${length(-frames)};
  }
}
`;
