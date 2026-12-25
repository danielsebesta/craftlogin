import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderCopyButton } from '../ui/copy-button.js';
import { renderTitleRow } from '../ui/title-row.js';
import { clientIdFact, nameFact, renderFacts } from './facts.js';
import { applicationPath } from './paths.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

/** The only moment a secret is readable. The page has to ask the shell for the copy script. */
export function renderNewSecret(clientSecret: string): string {
  const strings = english.developer.app;
  const copy = renderCopyButton({ subject: strings.secretLabel, target: '#client-secret' });
  return `<div class="card console-secret">
          <p class="field-label">${escapeHtml(strings.newSecretLabel)}</p>
          <div class="console-copy"><code id="client-secret">${escapeHtml(clientSecret)}</code>${copy}</div>
        </div>`;
}

export function renderSecretResetPage(
  app: ManagedApp,
  clientSecret: string,
  viewer: ConsoleViewer,
): string {
  const strings = english.developer.secretReset;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading, lead: strings.lead })}
        ${renderFacts([nameFact(app), clientIdFact(app)])}
        ${renderNewSecret(clientSecret)}
        <div class="button-row">
          <a class="button" href="${applicationPath(app.id, 'oauth2')}">${escapeHtml(strings.doneAction)}</a>
        </div>`,
    copyButtons: true,
    location: { app, section: 'oauth2' },
    title: strings.heading,
    viewer,
  });
}
