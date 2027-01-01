import type { AccountDeletionPreview } from '../developers/developer-repository.js';
import { english } from '../locales/en.js';
import { escapeHtml } from './html.js';
import { renderAppTile } from './ui/app-tile.js';
import { renderDate } from './ui/dates.js';
import { renderPageDocument } from './ui/document.js';
import { renderIcon } from './ui/icons.js';
import {
  HOME_ACTION,
  renderMessageCard,
  renderMessageFacts,
  type MessageCardInput,
} from './ui/message-card.js';
import { renderRowMeta } from './ui/row-meta.js';
import { siteHeader } from './ui/site-chrome.js';
import { renderTitleRow } from './ui/title-row.js';
import { renderVerificationBadge } from './ui/verification-badge.js';

/** `stale` follows a form that belonged to an earlier session. */
export type AccountPageNotice = 'revoked' | 'stale';

export interface ConnectedServiceView {
  readonly clientId: string;
  readonly iconUrl?: string;
  readonly name: string;
  readonly revokeToken: string;
  readonly scopes: readonly string[];
  readonly sessionCount: number;
  readonly signedInAtSeconds?: number;
  readonly validUntil: Date;
  readonly verified: boolean;
}

interface AccountIdentity {
  readonly accountUuid: string;
  readonly username?: string;
}

export interface AccountPageInput extends AccountIdentity {
  readonly notice?: AccountPageNotice;
  readonly services: readonly ConnectedServiceView[];
  readonly signedInAtSeconds: number;
}

export interface AccountDeletePageInput extends AccountIdentity {
  readonly apps: AccountDeletionPreview;
  readonly deleteToken: string;
}

export interface AccountSignInPageInput {
  /** True after a sign-in that was cancelled or failed. */
  readonly failed: boolean;
}

const PERMISSIONS: ReadonlyMap<string, string> = new Map([
  ['openid', english.account.permissions.openid],
  ['profile', english.account.permissions.profile],
  ['offline_access', english.account.permissions.offlineAccess],
]);

export function renderAccountPage(input: AccountPageInput): string {
  const strings = english.account;
  const notice =
    input.notice === undefined
      ? ''
      : `\n        <p class="notice" role="status">${escapeHtml(strings.notices[input.notice])}</p>`;

  return renderAccountDocument({
    content: `      <div class="account-page">
        ${renderTitleRow({
          action: `<a class="button button-secondary" href="/oauth2/logout">${renderIcon('logout', 'button-icon')}${escapeHtml(strings.signOutAction)}</a>`,
          heading: strings.heading,
          lead: strings.lead,
        })}${notice}
        <div class="card">
          ${renderIdentity(input, input.signedInAtSeconds)}
        </div>
        <section class="account-section" aria-labelledby="account-connected-heading">
          <div class="account-section-title">
            <h2 id="account-connected-heading">${escapeHtml(strings.connectedHeading)}</h2>${
              input.services.length === 0
                ? ''
                : `\n            <p>${escapeHtml(strings.connectedLead)}</p>`
            }
          </div>
          ${renderServiceList(input.services)}
        </section>
        <section class="account-delete" aria-labelledby="account-delete-heading">
          <div class="account-section-title">
            <h2 id="account-delete-heading">${escapeHtml(strings.deleteHeading)}</h2>
            <p>${escapeHtml(strings.deleteLead)}</p>
          </div>
          <a class="button button-danger" href="/account/delete">${escapeHtml(strings.deleteAction)}</a>
        </section>
      </div>`,
    mainClass: 'container section',
    title: strings.title,
  });
}

export function renderAccountDeletePage(input: AccountDeletePageInput): string {
  const strings = english.account.deletePage;
  return renderAccountMessage(strings.title, {
    actions: [
      { danger: true, form: 'account-delete', kind: 'submit', label: strings.confirmAction },
      { href: '/account', kind: 'link', label: strings.cancelAction },
    ],
    // The form shares an element with the list, because it has no height but would add a gap.
    content: `${renderIdentity(input)}
        <div>${renderMessageFacts([
          { content: escapeHtml(strings.consequences.applications), icon: 'link' },
          { content: escapeHtml(createdAppsConsequence(input.apps)), icon: 'briefcase' },
          { content: escapeHtml(strings.consequences.record), icon: 'user' },
        ])}<form id="account-delete" action="/account/delete" method="post"><input type="hidden" name="token" value="${escapeHtml(input.deleteToken)}"></form></div>`,
    heading: strings.heading,
    lead: strings.lead,
    tone: 'danger',
  });
}

export function renderAccountDeletedPage(): string {
  const strings = english.account.deleted;
  return renderAccountMessage(strings.title, {
    actions: [HOME_ACTION],
    heading: strings.heading,
    lead: strings.lead,
    tone: 'success',
  });
}

/** Every step of the deletion can be repeated, so the page only offers to try again. */
export function renderAccountDeletionFailedPage(): string {
  const strings = english.account.deletionFailed;
  return renderAccountMessage(strings.title, {
    actions: [{ href: '/account/delete', kind: 'link', label: strings.retryAction, primary: true }],
    heading: strings.heading,
    lead: strings.lead,
    tone: 'danger',
  });
}

