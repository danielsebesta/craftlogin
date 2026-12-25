import type { ResolvedDeveloper } from '../../developers/developer-identifier.js';
import type { DeveloperListEntry } from '../../developers/developer-repository.js';
import type { Page } from '../../developers/paging.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderDate } from '../ui/dates.js';
import { renderRowMeta } from '../ui/row-meta.js';
import { renderTitleRow } from '../ui/title-row.js';
import { renderVerificationBadge } from '../ui/verification-badge.js';
import { renderFacts } from './facts.js';
import { csrfField, renderEmptyState, renderFace } from './markup.js';
import { renderNotice, type ShownNotice } from './notices.js';
import { ALL_APPLICATIONS_PATH, developerPath, DEVELOPERS_PATH, searchPath } from './paths.js';
import {
  BLOCKED_FILTER,
  DEVELOPER_SEARCH_MAX_LENGTH,
  renderPagination,
  renderSearchForm,
} from './search.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface DevelopersPageInput {
  readonly blockedOnly: boolean;
  readonly developers: Page<DeveloperListEntry>;
  readonly ownerUuid?: string;
  readonly query: string;
  /** Set when the search names a player who has no developer record yet. */
  readonly unregistered?: ResolvedDeveloper;
  readonly viewer: ConsoleViewer;
}

export function renderDevelopersPage(input: DevelopersPageInput): string {
  const strings = english.developer.developers;
  const { developers, query } = input;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderSearchForm({
          action: DEVELOPERS_PATH,
          hint: strings.searchHint,
          label: strings.searchLabel,
          maxLength: DEVELOPER_SEARCH_MAX_LENGTH,
          query,
        })}
        ${renderDeveloperList(input)}
        ${renderPagination(developers, (page): string =>
          searchPath(DEVELOPERS_PATH, {
            filter: input.blockedOnly ? BLOCKED_FILTER : '',
            page: page.toString(),
          }),
        )}`,
    location: { section: 'developers' },
    title: strings.heading,
    viewer: input.viewer,
  });
}

function renderDeveloperList(input: DevelopersPageInput): string {
  const strings = english.developer.developers;
  const { items, total } = input.developers;
  if (input.query === '') {
    const count = input.blockedOnly ? strings.blockedCount(total) : strings.count(total);
    const [href, label] = input.blockedOnly
      ? [DEVELOPERS_PATH, strings.showEveryone]
      : [searchPath(DEVELOPERS_PATH, { filter: BLOCKED_FILTER }), strings.showBlocked];
    return `<p class="console-filter"><span>${escapeHtml(count)}</span><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></p>
        ${items.length === 0 ? '' : renderRows(input)}`;
  }
  if (items.length > 0) {
    return renderRows(input);
  }
  if (input.unregistered === undefined) {
    return renderEmptyState(strings.empty);
  }
  return `<ul class="row-list">
          <li>
            ${renderFace(input.unregistered.uuid)}
            ${renderIdentity(input.unregistered, strings.unregistered)}
          </li>
        </ul>`;
}

function renderRows(input: DevelopersPageInput): string {
  return `<ul class="row-list">
