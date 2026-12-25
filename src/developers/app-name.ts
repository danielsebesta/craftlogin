import { domainToASCII } from 'node:url';

import { ACCOUNT_CLIENT_NAME, CONSOLE_CLIENT_NAME } from './console-client.js';
import { lookAlikeKey, withoutJoiners } from './display-text.js';

const SERVICE_NAME_PATTERN = new RegExp(lookAlikePattern('CraftLogin'), 'u');
const FIRST_PARTY_NAME_PATTERN = new RegExp(
  `^!*(?:${[CONSOLE_CLIENT_NAME, ACCOUNT_CLIENT_NAME].map(lookAlikePattern).join('|')})!*$`,
  'u',
);
// "Minecraft Login" contains the letters of the service name. Only the plain word is exempt:
// a second capital or a joined word, as in "MineCraftLogin", shows the service name.
const GAME_NAME_PATTERN =
  /(?<![\p{L}\p{M}\p{N}])(?:minecraft|Minecraft|MINECRAFT)(?![!！]*[\p{L}\p{M}\p{N}])/gu;
const FINAL_EXCLAMATION_PATTERN = /(?<=[\p{L}\p{M}\p{N}])!+(?![!\p{L}\p{M}\p{N}])/gu;

/** True for a name that a player could take for this service. */
export function readsAsServiceName(name: string): boolean {
  return SERVICE_NAME_PATTERN.test(keyWithExclamationMarks(name.replace(GAME_NAME_PATTERN, ' ')));
}

/** True for a name that looks the same as the name of a first-party client. */
export function readsAsFirstPartyName(name: string): boolean {
  return FIRST_PARTY_NAME_PATTERN.test(keyWithExclamationMarks(name));
}

/**
 * An exclamation mark separates words like other punctuation, but it is also drawn like the
 * letter l. It stays in the key, and the pattern accepts both readings. Only at the end of a word,
 * as in "Craft Log! News", it is nothing but punctuation.
 */
function keyWithExclamationMarks(name: string): string {
  return name
    .normalize('NFKC')
    .replace(FINAL_EXCLAMATION_PATTERN, '')
    .split('!')
    .map(lookAlikeKey)
    .join('!');
}

function lookAlikePattern(name: string): string {
  return Array.from(lookAlikeKey(name), (letter): string =>
    letter === 'l' ? '[l!]' : letter,
  ).join('!*');
}

// A label, a dot and a possible top-level domain, a scheme, or an IPv4 address. A player may
// read the name inside the game, where a host name beside a code looks like an instruction.
const WEB_ADDRESS_PATTERN =
  /[\p{L}\p{M}\p{N}_-]\.(?:\p{L}\p{M}*){2}|[A-Za-z0-9_-]・[A-Za-z]{2}|:\/\/|\d{1,3}(?:\.\d{1,3}){3}/u;

export function containsWebAddress(name: string): boolean {
  return WEB_ADDRESS_PATTERN.test(withoutJoiners(name.normalize('NFKC')));
}

// Only pairs are allowed, because one bracket alone can stand in for a letter.
const BRACKET_PAIRS = ['「」', '『』', '【】', '《》'];
// Everything that ends a word. Digits belong to the words.
const SEPARATOR_PATTERN = new RegExp(
  String.raw`[ '’.,:;!?&+\-–_\/\(\)\[\]#%\u3000・！？（），：；${BRACKET_PAIRS.join('')}]`,
  'v',
);
// The alphabets of living languages without their accents. Phonetic letters and small capitals
// are left out, because players only see them as copies of other letters.
const LATIN_LETTERS = 'A-Za-zÆæÐðØøÞþßẞĐđĦħıŁłŊŋŒœŦŧƏəƁɓƉɖƊɗƎǝƐɛƑƒƔɣƘƙƝɲƆɔƲʋƳƴＡ-Ｚａ-ｚ';
const LATIN_ACCENTS = String.raw`\u0300-\u0331`;
// The middle dot of Catalan, as in "col·lecció", and the apostrophe of Uzbek, as in "oʻyin".
const LATIN_SIGNS =
  String.raw`(?<=[lL])·(?=[lL])` +
  `|(?<=[${LATIN_LETTERS}][${LATIN_ACCENTS}]*)\u02BB(?=[${LATIN_LETTERS}])`;
