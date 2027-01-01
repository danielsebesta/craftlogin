import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { SHARE_CARD } from '../../src/api/ui/document.js';
import { SCENE_PICTURES } from '../../src/api/ui/backdrop.js';
import { FONT_FILES, fontFaceStyles, fontRoute } from '../../src/api/ui/fonts.js';
import { uiTokenStyles } from '../../src/api/ui/tokens.js';

const CODE_FAMILY = 'CraftLogin Mono';
const TEXT_FAMILY = 'CraftLogin Sans';
const WEB_FAMILIES = ['Geist', 'Geist Mono'];
const gameFontFiles = [FONT_FILES.pixelCode, FONT_FILES.pixelText, FONT_FILES.pixelTextBold];
// Nine cells per em, so a cell is exactly four pixels at this size.
const CELL = 4;
const FONT_SIZE = CELL * 9;
const CODE_FONT = `${FONT_SIZE.toString()}px "${CODE_FAMILY}"`;
const TEXT_FONT = `${FONT_SIZE.toString()}px "${TEXT_FAMILY}"`;
const BOLD_TEXT_FONT = `bold ${TEXT_FONT}`;
const CODE_ADVANCE_CELLS = 6;
const ROWS_ABOVE_BASELINE = 7;
const ROWS_BELOW_BASELINE = 2;

function publicFile(path: string): string {
  return resolve(process.cwd(), 'public', path);
}

/** Reads one character back as grid rows, from the cap height to two rows below the baseline. */
function readGlyph(font: string, character: string, columns = CODE_ADVANCE_CELLS): string[] {
  const rows = ROWS_ABOVE_BASELINE + ROWS_BELOW_BASELINE;
  const canvas = createCanvas(columns * CELL, rows * CELL);
  const context = canvas.getContext('2d');
  context.font = font;
  context.fillText(character, 0, ROWS_ABOVE_BASELINE * CELL);
  return Array.from({ length: rows }, (_row, row): string =>
    Array.from({ length: columns }, (_column, column): string => {
      const { data } = context.getImageData(column * CELL + CELL / 2, row * CELL + CELL / 2, 1, 1);
      return (data[3] ?? 0) > 127 ? '#' : '.';
    }).join(''),
  );
}

