import { escapeHtml } from '../html.js';
import { renderIcon } from '../ui/icons.js';

interface PanelHeading {
  readonly heading: string;
  readonly headingId: string;
  readonly lead?: string;
}

export interface PanelInput extends PanelHeading {
  /** Trusted markup of full-width parts: a body, facts, rows, a foot or a form around them. */
  readonly content: string;
}

export interface SettingInput extends PanelHeading {
  /** Trusted markup that stands beside the text on wide screens. */
  readonly control: string;
  /** Sets the panel apart, for an action that takes something away. */
  readonly danger?: boolean;
}

/** One subject of a page: its heading and one line of help, then its parts. */
export function renderPanel(input: PanelInput): string {
  return `<section class="card console-panel" aria-labelledby="${input.headingId}">
          ${renderHead(input)}
          ${input.content}
        </section>`;
}

/** A subject with a single control, as one row. */
export function renderSetting(input: SettingInput): string {
  const danger = input.danger === true ? ' console-danger' : '';
  return `<section class="card console-panel console-setting${danger}" aria-labelledby="${input.headingId}">
          ${renderHead(input)}
          ${input.control}
        </section>`;
}

/**
 * Closing bar of a panel. `actions` is trusted markup with the main action first: wide screens
 * draw it at the right end and phones on top.
 */
export function renderPanelFoot(actions: string, note = ''): string {
  return `<div class="console-panel-foot">${note}
            <div class="console-panel-actions">
              ${actions}
            </div>
          </div>`;
}

/** What a change costs, beside the button that makes it. */
export function renderPanelNote(text: string): string {
  return `
            <p class="console-note">${renderIcon('warning', 'list-icon')}<span>${escapeHtml(text)}</span></p>`;
}

function renderHead(input: PanelHeading): string {
  const lead = input.lead === undefined ? '' : `\n            <p>${escapeHtml(input.lead)}</p>`;
  return `<div class="console-panel-head">
            <h2 id="${input.headingId}">${escapeHtml(input.heading)}</h2>${lead}
          </div>`;
}
