import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderDate } from '../ui/dates.js';
import { renderTitleRow } from '../ui/title-row.js';
import { renderAppStatus } from './app-view.js';
import { renderReviewFacts, renderReviewForm } from './review.js';
import { renderField, textAreaContent } from './fields.js';
import { csrfField } from './markup.js';
import { renderNotice, type ShownNotice } from './notices.js';
import { administeredApplicationPath, applicationPath } from './paths.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface VerificationPageInput {
  readonly app: ManagedApp;
  readonly notice?: ShownNotice<'verification'>;
  /** Stored name of the owner. Only administrators see the owner. */
  readonly ownerName?: string;
  /** A rejected request: the note as typed and what is wrong with it. */
  readonly rejected?: { readonly error: string; readonly note: string };
  readonly viewer: ConsoleViewer;
}

export function renderVerificationPage(input: VerificationPageInput): string {
  const { app, viewer } = input;
  const strings = english.developer.review;
  const requested =
    app.verificationRequestedAt === undefined
      ? ''
      : `${escapeHtml(strings.requestedOn)} ${renderDate(app.verificationRequestedAt)}. `;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderNotice(input.notice)}
        <section class="console-section" aria-labelledby="status-heading">
          <h2 id="status-heading">${escapeHtml(english.developer.app.statusLabel)}</h2>
          <p>${renderAppStatus(app)}</p>
          <p>${requested}${escapeHtml(strings.status[app.verification])}</p>
        </section>
        ${viewer.role === 'admin' ? renderDecision(input) : renderRequest(input)}`,
    location: { app, section: 'verification' },
    title: strings.heading,
    viewer,
  });
}

function renderRequest(input: VerificationPageInput): string {
  const { app, viewer } = input;
  const strings = english.developer.review;
  if (app.verification !== 'none') {
    return '';
  }
  return `<section class="console-section" aria-labelledby="request-heading">
          <h2 id="request-heading">${escapeHtml(strings.requestHeading)}</h2>
          <form class="console-form" action="${applicationPath(app.id, 'verification')}" method="post">
            ${csrfField(viewer)}
            ${renderField({
              ...(input.rejected === undefined ? {} : { error: input.rejected.error, focus: true }),
              control: (attributes): string =>
                `<textarea ${attributes} name="note" rows="4" maxlength="500" autocomplete="off" spellcheck="true">${textAreaContent(input.rejected?.note ?? '')}</textarea>`,
              hint: strings.noteHint,
              id: 'verification-note',
              label: strings.noteLabel,
            })}
            <div class="button-row">
              <button class="button" type="submit">${escapeHtml(strings.requestAction)}</button>
            </div>
          </form>
        </section>`;
}

function renderDecision(input: VerificationPageInput): string {
  const { app, viewer } = input;
  const strings = english.developer.review;
  const controls =
    app.verification === 'verified'
      ? `<div class="button-row">
            <a class="button button-danger" href="${administeredApplicationPath(app.id, 'verification/remove')}">${escapeHtml(strings.removeAction)}</a>
          </div>`
      : renderReviewForm(app, viewer, 'application');
  return `<section class="console-section" aria-labelledby="decision-heading">
          <h2 id="decision-heading">${escapeHtml(strings.decisionHeading)}</h2>
          <p>${escapeHtml(strings.decisionLead)}</p>
          ${renderReviewFacts(app, input.ownerName)}
          ${controls}
        </section>`;
}
