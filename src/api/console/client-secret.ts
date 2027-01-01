import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderTitleRow } from '../ui/title-row.js';
import { clientIdFact, nameFact, newSecretFact, renderFacts } from './facts.js';
import { renderPanelFoot } from './panel.js';
import { applicationPath } from './paths.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export function renderSecretResetPage(
  app: ManagedApp,
  clientSecret: string,
  viewer: ConsoleViewer,
): string {
  const strings = english.developer.secretReset;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        <div class="card console-panel">
          ${renderFacts([nameFact(app), clientIdFact(app), newSecretFact(clientSecret)])}
          ${renderPanelFoot(`<a class="button" href="${applicationPath(app.id, 'oauth2')}">${escapeHtml(strings.doneAction)}</a>`)}
        </div>`,
    copyButtons: true,
    location: { app, section: 'oauth2' },
    title: strings.heading,
    viewer,
  });
}
