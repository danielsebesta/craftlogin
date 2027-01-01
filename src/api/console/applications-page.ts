import type { AppSummary } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { MAX_APPS_PER_DEVELOPER } from '../app-registration.js';
import { escapeHtml } from '../html.js';
import { renderIcon } from '../ui/icons.js';
import { renderTitleRow } from '../ui/title-row.js';
import {
  clientTypeLabel,
  isFirstPartyApp,
  renderApplicationTile,
  renderAppStatus,
} from './app-view.js';
import { renderEmptyState } from './markup.js';
import { renderNotice, renderReminder, type ShownNotice } from './notices.js';
import { applicationPath, NEW_APPLICATION_PATH } from './paths.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface ApplicationsPageInput {
  /** Everything the player owns. The list leaves out the first-party clients. */
  readonly apps: readonly AppSummary[];
  readonly notice?: ShownNotice<'applications'>;
  readonly viewer: ConsoleViewer;
}

export function renderApplicationsPage(input: ApplicationsPageInput): string {
  const strings = english.developer.applications;
  const apps = input.apps.filter((app): boolean => !isFirstPartyApp(app));
  const create = `<a class="button" href="${NEW_APPLICATION_PATH}">${renderIcon('plus', 'button-icon')}${escapeHtml(english.developer.newApp.heading)}</a>`;
  const atLimit = input.viewer.role !== 'admin' && input.apps.length >= MAX_APPS_PER_DEVELOPER;
  const usage =
    apps.length === 0 || input.viewer.role === 'admin'
      ? ''
      : ` ${strings.usage(input.apps.length, MAX_APPS_PER_DEVELOPER)}`;
  const list =
    apps.length === 0
      ? renderEmptyState('briefcase', strings.empty, create)
      : `<ul class="app-grid">
${apps
  .map(
    (app): string => `          <li>
            <a class="card app-card" href="${applicationPath(app.id)}">
              ${renderApplicationTile(app)}
              <span class="app-card-name"><bdi>${escapeHtml(app.name)}</bdi></span>
              <span class="app-card-type">${escapeHtml(clientTypeLabel(app.clientType))}</span>
              ${renderAppStatus(app)}
            </a>
          </li>`,
  )
  .join('\n')}
        </ul>`;
  return renderConsolePage({
    content: `${renderTitleRow({
      // One button per view: an empty list carries it itself. At the limit it leads nowhere.
      ...(apps.length === 0 || atLimit ? {} : { action: create }),
      heading: strings.heading,
      lead: `${strings.lead}${usage}`,
    })}
        ${renderNotice(input.notice)}
        ${atLimit ? renderReminder(english.api.errors.appLimitReached) : ''}
        ${list}`,
    location: { section: 'applications' },
    title: strings.heading,
    viewer: input.viewer,
  });
}