${input.developers.items.map((developer): string => renderRow(developer, input.ownerUuid)).join('\n')}
        </ul>`;
}

function renderRow(developer: DeveloperListEntry, ownerUuid: string | undefined): string {
  return `          <li>
            ${renderFace(developer.uuid)}
            ${renderIdentity(
              developer,
              english.developer.developers.appCount(developer.appCount),
              developer.verified ? renderDeveloperBadge() : '',
            )}
            <span class="app-status">${escapeHtml(roleLabel(developer, ownerUuid))}</span>
          </li>`;
}

/** The UUID always shows in full, because a name can change hands. */
function renderIdentity(player: ResolvedDeveloper, fact: string, badge = ''): string {
  const { username, uuid } = player;
  return `<div class="row-list-text">
              <p class="row-list-title"><a href="${developerPath(uuid)}">${escapeHtml(username ?? uuid)}</a>${badge}</p>
              ${renderRowMeta([
                ...(username === undefined ? [] : [`<code>${escapeHtml(uuid)}</code>`]),
                escapeHtml(fact),
              ])}
            </div>`;
}

export interface DeveloperPageInput {
  /** Missing for a player who has never opened the console. */
  readonly developer?: DeveloperListEntry;
  readonly notice?: ShownNotice<'developer'>;
  readonly ownerUuid?: string;
  /** Missing when neither CraftLogin nor Mojang knows a name. */
  readonly username?: string;
  readonly uuid: string;
  readonly viewer: ConsoleViewer;
}

export function renderDeveloperPage(input: DeveloperPageInput): string {
  const { developer, uuid } = input;
  const strings = english.developer.developers;
  const heading = input.username ?? uuid;
  const facts = [
    { label: strings.uuidLabel, value: `<code>${escapeHtml(uuid)}</code>` },
    ...(developer === undefined
      ? []
      : [
          { label: strings.roleLabel, value: escapeHtml(roleLabel(developer, input.ownerUuid)) },
          {
            label: strings.appsLabel,
            value: `<a href="${escapeHtml(searchPath(ALL_APPLICATIONS_PATH, { q: uuid }))}">${escapeHtml(strings.appCount(developer.appCount))}</a>`,
          },
          { label: strings.createdLabel, value: renderDate(developer.createdAt) },
          ...(developer.blockedAt === undefined
            ? []
            : [{ label: strings.blockedOnLabel, value: renderDate(developer.blockedAt) }]),
        ]),
  ];
  return renderConsolePage({
    content: `<header class="console-profile">
          ${renderFace(uuid)}
          <h1>${escapeHtml(heading)}</h1>${developer?.verified === true ? renderDeveloperBadge() : ''}
        </header>
        ${renderNotice(input.notice)}
        ${renderFacts(facts)}
        ${renderControls(input)}`,
    location: { section: 'developers' },
    title: heading,
    viewer: input.viewer,
  });
}

function renderControls(input: DeveloperPageInput): string {
  const { developer, uuid, viewer } = input;
  const strings = english.developer.developers;
  if (isOwner(uuid, input.ownerUuid)) {
    return `<p>${escapeHtml(strings.ownerLead)}</p>`;
  }
  if (developer?.blockedAt !== undefined) {
    return `<section class="console-section" aria-labelledby="block-heading">
          <h2 id="block-heading">${escapeHtml(strings.blockedHeading)}</h2>
          <p>${escapeHtml(strings.blockedLead)}</p>
          <form class="button-row" action="${developerPath(uuid, 'unblock')}" method="post">
            ${csrfField(viewer)}
            <button class="button" type="submit">${escapeHtml(strings.unblockAction)}</button>
          </form>
        </section>`;
  }
  const role = developer?.role ?? 'developer';
  return `<section class="console-section" aria-labelledby="role-heading">
          <h2 id="role-heading">${escapeHtml(strings.roleLabel)}</h2>
          <p>${escapeHtml(developer === undefined ? strings.unregisteredLead : strings.roleLead)}</p>
          <form class="console-role" action="${developerPath(uuid, 'role')}" method="post">
            ${csrfField(viewer)}
            <label class="visually-hidden" for="developer-role">${escapeHtml(strings.roleLabel)}</label>
            <select id="developer-role" name="role">
              <option value="developer"${role === 'developer' ? ' selected' : ''}>${escapeHtml(strings.developerRole)}</option>
              <option value="admin"${role === 'admin' ? ' selected' : ''}>${escapeHtml(strings.adminRole)}</option>
            </select>
            <button class="button button-secondary" type="submit">${escapeHtml(strings.roleSaveAction)}</button>
          </form>
        </section>
        ${developer === undefined ? '' : renderLabelSection(developer, viewer)}
        <section class="console-section console-danger" aria-labelledby="block-heading">
          <h2 id="block-heading">${escapeHtml(strings.blockAction)}</h2>
          <p>${escapeHtml(strings.blockLead)}</p>
          <div class="button-row">
            <a class="button button-danger" href="${developerPath(uuid, 'block')}">${escapeHtml(strings.blockAction)}</a>
          </div>
        </section>`;
}

function renderLabelSection(developer: DeveloperListEntry, viewer: ConsoleViewer): string {
  const strings = english.developer.developers;
  return `<section class="console-section" aria-labelledby="label-heading">
          <h2 id="label-heading">${escapeHtml(strings.verifiedBadge)}</h2>
          <p>${escapeHtml(strings.labelLead)}</p>
          <form class="button-row" action="${developerPath(developer.uuid, 'verification')}" method="post">
            ${csrfField(viewer)}
            <button class="button button-secondary" type="submit" name="decision" value="${developer.verified ? 'revoke' : 'verify'}">${escapeHtml(developer.verified ? strings.labelRemoveAction : strings.labelAddAction)}</button>
          </form>
        </section>`;
}

function renderDeveloperBadge(): string {
  return renderVerificationBadge({
    kind: 'developer',
    label: english.developer.developers.verifiedBadge,
    state: 'verified',
  });
}

function roleLabel(developer: DeveloperListEntry, ownerUuid: string | undefined): string {
  const strings = english.developer.developers;
  if (developer.blockedAt !== undefined) {
    return strings.blockedLabel;
  }
  if (isOwner(developer.uuid, ownerUuid)) {
    return strings.ownerRole;
  }
  return developer.role === 'admin' ? strings.adminRole : strings.developerRole;
}

/** The repository refuses to demote or block the configured owner. This only hides the controls. */
function isOwner(uuid: string, ownerUuid: string | undefined): boolean {
  return uuid === ownerUuid?.toLowerCase();
}
