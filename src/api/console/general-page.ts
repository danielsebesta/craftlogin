import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderDate } from '../ui/dates.js';
import { renderTitleRow } from '../ui/title-row.js';
import { clientTypeLabel, renderApplicationTile, renderAppStatus } from './app-view.js';
import { copyableClientIdFact, nameFact, ownerFact, renderFacts } from './facts.js';
import { renderField } from './fields.js';
import { csrfField } from './markup.js';
import { renderNotice, reviewLossOf, type ShownNotice } from './notices.js';
import { renderPanel, renderPanelFoot, renderPanelNote, renderSetting } from './panel.js';
import { applicationPath } from './paths.js';
import { renderConsolePage, type ConsoleViewer } from './shell.js';

export interface GeneralPageInput {
  readonly app: ManagedApp;
  readonly iconError?: string;
  readonly notice?: ShownNotice<'general'>;
  /** Stored name of the owner. Only administrators see the owner. */
  readonly ownerName?: string;
  readonly viewer: ConsoleViewer;
}

export function renderGeneralPage(input: GeneralPageInput): string {
  const { app, viewer } = input;
  const strings = english.developer.app;
  const general = english.developer.general;
  const facts = [
    nameFact(app),
    { label: strings.typeLabel, value: escapeHtml(clientTypeLabel(app.clientType)) },
    copyableClientIdFact(app),
    { label: strings.createdLabel, value: renderDate(app.createdAt) },
    { label: strings.statusLabel, value: renderAppStatus(app) },
    ...(viewer.role === 'admin' ? [ownerFact(app, input.ownerName)] : []),
  ];
  return renderConsolePage({
    content: `${renderTitleRow({ heading: general.heading, lead: general.lead })}
        ${renderNotice(input.notice)}
        ${renderPanel({
          content: renderFacts(facts),
          heading: general.factsHeading,
          headingId: 'facts-heading',
        })}
        ${renderIconPanel(input)}
        ${renderSetting({
          control: `<a class="button button-danger" href="${applicationPath(app.id, 'delete')}">${escapeHtml(general.deleteHeading)}</a>`,
          danger: true,
          heading: general.deleteHeading,
          headingId: 'delete-heading',
          lead: general.deleteLead,
        })}`,
    copyButtons: true,
    location: { app, section: 'general' },
    title: general.heading,
    viewer,
  });
}

function renderIconPanel(input: GeneralPageInput): string {
  const { app, viewer } = input;
  const strings = english.developer.general;
  const lost = reviewLossOf(app);
  const hasIcon = app.iconHash !== undefined;
  // The button belongs to the second form, so it can stand beside the upload button.
  const removeButton = hasIcon
    ? `
              <button class="button button-quiet" type="submit" form="icon-remove">${escapeHtml(strings.iconRemoveAction)}</button>`
    : '';
  const removeForm = hasIcon
    ? `
          <form id="icon-remove" action="${applicationPath(app.id, 'icon/delete')}" method="post" hidden>${csrfField(viewer)}</form>`
    : '';
  const upload = `<form action="${applicationPath(app.id, 'icon')}" method="post" enctype="multipart/form-data">
            ${csrfField(viewer)}
            <div class="console-panel-body console-icon">
              ${renderApplicationTile(app)}
              ${renderField({
                ...(input.iconError === undefined ? {} : { error: input.iconError, focus: true }),
                control: (attributes): string =>
                  `<input ${attributes} name="icon" type="file" accept="image/png" required>`,
                hint: strings.iconHint,
                id: 'app-icon',
                label: strings.iconFileLabel,
              })}
            </div>
            ${renderPanelFoot(
              `<button class="button button-secondary" type="submit">${escapeHtml(strings.iconUploadAction)}</button>${removeButton}`,
              lost === undefined ? '' : renderPanelNote(english.developer.app.reviewWarning[lost]),
            )}
          </form>${removeForm}`;
  return renderPanel({
    content: upload,
    heading: strings.iconHeading,
    headingId: 'icon-heading',
  });
}
