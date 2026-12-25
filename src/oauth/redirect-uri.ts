import { z } from 'zod';

import { containsOnlyDisplayCharacters } from '../developers/display-text.js';
import { english } from '../locales/en.js';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

export const redirectUriSchema = z
  .url()
  .max(2_048)
  .refine((value): boolean => {
    const parsed = URL.parse(value);
    return (
      parsed !== null &&
      !value.includes('*') &&
      parsed.hash === '' &&
      parsed.username === '' &&
      parsed.password === ''
    );
  }, 'Redirect URIs must be exact and cannot contain wildcards, credentials, or fragments')
  .refine((value): boolean => {
    const parsed = URL.parse(value);
    return (
      parsed?.protocol === 'https:' ||
      (parsed?.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname))
    );
  }, 'Redirect URIs must use HTTPS, except for HTTP loopback development clients');

/** All of an application's redirect URIs together. Every client lookup loads the whole list. */
export const REDIRECT_URIS_MAX_BYTES = 8 * 1_024;

// Checked on the raw text, because the URL check drops tabs and line breaks. Stored lists
// skip this and the total, so that applications from before these rules keep working.
const newRedirectUriSchema = z
  .string()
  .refine(containsOnlyDisplayCharacters, 'Redirect URIs cannot contain control characters')
  .pipe(redirectUriSchema);

/** Registration and post-creation edits share the same exact-match list rules. */
export const redirectUriListSchema = z
  .array(newRedirectUriSchema)
  .min(1)
  .max(20)
  .refine(
    (values): boolean => new Set(values).size === values.length,
    'Redirect URIs must be unique',
  )
  .refine(
    (values): boolean =>
      values.reduce((total, value): number => total + Buffer.byteLength(value), 0) <=
      REDIRECT_URIS_MAX_BYTES,
    english.developer.app.redirectsTooLongError,
  );
