import { escapeHtml } from '../html.js';

export interface TitleRowInput {
  /** Trusted markup for the one primary action of the page. */
  readonly action?: string;
  readonly heading: string;
  readonly lead?: string;
}

/** Opening row of a page: its h1, one line of text, and the primary action on the right. */
export function renderTitleRow(input: TitleRowInput): string {
  const action = input.action === undefined ? '' : `\n        ${input.action}`;
  const lead =
    input.lead === undefined ? '' : `\n          <p class="lead">${escapeHtml(input.lead)}</p>`;
  return `<header class="title-row">
        <div class="title-row-text">
          <h1>${escapeHtml(input.heading)}</h1>${lead}
        </div>${action}
      </header>`;
}
