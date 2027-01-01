import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';

export interface FieldInput {
  /** Trusted markup of the control. `attributes` connects it to its label, hint and error. */
  readonly control: (attributes: string) => string;
  readonly error?: string;
  /** Opens the page at this field. For the first field that failed. */
  readonly focus?: boolean;
  readonly hint: string;
  readonly id: string;
  readonly label: string;
}

/** Label above the control, hint and error below it. */
export function renderField(input: FieldInput): string {
  const { error, id } = input;
  const attributes = [
    `id="${id}"`,
    `aria-describedby="${error === undefined ? '' : `${id}-error `}${id}-hint"`,
    ...(error === undefined ? [] : ['aria-invalid="true"']),
    ...(input.focus === true ? ['autofocus'] : []),
  ].join(' ');
  const errorLine =
    error === undefined
      ? ''
      : `
            <p class="field-error" id="${id}-error">${escapeHtml(error)}</p>`;
  return `<div class="field">
            <label for="${id}">${escapeHtml(input.label)}</label>
            ${input.control(attributes)}
            <small class="field-hint" id="${id}-hint">${escapeHtml(input.hint)}</small>${errorLine}
          </div>`;
}

/** A browser drops the first line break of a text area, which would shift the line numbers. */
export function textAreaContent(value: string): string {
  return `\n${escapeHtml(value)}`;
}

export function renderRedirectUrisField(input: {
  readonly error?: string;
  readonly focus?: boolean;
  readonly label: string;
  readonly value: string;
}): string {
  const strings = english.developer.app;
  const rows = Math.min(12, Math.max(4, input.value.split('\n').length + 1));
  return renderField({
    ...(input.error === undefined ? {} : { error: input.error }),
    ...(input.focus === undefined ? {} : { focus: input.focus }),
    control: (attributes): string =>
      `<textarea ${attributes} name="redirectUris" required rows="${rows.toString()}" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(strings.redirectPlaceholder)}">${textAreaContent(input.value)}</textarea>`,
    hint: strings.redirectHelp,
    id: 'app-redirects',
    label: input.label,
  });
}