const EAST_ASIAN_SCRIPTS = ['Bopomofo', 'Han', 'Hangul', 'Hiragana', 'Katakana'];
const OTHER_SCRIPTS = [
  'Arabic',
  'Armenian',
  'Bengali',
  'Cyrillic',
  'Devanagari',
  'Ethiopic',
  'Georgian',
  'Greek',
  'Gujarati',
  'Gurmukhi',
  'Hebrew',
  'Kannada',
  'Khmer',
  'Lao',
  'Malayalam',
  'Oriya',
  'Sinhala',
  'Tamil',
  'Telugu',
  'Thaana',
  'Thai',
];
// One pattern for each alphabet a word may use. Chinese, Japanese and Korean have no spaces
// around Latin words. `lookAlikeKey` knows the shapes that these scripts share with Latin.
const ALPHABETS: readonly RegExp[] = [
  alphabet(EAST_ASIAN_SCRIPTS, { letters: LATIN_LETTERS, signs: LATIN_SIGNS }),
  // A Burmese syllable carries up to four marks around its letter, as in "လျှို့ဝှက်".
  alphabet(['Myanmar'], { marks: 4 }),
  ...OTHER_SCRIPTS.map((script): RegExp => alphabet([script])),
];

function alphabet(
  scripts: readonly string[],
  {
    letters = '',
    marks = 2,
    signs = '(?!)',
  }: { readonly letters?: string; readonly marks?: number; readonly signs?: string } = {},
): RegExp {
  const script = `[${scripts.map((name): string => String.raw`\p{scx=${name}}`).join('')}]`;
  const visible = (characters: string): string =>
    String.raw`[${characters}--\p{Default_Ignorable_Code_Point}]`;
  const letter = visible(String.raw`[[\p{L}&&${script}]${letters}]`);
  const digit = String.raw`[0-9０-９[\p{Nd}&&${script}]]`;
  // Accents of living languages. Overlays, enclosing marks and symbols are not among them.
  const accent = visible(String.raw`[[\p{Mn}&&${script}]${LATIN_ACCENTS}]`);
  // Vowel signs with their own width cannot pile up, so only the other marks are counted.
  const vowelSigns = String.raw`[\p{Mc}&&${script}]*`;
  const cluster = `${letter}(?:${vowelSigns}${accent}){0,${marks.toString()}}${vowelSigns}`;
  return new RegExp(String.raw`^(?:${digit}|${signs}|${cluster}[\u200C\u200D]?)*$`, 'v');
}

/**
 * True for words that each use the letters of one living alphabet, digits, spaces and simple
 * punctuation. An allowed set keeps out signs that imitate the verified badge, words with
 * letters that imitate other letters, and stacks of marks that draw over neighbouring lines.
 */
export function usesPlainCharacters(name: string): boolean {
  return (
    BRACKET_PAIRS.every((pair): boolean => closesEveryBracket(name, pair)) &&
    name
      .normalize('NFD')
      .split(SEPARATOR_PATTERN)
      .every(
        (word): boolean =>
          ALPHABETS.some((pattern): boolean => pattern.test(word)) && usesJoinersAsLetters(word),
      )
  );
}

function closesEveryBracket(name: string, pair: string): boolean {
  const brackets = Array.from(name).filter((character): boolean => pair.includes(character));
  return brackets.join('').replaceAll(pair, '') === '';
}

/**
 * An invisible joiner is allowed where it changes how the letters beside it are drawn. Domain
 * names have the same rule (CONTEXTJ), and the URL parser knows it. It judges a whole word by
 * one joiner, so it gets each joiner with only the letter before it and the letter after it.
 */
function usesJoinersAsLetters(word: string): boolean {
  const joiners = word.matchAll(/(?<=(\p{L}\p{M}*|))[\u200C\u200D](?=(\p{L}|))/gu);
  return [...joiners].every(
    ([joiner, before = '', after = '']): boolean =>
      domainToASCII(`${before}${joiner}${after}`) !== '',
  );
}
