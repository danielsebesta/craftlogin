import { english } from '../locales/en.js';
import type { VerificationResolution } from '../verification/verification-resolver.js';

const MAX_APPLICATION_NAME_LENGTH = 32;

// The confirmation code travels inside the encrypted disconnect: the host tells
// the player where the code belongs, the app name warns them which application
// the sign-in is for, and the code itself is a secret a relaying proxy cannot
// read or rewrite.
export function verificationSuccessMessage(
  resolution: Extract<VerificationResolution, { status: 'resolved' }>,
  signInHost: string,
): string {
  if (resolution.confirmCode === undefined) {
    return english.minecraft.success;
  }
  return english.minecraft.successWithCode(
    sanitizeMinecraftLabel(resolution.appName),
    resolution.confirmCode,
    signInHost,
  );
}

// Kick text renders § as a formatting escape, so client display names lose
// formatting codes (the escape plus its argument), control characters, and
// excess whitespace before use. The message puts the name in quotes, so quotes
// inside it are replaced: it cannot end them early and continue as our text.
function sanitizeMinecraftLabel(label: string | undefined): string | undefined {
  if (label === undefined) {
    return undefined;
  }
  const cleaned = label
    .replaceAll(/§[0-9a-fk-orx]/giu, '')
    .replaceAll('§', '')
    .replaceAll(/["\p{Pi}\p{Pf}„〝〞〟″＂״]/gu, "'")
    // Joiners stand inside words, so a space in their place would split the word.
    .replaceAll(/[\u200C\u200D]/gu, '')
    .replaceAll(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();
  if (cleaned.length === 0) {
    return undefined;
  }
  const graphemes = [...new Intl.Segmenter().segment(cleaned)].map((part) => part.segment);
  return graphemes.length > MAX_APPLICATION_NAME_LENGTH
    ? `${graphemes.slice(0, MAX_APPLICATION_NAME_LENGTH - 1).join('')}…`
    : cleaned;
}
