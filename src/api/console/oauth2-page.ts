import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderTitleRow } from '../ui/title-row.js';
import { clientTypeLabel, renderAppStatus } from './app-view.js';
import { copyableClientIdFact, renderFacts } from './facts.js';
import { renderRedirectUrisField } from './fields.js';
import { csrfField } from './markup.js';
import { renderNotice, reviewLossOf, type ShownNotice } from './notices.js';
import { renderPanel, renderPanelFoot, renderPanelNote, renderSetting } from './panel.js';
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
  const secret =
    app.clientType === 'confidential'
      ? `<div class="console-control"><span>${escapeHtml(strings.secretHidden)}</span><a class="button button-secondary" href="${applicationPath(app.id, 'secret')}">${escapeHtml(strings.secretResetAction)}</a></div>`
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
  const redirects = `<form action="${applicationPath(app.id, 'redirects')}" method="post">
            ${csrfField(viewer)}
            <div class="console-panel-body">
            ${renderRedirectUrisField({
              ...(input.rejected === undefined ? {} : { error: input.rejected.error, focus: true }),
              label: strings.redirectsLabel,
              value: input.rejected?.redirectUris ?? app.redirectUris.join('\n'),
            })}
            </div>
            ${renderPanelFoot(
              `<button class="button" type="submit">${escapeHtml(strings.redirectsSaveAction)}</button>`,
              lost === undefined ? '' : renderPanelNote(english.developer.app.reviewWarning[lost]),
            )}
          </form>`;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderNotice(input.notice)}
        ${renderPanel({
          content: renderFacts(facts),
          heading: strings.credentialsHeading,
          headingId: 'credentials-heading',
        })}
        ${renderPanel({
          content: redirects,
          heading: english.developer.app.redirectLabel,
          headingId: 'redirects-heading',
          lead: strings.redirectsLead,
        })}
        ${renderSetting({
          control: `<div class="console-control">
            <span>${escapeHtml(app.skinVerificationEnabled ? skin.on : skin.off)}</span>
            <a class="button button-secondary" href="${applicationPath(app.id, 'skin-verification')}">${escapeHtml(app.skinVerificationEnabled ? skin.disableAction : skin.enableAction)}</a>
          </div>`,
          heading: strings.methodsHeading,
          headingId: 'methods-heading',
          lead: strings.methodsLead,
        })}`,
    copyButtons: true,
    location: { app, section: 'oauth2' },
    title: strings.heading,
    viewer,
  });
}
