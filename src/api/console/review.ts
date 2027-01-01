import type { AppVerificationDecision, ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { clientIdFact, ownerFact, redirectUrisFact, renderFacts } from './facts.js';
import { csrfField, revisionField } from './markup.js';
import type { ReviewOrigin } from './notices.js';
import { renderPanelFoot } from './panel.js';
import { administeredApplicationPath } from './paths.js';
import type { ConsoleViewer } from './shell.js';

/** What an administrator vouches for, so it is shown wherever a decision is made. */
export function renderReviewFacts(app: ManagedApp, ownerName: string | undefined): string {
  const strings = english.developer.review;
  const note =
    app.verification === 'requested'
      ? [
          {
            label: strings.noteFactLabel,
            value: `<bdi>${escapeHtml(app.verificationNote ?? strings.noNote)}</bdi>`,
          },
        ]
      : [];
  return renderFacts([
    ownerFact(app, ownerName),
    clientIdFact(app),
    redirectUrisFact(app),
    ...note,
  ]);
}

/** Approve, and for a waiting request also Reject. Both send the revision on screen. */
export function renderReviewForm(
  app: ManagedApp,
  viewer: ConsoleViewer,
  origin: ReviewOrigin,
): string {
  const strings = english.developer.review;
  const requested = app.verification === 'requested';
  // The queue repeats this form, and one page has at most one filled button.
  const [approveStyle, rejectStyle] =
    origin === 'queue'
      ? ['button button-secondary', 'button button-quiet']
      : ['button', 'button button-secondary'];
  const button = (decision: AppVerificationDecision, className: string, label: string): string =>
    `<button class="${className}" type="submit" name="decision" value="${decision}">${escapeHtml(label)}<span class="visually-hidden"> <bdi>${escapeHtml(app.name)}</bdi></span></button>`;
  const reject = requested
    ? `
              ${button('reject', rejectStyle, strings.rejectAction)}`
    : '';
  return `<form action="${administeredApplicationPath(app.id, 'verification')}" method="post">
            ${csrfField(viewer)}
            ${revisionField(app)}
            <input type="hidden" name="origin" value="${origin}">
            ${renderPanelFoot(`${button('approve', approveStyle, requested ? strings.approveAction : strings.verifyAction)}${reject}`)}
          </form>`;
}
