import { pixelClip, pixelClipInside } from './pixel.js';

export const uiTokenStyles = `
:root {
  color-scheme: dark;
  --bg: oklch(0.155 0.008 215);
  --surface: oklch(0.21 0.01 215);
  --surface-raised: oklch(0.255 0.012 215);
  --line: oklch(0.36 0.012 215);
  --line-strong: oklch(0.54 0.014 215);
  --text: oklch(0.96 0.004 215);
  --muted: oklch(0.74 0.012 215);
  --control: oklch(0.95 0.004 215);
  --control-strong: oklch(1 0 0);
  --control-ink: oklch(0.18 0.01 215);
  --accent: oklch(0.82 0.15 162);
  --accent-strong: oklch(0.88 0.14 162);
  --danger: oklch(0.72 0.15 25);
  --danger-strong: oklch(0.82 0.13 25);
  --focus: oklch(0.88 0.14 162);
  --font-sans: "Geist", ui-sans-serif, system-ui, sans-serif;
  --font-pixel: "CraftLogin Sans", "Geist", ui-sans-serif, system-ui, sans-serif;
  --font-pixel-mono: "CraftLogin Mono", "Geist Mono", ui-monospace, monospace;
  --font-mono: "Geist Mono", ui-monospace, "SFMono-Regular", monospace;
  --s1: 0.25rem;
  --s2: 0.5rem;
  --s3: 0.75rem;
  --s4: 1rem;
  --s5: 1.5rem;
  --s6: 2rem;
  --s7: 3rem;
  --s8: 4rem;
  --t-xs: 0.8125rem;
  --t-sm: 0.875rem;
  --t-base: 1rem;
  --t-lg: 1.125rem;
  --t-xl: 1.40625rem;
  --t-2xl: 1.6875rem;
  --t-3xl: 2.25rem;
  --t-4xl: 2.8125rem;
  --t-5xl: 3.375rem;
  --weight-medium: 500;
  --weight-strong: 600;
  --measure: 68ch;
  --container: 72rem;
  --page-width: var(--container);
  --reading-width: 44rem;
  --auth-width: 30rem;
  --gutter: var(--s4);
  --panel-padding: var(--s5);
  --control-height: 2.75rem;
  --leading-normal: 1.6;
  --motion-duration: 120ms;
  --pixel-clip: ${pixelClip};
  --pixel-clip-inside: ${pixelClipInside};
}

@media (min-width: 40rem) {
  :root {
    --gutter: var(--s5);
  }
}

@media (max-width: 40rem) {
  :root {
    --panel-padding: var(--s4);
  }
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --motion-duration: 0s;
  }
}
`;
