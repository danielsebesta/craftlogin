import type { DeveloperSessionView } from '../../developers/session-service.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderDateTime } from '../ui/dates.js';
import { renderRowMeta } from '../ui/row-meta.js';
import { renderTitleRow } from '../ui/title-row.js';
import { describeUserAgent } from '../ui/user-agent.js';
import { csrfField } from './markup.js';
import { renderNotice, type ShownNotice } from './notices.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface SessionsPageInput {
  readonly notice?: ShownNotice<'sessions'>;
  readonly sessions: readonly DeveloperSessionView[];
  readonly viewer: ConsoleViewer;
}

export function renderSessionsPage(input: SessionsPageInput): string {
  const strings = english.developer.sessions;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderNotice(input.notice)}
        <ul class="card row-list console-rows">
${input.sessions.map((session): string => renderSession(session, input.viewer)).join('\n')}
        </ul>`,
    location: { section: 'sessions' },
    title: strings.heading,
    viewer: input.viewer,
  });
}

function renderSession(session: DeveloperSessionView, viewer: ConsoleViewer): string {
  const strings = english.developer.sessions;
  const minutes = Math.max(1, Math.ceil(session.expiresInSeconds / 60));
  const network = session.networkMatch ? strings.sameNetwork : strings.differentNetwork;
  const device = describeUserAgent(session.userAgent);
  const control = session.current
    ? `<span class="app-status">${escapeHtml(strings.currentBadge)}</span>`
    : `<form action="/developers/sessions/revoke" method="post">
              ${csrfField(viewer)}
              <input type="hidden" name="sessionKey" value="${escapeHtml(session.sessionKeyId)}">
              <button class="button button-secondary" type="submit">${escapeHtml(strings.revokeAction)}<span class="visually-hidden"> ${escapeHtml(device)}</span></button>
            </form>`;
  return `          <li>
            <div class="row-list-text">
              <p class="row-list-title" title="${escapeHtml(session.userAgent)}">${escapeHtml(device)}</p>
              ${renderRowMeta([
                escapeHtml(network),
                `${escapeHtml(strings.signedIn)} ${renderDateTime(session.issuedAtMilliseconds)}`,
                escapeHtml(strings.expiresIn(minutes)),
              ])}
            </div>
            ${control}
          </li>`;
}
