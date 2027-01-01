import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderIcon } from './icons.js';

export interface CopyButtonInput {
  /** Visible label before a click. Defaults to the shared "Copy". */
  readonly label?: string;
  /** Draws the filled button, where copying is the next step of the page. */
  readonly primary?: boolean;
  /** Names what is copied for assistive technology when the label alone does not say it. */
  readonly subject?: string;
  /** Selector of the element whose text is copied. */
  readonly target: string;
}

/**
 * Copy button for `/assets/copy-button.js`. It ships hidden, because it cannot work
 * without that script, and the script reveals it when the browser has a clipboard.
 */
export function renderCopyButton(input: CopyButtonInput): string {
  const strings = english.common.copyButton;
  const label = input.label ?? strings.copy;
  const subject =
    input.subject === undefined
      ? ''
      : `<span class="visually-hidden"> ${escapeHtml(input.subject)}</span>`;
  const style = input.primary === true ? 'button' : 'button button-secondary';
  return `<button type="button" class="${style} copy-button" data-copy-target="${escapeHtml(input.target)}" data-copy-label="${escapeHtml(label)}" data-copied-label="${escapeHtml(strings.copied)}" data-failed-label="${escapeHtml(strings.failed)}" data-failed-message="${escapeHtml(strings.failedMessage)}" hidden><span class="copy-button-content"><span data-copy-idle>${renderIcon('copy', 'button-icon')}</span><span data-copy-done hidden>${renderIcon('check', 'button-icon')}</span><span data-copy-text>${escapeHtml(label)}</span>${subject}</span></button>`;
}
