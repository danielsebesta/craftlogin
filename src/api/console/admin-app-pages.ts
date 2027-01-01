import {
  APP_SEARCH_MAX_LENGTH,
  type ManagedApp,
  type PendingReview,
} from '../../developers/app-management.js';
import type { Page } from '../../developers/paging.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderDate } from '../ui/dates.js';
import { renderTitleRow } from '../ui/title-row.js';
import { isFirstPartyApp, renderApplicationTile, renderAppStatus } from './app-view.js';
import { renderEmptyState } from './markup.js';
import { renderNotice, type ShownNotice } from './notices.js';
import { ALL_APPLICATIONS_PATH, applicationPath, searchPath } from './paths.js';
import { renderReviewFacts, renderReviewForm } from './review.js';
import { renderPagination, renderSearchForm } from './search.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface ReviewQueuePageInput {
  readonly notice?: ShownNotice<'reviews'>;
  readonly pending: PendingReview;
  readonly playerNames: ReadonlyMap<string, string>;
  readonly viewer: ConsoleViewer;
}

export function renderReviewQueuePage(input: ReviewQueuePageInput): string {
  const strings = english.developer.reviews;
  const { apps, total } = input.pending;
  const list =
    apps.length === 0
      ? renderEmptyState('shield', strings.empty)
      : `<ul class="console-queue">
${apps.map((app): string => renderRequest(app, input)).join('\n')}
        </ul>`;
  const remainder =
    total > apps.length
      ? `
        <p class="field-hint">${escapeHtml(strings.partOf(apps.length, total))}</p>`
      : '';
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderNotice(input.notice)}
        ${list}${remainder}`,
    location: { section: 'reviews' },
    title: strings.heading,
    viewer: input.viewer,
  });
}

function renderRequest(app: ManagedApp, input: ReviewQueuePageInput): string {
  const requested =
    app.verificationRequestedAt === undefined
      ? ''
      : `
                <p class="row-list-meta">${escapeHtml(english.developer.review.requestedOn)} ${renderDate(app.verificationRequestedAt)}</p>`;
  return `          <li class="card console-request">
            <div class="console-request-head">
              ${renderApplicationTile(app, true)}
              <div class="row-list-text">
                <h2><a href="${applicationPath(app.id)}"><bdi>${escapeHtml(app.name)}</bdi></a></h2>${requested}
              </div>
            </div>
            ${renderReviewFacts(app, ownerNameOf(app, input.playerNames))}
            ${renderReviewForm(app, input.viewer, 'queue')}
          </li>`;
}

export interface AllApplicationsPageInput {
  readonly apps: Page<ManagedApp>;
  readonly notice?: ShownNotice<'allApplications'>;
  readonly playerNames: ReadonlyMap<string, string>;
  readonly query: string;
  readonly viewer: ConsoleViewer;
}

export function renderAllApplicationsPage(input: AllApplicationsPageInput): string {
  const strings = english.developer.allApps;
  const { apps, query } = input;
  const list =
    apps.items.length === 0
      ? renderEmptyState('briefcase', strings.empty)
      : `<p class="console-filter"><span>${escapeHtml(strings.count(apps.total))}</span></p>
        <ul class="row-list console-columns console-columns-wide">
${apps.items.map((app): string => renderRow(app, ownerNameOf(app, input.playerNames))).join('\n')}
        </ul>`;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderNotice(input.notice)}
        <div class="card console-panel">
        ${renderSearchForm({
          action: ALL_APPLICATIONS_PATH,
          hint: strings.searchHint,
          label: strings.searchLabel,
          maxLength: APP_SEARCH_MAX_LENGTH,
          query,
        })}
        ${list}
        ${renderPagination(apps, (page): string =>
          searchPath(ALL_APPLICATIONS_PATH, { page: page.toString(), q: query }),
        )}
        </div>`,
    location: { section: 'all-applications' },
    title: strings.heading,
    viewer: input.viewer,
  });
}

function renderRow(app: ManagedApp, ownerName: string | undefined): string {
  const strings = english.developer;
  const firstParty = isFirstPartyApp(app);
  const appName = `<bdi>${escapeHtml(app.name)}</bdi>`;
  const name = firstParty ? appName : `<a href="${applicationPath(app.id)}">${appName}</a>`;
  const owner = ownerName ?? app.ownerUuid ?? strings.app.noOwner;
  const status = firstParty
    ? `<span class="app-status">${escapeHtml(strings.allApps.firstParty)}</span>`
    : renderAppStatus(app);
  return `          <li>
            ${renderApplicationTile(app, true)}
            <div class="row-list-text">
              <p class="row-list-title">${name}</p>
              <p class="row-list-meta">${escapeHtml(owner)}</p>
            </div>
            <code class="row-list-meta">${escapeHtml(app.clientId)}</code>
            ${status}
          </li>`;
}

function ownerNameOf(
  app: ManagedApp,
  playerNames: ReadonlyMap<string, string>,
): string | undefined {
  return app.ownerUuid === undefined ? undefined : playerNames.get(app.ownerUuid);
}
