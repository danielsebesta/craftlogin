import type { AppSummary } from '../../developers/app-management.js';
import { FIRST_PARTY_CLIENT_IDS } from '../../developers/console-client.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderAppTile } from '../ui/app-tile.js';
import { renderVerificationBadge } from '../ui/verification-badge.js';

/** Sign-in depends on these clients, so the console lists them but never opens them. */
export function isFirstPartyApp(app: AppSummary): boolean {
  return FIRST_PARTY_CLIENT_IDS.includes(app.clientId);
}

export function clientTypeLabel(clientType: AppSummary['clientType']): string {
  const strings = english.developer.app;
  return clientType === 'public' ? strings.publicLabel : strings.confidentialLabel;
}

export function appIconUrl(app: AppSummary): string | undefined {
  return app.iconHash === undefined || app.iconStopped === true
    ? undefined
    : `/api/apps/${encodeURIComponent(app.clientId)}/icon?v=${app.iconHash}`;
}

export function renderApplicationTile(app: AppSummary, small = false): string {
  const iconUrl = appIconUrl(app);
  return renderAppTile({
    ...(iconUrl === undefined ? {} : { iconUrl }),
    name: app.name,
    small,
  });
}

/** Review status in words. The badge beside it only repeats them, so it is hidden from readers. */
export function renderAppStatus(app: AppSummary): string {
  const strings = english.developer.verification;
  if (app.verification === 'none') {
    return `<span class="app-status">${escapeHtml(strings.notVerified)}</span>`;
  }
  const verified = app.verification === 'verified';
  const label = verified ? strings.badgeVerified : strings.badgePending;
  const badge = renderVerificationBadge({
    kind: 'app',
    label,
    state: verified ? 'verified' : 'pending',
  });
  return `<span class="app-status"><span aria-hidden="true">${badge}</span>${escapeHtml(label)}</span>`;
}
