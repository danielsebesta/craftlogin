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
import { renderPanel, renderPanelFoot } from './panel.js';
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
        <section class="card console-panel console-setting" aria-labelledby="status-heading">
          <div class="console-panel-head">
            <h2 id="status-heading">${escapeHtml(english.developer.app.statusLabel)}</h2>
            <p>${requested}${escapeHtml(strings.status[app.verification])}</p>
          </div>
          ${renderAppStatus(app)}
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
  const form = `<form action="${applicationPath(app.id, 'verification')}" method="post">
            ${csrfField(viewer)}
            <div class="console-panel-body">
            ${renderField({
              ...(input.rejected === undefined ? {} : { error: input.rejected.error, focus: true }),
              control: (attributes): string =>
                `<textarea ${attributes} name="note" rows="4" maxlength="500" autocomplete="off" spellcheck="true">${textAreaContent(input.rejected?.note ?? '')}</textarea>`,
              hint: strings.noteHint,
              id: 'verification-note',
              label: strings.noteLabel,
            })}
            </div>
            ${renderPanelFoot(`<button class="button" type="submit">${escapeHtml(strings.requestAction)}</button>`)}
          </form>`;
  return renderPanel({
    content: form,
    heading: strings.requestHeading,
    headingId: 'request-heading',
  });
}

function renderDecision(input: VerificationPageInput): string {
  const { app, viewer } = input;
  const strings = english.developer.review;
  const controls =
    app.verification === 'verified'
      ? renderPanelFoot(
          `<a class="button button-danger" href="${administeredApplicationPath(app.id, 'verification/remove')}">${escapeHtml(strings.removeAction)}</a>`,
        )
      : renderReviewForm(app, viewer, 'application');
  return renderPanel({
    content: `${renderReviewFacts(app, input.ownerName)}
          ${controls}`,
    heading: strings.decisionHeading,
    headingId: 'decision-heading',
    lead: strings.decisionLead,
  });
}
