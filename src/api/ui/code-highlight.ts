import { escapeHtml } from '../html.js';

// Covers the shapes the docs render: dotenv, HTTP snippets, form-encoded
// bodies, JSON. Strings match before URLs so quoted values stay one token;
// placeholders like {uuid} stay outside the URL charset so they still highlight.
// The sample client ID and every example.com address, plain or form-encoded, are
// placeholders too: a reader has to replace them.
const TOKEN_PATTERN = new RegExp(
  [
    '(?<comment>#[^\\n]*)',
    '(?<placeholder><[^>\\n]+>|\\{[^{}\\n]+\\}|\\bcl_replace_me\\b|https?(?:://|%3A%2F%2F)example\\.com[^\\s&"\'<{]*)',
    '(?<key>"[^"\\n]+"(?=\\s*:)|\\b[A-Za-z_][A-Za-z0-9_-]*(?==)|^[A-Za-z][A-Za-z-]*(?=: ))',
    '(?<string>"[^"\\n]*"|\'[^\'\\n]*\')',
    '(?<url>https?://[^\\s"\'<{]+)',
    '(?<keyword>\\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|Bearer)\\b)',
    '(?<number>\\b\\d+(?:\\.\\d+)?\\b)',
  ].join('|'),
  'gm',
);

export function highlightCode(code: string): string {
  let html = '';
  let offset = 0;
  for (const match of code.matchAll(TOKEN_PATTERN)) {
    const [token] = match;
    html += escapeHtml(code.slice(offset, match.index));
    const kind = Object.keys(match.groups ?? {}).find((name) => match.groups?.[name] !== undefined);
    // Where code wraps, a long name breaks between its words instead of anywhere.
    const text = kind === 'key' ? escapeHtml(token).replaceAll('_', '_<wbr>') : escapeHtml(token);
    html += kind ? `<span class="tok-${kind}">${text}</span>` : text;
    offset = match.index + token.length;
    // A value moves to the next line before it breaks in the middle.
    if (kind === 'key' && code[offset] === '=') {
      html += '=<wbr>';
      offset += 1;
    }
  }
  return html + escapeHtml(code.slice(offset));
}
