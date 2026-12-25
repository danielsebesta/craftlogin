import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderTitleRow } from '../ui/title-row.js';
import { clientTypeLabel, renderAppStatus } from './app-view.js';
import { copyableClientIdFact, renderFacts } from './facts.js';
import { renderRedirectUrisField } from './fields.js';
import { csrfField } from './markup.js';
import { renderNotice, reviewLossOf, type ShownNotice } from './notices.js';
import { applicationPath } from './paths.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface OAuth2PageInput {
  readonly app: ManagedApp;
  readonly notice?: ShownNotice<'oauth2'>;
  /** A rejected edit: what the developer typed and what is wrong with it. */
  readonly rejected?: { readonly error: string; readonly redirectUris: string };
  readonly viewer: ConsoleViewer;
}

export function renderOAuth2Page(input: OAuth2PageInput): string {
  const { app, viewer } = input;
  const strings = english.developer.oauth2;
  const lost = reviewLossOf(app);
  const warning =
    lost === undefined
      ? ''
      : `
            <p class="console-warning">${escapeHtml(english.developer.app.reviewWarning[lost])}</p>`;
  const secret =
    app.clientType === 'confidential'
      ? `<div class="console-copy"><span>${escapeHtml(strings.secretHidden)}</span><a class="button button-secondary" href="${applicationPath(app.id, 'secret')}">${escapeHtml(strings.secretResetAction)}</a></div>`
      : escapeHtml(strings.secretNone);
  const facts = [
    copyableClientIdFact(app),
    { label: english.developer.app.secretLabel, value: secret },
    {
      label: english.developer.app.typeLabel,
      value: escapeHtml(clientTypeLabel(app.clientType)),
    },
    { label: english.developer.app.statusLabel, value: renderAppStatus(app) },
  ];
  const skin = strings.skin;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderNotice(input.notice)}
        <section class="console-section" aria-labelledby="credentials-heading">
          <h2 id="credentials-heading">${escapeHtml(strings.credentialsHeading)}</h2>
          ${renderFacts(facts)}
        </section>
        <section class="console-section" aria-labelledby="redirects-heading">
          <h2 id="redirects-heading">${escapeHtml(english.developer.app.redirectLabel)}</h2>
          <p>${escapeHtml(strings.redirectsLead)}</p>
          <form class="console-form" action="${applicationPath(app.id, 'redirects')}" method="post">
            ${csrfField(viewer)}
            ${renderRedirectUrisField({
              ...(input.rejected === undefined ? {} : { error: input.rejected.error, focus: true }),
              label: strings.redirectsLabel,
              value: input.rejected?.redirectUris ?? app.redirectUris.join('\n'),
            })}${warning}
            <div class="button-row">
              <button class="button" type="submit">${escapeHtml(strings.redirectsSaveAction)}</button>
            </div>
          </form>
        </section>
        <section class="console-section" aria-labelledby="methods-heading">
          <h2 id="methods-heading">${escapeHtml(strings.methodsHeading)}</h2>
          <p>${escapeHtml(strings.methodsLead)}</p>
          <div class="console-copy">
            <span>${escapeHtml(app.skinVerificationEnabled ? skin.on : skin.off)}</span>
            <a class="button button-secondary" href="${applicationPath(app.id, 'skin-verification')}">${escapeHtml(app.skinVerificationEnabled ? skin.disableAction : skin.enableAction)}</a>
          </div>
        </section>`,
    copyButtons: true,
    location: { app, section: 'oauth2' },
    title: strings.heading,
    viewer,
  });
}
