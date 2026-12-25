import { escapeHtml } from '../html.js';

export interface TextLink {
  readonly href: string;
  readonly label: string;
}

/**
 * Renders locale text that contains link tokens such as `{contact}`. The text is escaped
 * before the tokens are replaced, so neither the text nor a link can add markup.
 */
export function renderLinkedText(text: string, links: Readonly<Record<string, TextLink>>): string {
  return escapeHtml(text).replaceAll(/\{(\w+)\}/gu, (token: string, name: string): string => {
    const link = links[name];
    return link === undefined
      ? token
      : `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`;
  });
}
