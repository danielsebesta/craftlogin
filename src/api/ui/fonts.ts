// Each name carries a hash of the file, so the year-long cache never serves an old font.
export const FONT_FILES = {
  code: 'geist-mono-latin-a61e6c81.woff2',
  pixelCode: 'craftlogin-mono-b94a3e3d.woff2',
  pixelText: 'craftlogin-sans-b2d68c53.woff2',
  pixelTextBold: 'craftlogin-sans-bold-4ef1f611.woff2',
  text: 'geist-latin-3e202996.woff2',
  textExtended: 'geist-latin-ext-86db2735.woff2',
} as const;

export function fontRoute(file: string): string {
  return `/assets/fonts/${file}`;
}

// Headings, controls and labels are set in the pixel fonts, longer text and code in Geist. The
// pixel code font has one weight. Declaring the whole range for it keeps browsers from smearing a
// fake bold over it.
//
// The second text file holds the accented letters that English does not use. The range keeps
// browsers from loading it before a player or an application has one in its name.
export const fontFaceStyles = `
@font-face {
  font-display: swap;
  font-family: "Geist";
  font-style: normal;
  font-weight: 100 900;
  src: url("${fontRoute(FONT_FILES.text)}") format("woff2");
}

@font-face {
  font-display: swap;
  font-family: "Geist";
  font-style: normal;
  font-weight: 100 900;
  src: url("${fontRoute(FONT_FILES.textExtended)}") format("woff2");
  unicode-range: U+100-130, U+132-151, U+154-17E, U+18F, U+192, U+1A0-1A1, U+1AF-1B0, U+1CD-1CE,
    U+1E4-1E9, U+218-21B, U+237, U+259, U+1E20-1E21, U+1E80-1E85, U+1E9E, U+1EF2-1EF9;
}

@font-face {
  font-display: swap;
  font-family: "Geist Mono";
  font-style: normal;
  font-weight: 100 900;
  src: url("${fontRoute(FONT_FILES.code)}") format("woff2");
}

@font-face {
  font-display: swap;
  font-family: "CraftLogin Sans";
  font-style: normal;
  font-weight: 400;
  src: url("${fontRoute(FONT_FILES.pixelText)}") format("woff2");
}

@font-face {
  font-display: swap;
  font-family: "CraftLogin Sans";
  font-style: normal;
  font-weight: 700;
  src: url("${fontRoute(FONT_FILES.pixelTextBold)}") format("woff2");
}

@font-face {
  font-display: swap;
  font-family: "CraftLogin Mono";
  font-style: normal;
  font-weight: 400 700;
  src: url("${fontRoute(FONT_FILES.pixelCode)}") format("woff2");
}
`;
