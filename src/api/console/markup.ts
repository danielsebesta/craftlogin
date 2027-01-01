import type { ManagedApp } from '../../developers/app-management.js';
import { escapeHtml } from '../html.js';
import { renderIcon, type IconName } from '../ui/icons.js';
import type { ConsoleViewer } from './shell.js';

export function csrfField(viewer: ConsoleViewer): string {
  return `<input type="hidden" name="csrfToken" value="${escapeHtml(viewer.csrfToken)}">`;
}

/** A decision names the revision on screen, so it cannot apply to a later change. */
export function revisionField(app: ManagedApp): string {
  return `<input type="hidden" name="revision" value="${app.revision.toString()}">`;
}

/** Decorative: the name or UUID of the player always stands beside it as text. */
export function renderFace(uuid: string): string {
  return `<img class="console-face" src="/api/avatars/${encodeURIComponent(uuid)}/face?size=32&amp;layers=all" alt="" width="32" height="32" decoding="async">`;
}

/** `action` is trusted markup. */
export function renderEmptyState(icon: IconName, message: string, action = ''): string {
  return `<div class="console-empty">
          ${renderIcon(icon, 'console-empty-icon')}
          <p>${escapeHtml(message)}</p>${action}
        </div>`;
}
