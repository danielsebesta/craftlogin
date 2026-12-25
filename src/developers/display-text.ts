/**
 * Display text is stored and later rendered in a page, a terminal, or a log line.
 * Rejecting control characters, and the invisible format characters that reorder or
 * hide text (bidi overrides, zero-width characters), keeps a stored value from breaking those outputs,
 * and rejecting outer whitespace keeps exact comparisons predictable.
 */
const FORMAT_CHARACTER_PATTERN = /\p{Cf}/u;

export function containsOnlyDisplayCharacters(value: string): boolean {
  if (FORMAT_CHARACTER_PATTERN.test(value)) {
    return false;
  }
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined || codePoint < 0x20 || (codePoint >= 0x7f && codePoint <= 0x9f)) {
      return false;
    }
  }
  return true;
}

/** Zero width joiner and non-joiner, which shape words in scripts such as Persian and Sinhala. */
export function withoutJoiners(value: string): string {
  return value.replace(/[\u200C\u200D]/gu, '');
}

// U+2800 is a braille cell without dots.
const INVISIBLE_CHARACTER_PATTERN =
  /[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{M}\u{2800}]/gu;
// Modifier letters such as U+02BB and U+30FC, and the last four letters, are drawn like an
// apostrophe, a dash or a dot, so they separate a name no more than punctuation does.
const LETTER_OR_DIGIT_PATTERN = /[[\p{L}\p{N}]--[\p{Lm}\u1173\u3127\u4e00\u4e36]]/v;

// Lower-case letters and digits that are drawn like a Latin letter but stay separate under
// NFKC: crossed and hooked Latin letters, the small capitals popular in Minecraft server names,
// and the shapes from other scripts that imitation alphabets use. All of these scripts may
// stand beside Latin in a name. The strokes i, l and 1 are one group because many fonts draw
// them the same.
const LOOK_ALIKES: Readonly<Record<string, string>> = {
  a: '\u0430\u03b1\u0251\u1d00\u0e04\u3119\u30e0\u4e39\u5342\u53b6',
  b: '\u0253',
  c: '\u0441\u03c2\u1d04\u1004\u1103\u3108\u4ea1\u531a\u5338',
  d: '\u0111\u00f0\u0256\u0257\u0501\u1d05',
  e: '\u025b\u0435\u1d07',
  f: '\u0192\ua730\u0493\u03dd\u30ad\u4e0b\u4e8e\u5343\u5e72',
  g: '\u0261\u0262\u0581\u050d',
  h: '\u0127',
  k: '\u0199',
  l:
    'i1|\u0142\u0456\u0131\u03b9\u04cf\u026a\u029f\u01c0\u056c\u05d5\u05df\u0627\u0661\u06f1' +
    '\u0e40\u0ec0\u1102\u1161\u1175\u3057\u30a8\u30ce\u30ec\u30f1\u3125\u4e28\u4e3f\u4e59' +
    '\u4e5a\u4e85\u5de5',
  n:
    '\u014b\u0272\u043f\u0578\u03b7\u0274\u057c\u05d7\u0e01\u0e20\u3107\u513f\u5182\u51e0' +
    '\u51e1\u51e2\u5200\u5203\u95e8',
  o:
    '0\u00f8\u043e\u03bf\u0585\u1d0f\u05e1\u0647\u06c1\u06d5\u0665\u06f5\u0b20\u0d20\u101d' +
    '\u12d0\u1106\u110b\u3116\u30ed\u518b\u53e3\u56d7\u56d8\u56d9\u56de' +
    '\u56ec' +
    // The digit zero of the other scripts
    '\u0966\u09e6\u0a66\u0ae6\u0b66\u0be6\u0c66\u0ce6\u0d66\u0de6\u0e50\u0ed0\u1040\u17e0',
  p: '\u0440\u03c1\u1d18',
  r: '\u0433\u0280\u1d26\u03b3\u5c3a',
  s: '\u0455\ua731',
  t: '\u0167\u0442\u03c4\u1d1b\u30a4\u30ca\u3112\u4e01\u4e05\u4e86\u5341',
  v: '\u028b\u03bd\u1d20',
  y: '\u01b4',
};
const LATIN_LETTERS: ReadonlyMap<string, string> = new Map(
  Object.entries(LOOK_ALIKES).flatMap(([letter, shapes]): [string, string][] =>
    Array.from(shapes, (shape): [string, string] => [shape, letter]),
  ),
);

/**
 * Two names with the same key look the same to a player: letter case, accents, spacing,
 * punctuation, invisible characters and common look-alike letters are ignored. For
 * comparisons only, never for display.
 */
export function lookAlikeKey(value: string): string {
  const compatible = value.normalize('NFKC').toLowerCase().normalize('NFKD');
  let key = '';
  for (const character of compatible.replace(INVISIBLE_CHARACTER_PATTERN, '')) {
    const letter = LATIN_LETTERS.get(character) ?? character;
    if (LETTER_OR_DIGIT_PATTERN.test(letter)) {
      key += letter;
    }
  }
  return key;
}