/** The account is gone, but a browser may still be signed in. This form only ends that. */
export function renderAccountSignOutFailedPage(input: { readonly deleteToken: string }): string {
  const strings = english.account.signOutFailed;
  return renderAccountMessage(strings.title, {
    actions: [
      { form: 'account-delete', kind: 'submit', label: strings.retryAction, primary: true },
    ],
    content: `<form id="account-delete" action="/account/delete" method="post" hidden><input type="hidden" name="token" value="${escapeHtml(input.deleteToken)}"><input type="hidden" name="step" value="sign-out"></form>`,
    heading: strings.heading,
    lead: strings.lead,
    tone: 'danger',
  });
}

export function renderAccountSignInPage(input: AccountSignInPageInput): string {
  const strings = english.account.signIn;
  return renderAccountMessage(strings.title, {
    actions: [
      { href: '/account/login', icon: 'login', kind: 'link', label: strings.action, primary: true },
    ],
    ...(input.failed
      ? { content: `<p class="notice" role="status">${escapeHtml(strings.failed)}</p>` }
      : {}),
    heading: strings.heading,
    lead: strings.lead,
    note: strings.hint,
    tone: 'neutral',
  });
}

function createdAppsConsequence(apps: AccountDeletionPreview): string {
  const strings = english.account.deletePage.consequences;
  if (apps.retained !== undefined) {
    return strings.retained[apps.retained];
  }
  const affected = [
    ...(apps.deletedApps === 0 ? [] : [strings.appsDeleted(apps.deletedApps)]),
    ...(apps.keptApps === 0 ? [] : [strings.appsKept(apps.keptApps)]),
  ];
  return [strings.developer, ...affected].join(' ');
}

function renderAccountMessage(title: string, card: MessageCardInput): string {
  return renderAccountDocument({
    content: renderMessageCard(card),
    mainClass: 'page-column section account-message',
    title,
  });
}

function renderAccountDocument(page: {
  readonly content: string;
  readonly mainClass: string;
  readonly title: string;
}): string {
  return renderPageDocument({
    ...page,
    description: english.account.lead,
    header: siteHeader('/account'),
    layout: 'wide',
    stylesheet: '/assets/account.css',
  });
}

function renderIdentity(identity: AccountIdentity, signedInAtSeconds?: number): string {
  const strings = english.account;
  const name =
    identity.username === undefined
      ? ''
      : `\n              <p class="account-identity-name"><bdi>${escapeHtml(identity.username)}</bdi></p>`;
  const signedIn =
    signedInAtSeconds === undefined
      ? ''
      : `\n              <p>${escapeHtml(strings.signedInSinceLabel)} ${renderDate(new Date(signedInAtSeconds * 1_000))}</p>`;
  return `<div class="account-identity">
            <img class="account-identity-face" src="/api/avatars/${encodeURIComponent(identity.accountUuid)}/face?size=64&amp;layers=all" alt="" width="64" height="64" decoding="async">
            <div class="account-identity-text">${name}
              <p><span class="visually-hidden">${escapeHtml(strings.uuidLabel)} </span><code>${escapeHtml(identity.accountUuid)}</code></p>${signedIn}
            </div>
          </div>`;
}

function renderServiceList(services: readonly ConnectedServiceView[]): string {
  const strings = english.account;
  if (services.length === 0) {
    return `<p class="card account-empty">${escapeHtml(strings.connectedEmpty)}</p>`;
  }
  return `<ul class="card card-flush row-list account-services">
            ${services.map(renderService).join('\n            ')}
          </ul>`;
}

function renderService(service: ConnectedServiceView): string {
  const strings = english.account;
  const badge = service.verified
    ? renderVerificationBadge({ kind: 'app', label: strings.verifiedBadge, state: 'verified' })
    : '';
  // Words first: a scope this page does not know yet still shows under its own name.
  const permissions = [
    ...[...PERMISSIONS]
      .filter(([scope]): boolean => service.scopes.includes(scope))
      .map(([, label]): string => label),
    ...service.scopes.filter((scope): boolean => !PERMISSIONS.has(scope)),
  ];
  const activity = [
    ...(service.signedInAtSeconds === undefined
      ? []
      : [
          `${escapeHtml(strings.connectedSinceLabel)} ${renderDate(new Date(service.signedInAtSeconds * 1_000))}`,
        ]),
    `${escapeHtml(strings.accessEndsLabel)} ${renderDate(service.validUntil)}`,
    ...(service.sessionCount < 2 ? [] : [escapeHtml(strings.activeSignIns(service.sessionCount))]),
  ];

  return `<li>
              ${renderAppTile({
                name: service.name,
                small: true,
                ...(service.iconUrl === undefined ? {} : { iconUrl: service.iconUrl }),
              })}
              <div class="row-list-text">
                <h3 class="row-list-title"><bdi>${escapeHtml(service.name)}</bdi>${badge}</h3>
                ${[permissions.map(escapeHtml), activity]
                  .filter((parts): boolean => parts.length > 0)
                  .map(renderRowMeta)
                  .join('\n                ')}
              </div>
              <form action="/account/revoke" method="post">
                <input type="hidden" name="client" value="${escapeHtml(service.clientId)}">
                <input type="hidden" name="token" value="${escapeHtml(service.revokeToken)}">
                <button class="button button-quiet button-danger-quiet" type="submit">${escapeHtml(strings.revokeAction)}<span class="visually-hidden"> ${escapeHtml(service.name)}</span></button>
              </form>
            </li>`;
}
