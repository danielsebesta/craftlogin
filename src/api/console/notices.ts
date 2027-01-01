import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderIcon } from '../ui/icons.js';
import {
  ALL_APPLICATIONS_PATH,
  applicationPath,
  APPLICATIONS_PATH,
  developerPath,
  REVIEWS_PATH,
  SESSIONS_PATH,
} from './paths.js';

const REVIEW_NOTICES = [
  'decision-outdated',
  'invalid-form',
  'verification-approved',
  'verification-rejected',
] as const;

/** The messages each page can show after a redirect. */
export const NOTICE_PAGES = {
  allApplications: {
    notices: ['app-deleted'],
    path: (): string => ALL_APPLICATIONS_PATH,
  },
  applications: {
    notices: ['app-deleted', 'app-not-found', 'role-saved'],
    path: (): string => APPLICATIONS_PATH,
  },
  developer: {
    notices: [
      'decision-outdated',
      'developer-blocked',
      'developer-is-blocked',
      'developer-unblocked',
      'developer-unverified',
      'developer-verified',
      'invalid-form',
      'last-admin',
      'owner-protected',
      'role-saved',
    ],
    path: (uuid: string): string => developerPath(uuid),
  },
  general: {
    notices: ['icon-removed', 'icon-saved'],
    path: (appId: string): string => applicationPath(appId),
  },
  oauth2: {
    notices: [
      'redirects-saved',
      'redirects-unchanged',
      'secret-replaced',
      'secret-unavailable',
      'skin-disabled',
      'skin-enabled',
    ],
    path: (appId: string): string => applicationPath(appId, 'oauth2'),
  },
  reviews: {
    notices: REVIEW_NOTICES,
    path: (): string => REVIEWS_PATH,
  },
  sessions: {
    notices: ['session-not-found', 'session-revoked'],
    path: (): string => SESSIONS_PATH,
  },
  verification: {
    notices: [...REVIEW_NOTICES, 'verification-requested', 'verification-revoked'],
    path: (appId: string): string => applicationPath(appId, 'verification'),
  },
} as const;

export type NoticePage = keyof typeof NOTICE_PAGES;
export type ConsoleNotice<Page extends NoticePage = NoticePage> =
  (typeof NOTICE_PAGES)[Page]['notices'][number];

/** What a change to reviewed content took away: the verified badge or the waiting request. */
export const REVIEW_LOSSES = ['label', 'request'] as const;
export type ReviewLoss = (typeof REVIEW_LOSSES)[number];

/** Where a review decision returns to: the application itself or the queue. */
export const REVIEW_ORIGINS = ['application', 'queue'] as const;
export type ReviewOrigin = (typeof REVIEW_ORIGINS)[number];

export interface ShownNotice<Page extends NoticePage> {
  readonly code: ConsoleNotice<Page>;
  readonly lost?: ReviewLoss;
}

/** Query string of a page that can show a notice. The address can name one that does not exist. */
export interface NoticeQuery {
  readonly lost?: ReviewLoss;
  readonly notice?: string;
}

const MESSAGES: Readonly<Record<ConsoleNotice, string>> = english.developer.notices;
const FAILURES: ReadonlySet<ConsoleNotice> = new Set<ConsoleNotice>([
  'app-not-found',
  'decision-outdated',
  'developer-is-blocked',
  'invalid-form',
  'last-admin',
  'owner-protected',
  'secret-replaced',
  'secret-unavailable',
  'session-not-found',
]);

/** Address of the page a notice belongs to. `subject` is its application ID or player UUID. */
export function noticeUrl<Page extends NoticePage>(
  page: Page,
  notice: ConsoleNotice<Page>,
  subject = '',
  lost?: ReviewLoss,
): string {
  const query = lost === undefined ? '' : `&lost=${lost}`;
  return `${NOTICE_PAGES[page].path(subject)}?notice=${notice}${query}`;
}

/** Notices the page does not have are ignored. */
export function shownNotice<Page extends NoticePage>(
  page: Page,
  query: NoticeQuery,
): { readonly notice?: ShownNotice<Page> } {
  const { lost, notice } = query;
  const notices: readonly ConsoleNotice<Page>[] = NOTICE_PAGES[page].notices;
  const code = notices.find((known): boolean => known === notice);
  return code === undefined ? {} : { notice: lost === undefined ? { code } : { code, lost } };
}

export function reviewLossOf(app: ManagedApp): ReviewLoss | undefined {
  if (app.verification === 'none') {
    return undefined;
  }
  return app.verification === 'verified' ? 'label' : 'request';
}

export function renderNotice<Page extends NoticePage>(
  notice: ShownNotice<Page> | undefined,
): string {
  if (notice === undefined) {
    return '';
  }
  const lost = notice.lost === undefined ? '' : ` ${english.developer.app.reviewLost[notice.lost]}`;
  return renderMessage(`${MESSAGES[notice.code]}${lost}`, FAILURES.has(notice.code));
}

export function renderFailure(message: string | undefined): string {
  return message === undefined ? '' : renderMessage(message, true);
}

/** A standing fact about the page, not the outcome of an action, so nothing announces it. */
export function renderReminder(message: string): string {
  return `<p class="notice console-notice">${renderIcon('info', 'list-icon')}<span>${escapeHtml(message)}</span></p>`;
}

function renderMessage(message: string, failure: boolean): string {
  return `<p class="notice console-notice${failure ? ' notice-error' : ''}" role="${failure ? 'alert' : 'status'}">${renderIcon(failure ? 'warning' : 'check', 'list-icon')}<span>${escapeHtml(message)}</span></p>`;
}
