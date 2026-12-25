// Each name carries a hash of the file, so the year-long cache never serves an old font.
export const FONT_FILES = {
  mono: 'craftlogin-mono-b94a3e3d.woff2',
  sans: 'craftlogin-sans-b2d68c53.woff2',
  sansBold: 'craftlogin-sans-bold-4ef1f611.woff2',
} as const;

export function fontRoute(file: string): string {
  return `/assets/fonts/${file}`;
}

// The code font has one weight. Declaring the whole range for it keeps browsers from
// smearing a fake bold over the pixels when a heading or table header asks for one.
export const fontFaceStyles = `
@font-face {
  font-display: swap;
  font-family: "CraftLogin Sans";
  font-style: normal;
  font-weight: 400;
  src: url("${fontRoute(FONT_FILES.sans)}") format("woff2");
}

@font-face {
  font-display: swap;
  font-family: "CraftLogin Sans";
  font-style: normal;
  font-weight: 700;
  src: url("${fontRoute(FONT_FILES.sansBold)}") format("woff2");
}

@font-face {
  font-display: swap;
  font-family: "CraftLogin Mono";
  font-style: normal;
  font-weight: 400 700;
  src: url("${fontRoute(FONT_FILES.mono)}") format("woff2");
}
`;
