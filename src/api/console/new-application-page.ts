import { english } from '../../locales/en.js';
import type { RegisteredApp } from '../app-registration.js';
import { escapeHtml } from '../html.js';
import { renderIcon } from '../ui/icons.js';
import { renderTitleRow } from '../ui/title-row.js';
import type { ApplicationFormErrors, ApplicationFormValues } from './application-form.js';
import { copyableClientIdFact, nameFact, newSecretFact, renderFacts } from './facts.js';
import { renderField, renderRedirectUrisField } from './fields.js';
import { csrfField, renderEmptyState } from './markup.js';
import { renderFailure } from './notices.js';
import { renderPanelFoot } from './panel.js';
import { applicationPath, APPLICATIONS_PATH } from './paths.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface NewApplicationPageInput {
  readonly errors?: ApplicationFormErrors;
  readonly values?: ApplicationFormValues;
  readonly viewer: ConsoleViewer;
}

export function renderNewApplicationPage(input: NewApplicationPageInput): string {
  const strings = english.developer.app;
  const newApp = english.developer.newApp;
  const errors = input.errors ?? {};
  const values = input.values ?? { clientType: 'public', name: '', redirectUris: '' };
  const name = renderField({
    ...(errors.name === undefined ? {} : { error: errors.name, focus: true }),
    control: (attributes): string =>
      `<input ${attributes} name="name" required maxlength="100" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(strings.namePlaceholder)}" value="${escapeHtml(values.name)}">`,
    hint: strings.nameHint,
    id: 'app-name',
    label: strings.nameLabel,
  });
  const redirectUris = renderRedirectUrisField({
    ...(errors.redirectUris === undefined
      ? {}
      : { error: errors.redirectUris, focus: errors.name === undefined }),
    label: strings.redirectLabel,
    value: values.redirectUris,
  });
  return renderConsolePage({
    content: `${renderTitleRow({ heading: newApp.heading, lead: newApp.lead })}
        ${renderFailure(errors.form)}
        <form class="card console-panel" action="/developers/apps" method="post">
          ${csrfField(input.viewer)}
          <div class="console-panel-body">
          ${name}
          <fieldset class="field">
            <legend class="field-label">${escapeHtml(strings.typeLabel)}</legend>
            <div class="choice-group console-choices">
              ${renderClientType('public', values.clientType, strings.publicLabel, strings.publicHelp)}
              ${renderClientType('confidential', values.clientType, strings.confidentialLabel, strings.confidentialHelp)}
            </div>
          </fieldset>
          ${redirectUris}
          </div>
          ${renderPanelFoot(`<button class="button" type="submit">${escapeHtml(newApp.createAction)}</button>
              <a class="button button-secondary" href="${APPLICATIONS_PATH}">${escapeHtml(english.developer.confirm.cancel)}</a>`)}
        </form>`,
    location: { section: 'applications' },
    title: newApp.heading,
    viewer: input.viewer,
  });
}

/** Shown instead of the form once a developer owns the maximum number of applications. */
export function renderApplicationLimitPage(viewer: ConsoleViewer): string {
  const strings = english.developer.newApp;
  return renderConsolePage({
    content: `${renderTitleRow({ heading: strings.heading })}
        ${renderEmptyState(
          'briefcase',
          english.api.errors.appLimitReached,
          `<a class="button" href="${APPLICATIONS_PATH}">${escapeHtml(strings.limitAction)}</a>`,
        )}`,
    location: { section: 'applications' },
    title: strings.heading,
    viewer,
  });
}

export function renderCreatedApplicationPage(app: RegisteredApp, viewer: ConsoleViewer): string {
  const strings = english.developer.newApp;
  const confidential = app.clientSecret !== undefined;
  const facts = [
    nameFact(app),
    copyableClientIdFact(app),
    ...(app.clientSecret === undefined ? [] : [newSecretFact(app.clientSecret)]),
  ];
  return renderConsolePage({
    content: `${renderTitleRow({
      heading: strings.createdHeading,
      lead: confidential ? strings.createdConfidential : strings.createdPublic,
    })}
        <div class="card console-panel">
          ${renderFacts(facts)}
          ${renderPanelFoot(`<a class="button" href="${applicationPath(app.id)}">${escapeHtml(strings.openAction)}</a>
              <a class="button button-secondary" href="/docs/#quickstart">${renderIcon('bookOpen', 'button-icon')}${escapeHtml(strings.quickstartAction)}</a>`)}
        </div>`,
    copyButtons: true,
    location: { section: 'applications' },
    title: strings.createdHeading,
    viewer,
  });
}

function renderClientType(
  value: 'confidential' | 'public',
  selected: 'confidential' | 'public',
  title: string,
  hint: string,
): string {
  return `<label class="choice">
                <input type="radio" name="clientType" value="${value}"${value === selected ? ' checked' : ''}>
                <span><span class="choice-title">${escapeHtml(title)}</span><span class="choice-hint">${escapeHtml(hint)}</span></span>
              </label>`;
}
