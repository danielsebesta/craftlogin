import { escapeHtml } from '../html.js';

export interface AppTileInput {
  readonly iconUrl?: string;
  readonly name: string;
  /** Half size (2rem) for rows and the sidebar. The default is the icon's native 4rem. */
  readonly small?: boolean;
}

/** Decorative square for an application: its icon, or a monogram when it has none. */
export function renderAppTile(input: AppTileInput): string {
  const small = input.small === true;
  const className = small ? 'app-tile app-tile-small' : 'app-tile';
  if (input.iconUrl === undefined) {
    return `<span class="${className} app-tile-monogram" aria-hidden="true">${escapeHtml(monogram(input.name))}</span>`;
  }
  const size = small ? '32' : '64';
  return `<img class="${className}" src="${escapeHtml(input.iconUrl)}" alt="" width="${size}" height="${size}" decoding="async">`;
}

function monogram(name: string): string {
  const match = /[\p{L}\p{N}]/u.exec(name) ?? /\S/u.exec(name);
  return match === null ? '' : match[0].toUpperCase();
}
