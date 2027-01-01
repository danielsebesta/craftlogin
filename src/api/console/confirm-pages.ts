import type { ManagedApp } from '../../developers/app-management.js';
import type { DeveloperListEntry } from '../../developers/developer-repository.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { clientIdFact, nameFact, ownerFact, renderFacts, type Fact } from './facts.js';
import { csrfField, revisionField } from './markup.js';
import { renderPanelFoot } from './panel.js';
import { administeredApplicationPath, applicationPath, developerPath } from './paths.js';
import { renderConsolePage, type ConsoleLocation, type ConsoleViewer } from './shell.js';

interface ConfirmPage {
  readonly action: { readonly danger: boolean; readonly href: string; readonly label: string };
  readonly body: readonly string[];
  readonly cancelHref: string;
  readonly facts: readonly Fact[];
  /** Trusted markup for hidden fields besides the CSRF token. */
  readonly fields?: string;
  readonly heading: string;
  readonly location: ConsoleLocation;
  readonly viewer: ConsoleViewer;
}

function renderConfirmPage(page: ConfirmPage): string {
  const fields = page.fields === undefined ? '' : `\n            ${page.fields}`;
  return renderConsolePage({
    content: `<section class="card console-confirm" aria-labelledby="confirm-heading">
          <div class="console-panel-head">
            <h1 id="confirm-heading">${escapeHtml(page.heading)}</h1>
            ${page.body.map((line): string => `<p>${escapeHtml(line)}</p>`).join('\n            ')}
          </div>
          ${renderFacts(page.facts)}
          <form action="${page.action.href}" method="post">
            ${csrfField(page.viewer)}${fields}
            ${renderPanelFoot(`<button class="button${page.action.danger ? ' button-danger' : ''}" type="submit">${escapeHtml(page.action.label)}</button>
              <a class="button button-secondary" href="${page.cancelHref}">${escapeHtml(english.developer.confirm.cancel)}</a>`)}
          </form>
        </section>`,
    location: page.location,
    title: page.heading,
    viewer: page.viewer,
  });
}

export function renderDeleteApplicationPage(app: ManagedApp, viewer: ConsoleViewer): string {
  const strings = english.developer.confirm.deleteApp;
  return renderConfirmPage({
    action: { danger: true, href: applicationPath(app.id, 'delete'), label: strings.action },
    body: [strings.body],
    cancelHref: applicationPath(app.id),
    facts: [nameFact(app), clientIdFact(app)],
    heading: strings.heading,
    location: { app, section: 'general' },
    viewer,
  });
}

export function renderResetSecretPage(app: ManagedApp, viewer: ConsoleViewer): string {
  const strings = english.developer.confirm.resetSecret;
  return renderConfirmPage({
    action: { danger: true, href: applicationPath(app.id, 'secret/reset'), label: strings.action },
    body: [strings.body],
    cancelHref: applicationPath(app.id, 'oauth2'),
    facts: [nameFact(app), clientIdFact(app)],
    heading: strings.heading,
    location: { app, section: 'oauth2' },
    viewer,
  });
}

export function renderSkinSignInPage(app: ManagedApp, viewer: ConsoleViewer): string {
  const strings = english.developer.confirm.skin;
  const enabled = app.skinVerificationEnabled;
  return renderConfirmPage({
    action: {
      danger: false,
      href: applicationPath(app.id, 'skin-verification'),
      label: enabled ? strings.disableAction : strings.enableAction,
    },
    body: enabled ? [strings.disableBody] : [strings.enableBody, strings.risk],
    cancelHref: applicationPath(app.id, 'oauth2'),
    facts: [nameFact(app), clientIdFact(app)],
    fields: `<input type="hidden" name="enabled" value="${enabled ? 'false' : 'true'}">`,
    heading: enabled ? strings.disableHeading : strings.enableHeading,
    location: { app, section: 'oauth2' },
    viewer,
  });
}

export function renderRemoveVerificationPage(
  app: ManagedApp,
  viewer: ConsoleViewer,
  ownerName: string | undefined,
): string {
  const strings = english.developer.confirm.removeVerification;
  return renderConfirmPage({
    action: {
      danger: true,
      href: administeredApplicationPath(app.id, 'verification'),
      label: strings.action,
    },
    body: [strings.body],
    cancelHref: applicationPath(app.id, 'verification'),
    facts: [nameFact(app), clientIdFact(app), ownerFact(app, ownerName)],
    fields: `<input type="hidden" name="decision" value="revoke">
            <input type="hidden" name="origin" value="application">
            ${revisionField(app)}`,
    heading: strings.heading,
    location: { app, section: 'verification' },
    viewer,
  });
}

/** `developer` is missing for a player who has never opened the console. */
export function renderBlockDeveloperPage(
  uuid: string,
  viewer: ConsoleViewer,
  developer: DeveloperListEntry | undefined,
  username?: string,
): string {
  const strings = english.developer.confirm.blockDeveloper;
  const name =
    username === undefined
      ? []
      : [{ label: english.developer.developers.nameLabel, value: escapeHtml(username) }];
  return renderConfirmPage({
    action: { danger: true, href: developerPath(uuid, 'block'), label: strings.action },
    body: [...strings.body, ...(uuid === viewer.uuid ? [strings.ownAccount] : [])],
    cancelHref: developerPath(uuid),
    facts: [
      ...name,
      {
        label: english.developer.developers.uuidLabel,
        value: `<code>${escapeHtml(uuid)}</code>`,
      },
      {
        label: english.developer.developers.appsLabel,
        value: (developer?.appCount ?? 0).toString(),
      },
    ],
    heading: strings.heading,
    location: { section: 'developers' },
    viewer,
  });
}