/** Cells that differ between two characters drawn from the same left edge. */
function cellDifference(font: string, first: string, second: string): number {
  const [cells, otherCells] = [first, second].map((character): string[] =>
    readGlyph(font, character, 9).flatMap((row): string[] => row.split(/(?=[.#])/u)),
  );
  return (cells ?? []).filter((cell, index): boolean => cell !== otherCells?.[index]).length;
}

function installedFamilies(): string[] {
  return GlobalFonts.families.map((entry): string => entry.family);
}

let addedFamilies: string[] = [];

beforeAll((): void => {
  // The machine running the tests may have the original typefaces installed.
  const before = new Set(installedFamilies());
  for (const file of gameFontFiles) {
    GlobalFonts.registerFromPath(publicFile(`fonts/${file}`));
  }
  addedFamilies = installedFamilies().filter((family): boolean => !before.has(family));
});

describe('derived fonts', (): void => {
  it('carry their own names, because the original one is reserved for unmodified files', (): void => {
    expect(addedFamilies.sort()).toEqual([CODE_FAMILY, TEXT_FAMILY]);
    for (const family of [CODE_FAMILY, TEXT_FAMILY]) {
      expect(fontFaceStyles).toContain(`font-family: "${family}"`);
    }
  });
});

describe('web fonts', (): void => {
  it('set the text and the code of every page', (): void => {
    for (const family of WEB_FAMILIES) {
      expect(fontFaceStyles).toContain(`font-family: "${family}"`);
    }
    expect(uiTokenStyles).toContain('--font-mono: "Geist Mono"');
    expect(uiTokenStyles).toContain('--font-sans: "Geist"');
  });

  it('keeps lookalike characters of client IDs and secrets apart', (): void => {
    GlobalFonts.registerFromPath(publicFile(`fonts/${FONT_FILES.code}`), 'Geist Mono');
    const font = `${FONT_SIZE.toString()}px "Geist Mono"`;
    for (const pair of ['l1', 'lI', 'l|', '1I', '0O', 'I|']) {
      const [first = '', second = ''] = pair;
      expect(cellDifference(font, first, second), pair).toBeGreaterThan(0);
    }
  });
});

describe('code font', (): void => {
  it('draws the letters that client IDs, hosts, and paths depend on', (): void => {
    expect(readGlyph(CODE_FONT, 'l')).toEqual([
      '.#....',
      '.#....',
      '.#....',
      '.#....',
      '.#....',
      '.#....',
      '..##..',
      '......',
      '......',
    ]);
    expect(readGlyph(CODE_FONT, 'i')).toEqual([
      '..#...',
      '......',
      '.##...',
      '..#...',
      '..#...',
      '..#...',
      '.###..',
      '......',
      '......',
    ]);
    // The dot and the hook below the baseline are what separate it from a u.
    expect(readGlyph(CODE_FONT, 'j')).toEqual([
      '...#..',
      '......',
      '..##..',
      '...#..',
      '...#..',
      '...#..',
      '...#..',
      '...#..',
      '.##...',
    ]);
    expect(readGlyph(CODE_FONT, 'm')).toEqual([
      '......',
      '......',
      '####..',
      '#.#.#.',
      '#.#.#.',
      '#.#.#.',
      '#.#.#.',
      '......',
      '......',
    ]);
    expect(readGlyph(CODE_FONT, '@')).toEqual([
      '.###..',
      '#...#.',
      '#.###.',
      '#.#.#.',
      '#.##..',
      '#.....',
      '.####.',
      '......',
      '......',
    ]);
  });

  it('keeps lookalike characters apart', (): void => {
    const lookalikes = 'l 1 I i | ! L j u J t m M 0 O @ E'.split(' ');
    const shapes = lookalikes.map((character): string =>
      readGlyph(CODE_FONT, character).join('\n'),
    );

    expect(new Set(shapes).size).toBe(lookalikes.length);
    // The digit keeps its left flag and full foot; the letter must have neither.
    expect(readGlyph(CODE_FONT, '1')[0]).toBe('###...');
    expect(readGlyph(CODE_FONT, '1')[6]).toBe('#####.');
  });

  it('gives every printable character the same width', (): void => {
    const context = createCanvas(1, 1).getContext('2d');
    context.font = CODE_FONT;

    for (let code = 0x20; code <= 0x7e; code += 1) {
      const character = String.fromCharCode(code);
      expect(context.measureText(character).width, character).toBeCloseTo(
        CODE_ADVANCE_CELLS * CELL,
        2,
      );
    }
  });

  it('covers bold requests itself, so browsers do not fake a bold cut', (): void => {
    const face = fontFaceStyles
      .split('@font-face')
      .find((block): boolean => block.includes(`"${CODE_FAMILY}"`));

    expect(face).toContain('font-weight: 400 700;');
  });
});

describe('text fonts', (): void => {
  it('draws an at sign that reads as one in both weights', (): void => {
    expect(readGlyph(TEXT_FONT, '@')).toEqual(readGlyph(CODE_FONT, '@'));
    expect(readGlyph(BOLD_TEXT_FONT, '@', 7)).toEqual([
      '.####..',
      '##...#.',
      '##.###.',
      '##.#.#.',
      '##.##..',
      '##.....',
      '.#####.',
      '.......',
      '.......',
    ]);
  });

  it('keeps the bold V apart from Y and U', (): void => {
    expect(readGlyph(BOLD_TEXT_FONT, 'V', 9)).toEqual([
      '##....##.',
      '##....##.',
      '.##..##..',
      '.##..##..',
      '.##..##..',
      '..####...',
      '...##....',
      '.........',
      '.........',
    ]);
    // In the original font a single row of two cells separated V from Y.
    for (const other of ['Y', 'U', 'W', 'v']) {
      expect(cellDifference(BOLD_TEXT_FONT, 'V', other), other).toBeGreaterThanOrEqual(12);
    }
  });
});

describe('long-cached public files', (): void => {
  it('names every file after a hash of its content', async (): Promise<void> => {
    const files = [
      ...Object.values(FONT_FILES).map((file): string => `fonts/${file}`),
      ...SCENE_PICTURES.map(({ file }): string => file),
      SHARE_CARD.file,
    ];

    for (const file of files) {
      const digest = createHash('sha256')
        .update(await readFile(publicFile(file)))
        .digest('hex');
      expect(file).toContain(`-${digest.slice(0, 8)}.`);
    }
    for (const file of Object.values(FONT_FILES)) {
      expect(fontFaceStyles + fontFaceStyles).toContain(`url("${fontRoute(file)}")`);
    }
  });
});
