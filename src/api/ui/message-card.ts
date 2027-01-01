import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderIcon, type IconName } from './icons.js';
import { renderLinkedText, type TextLink } from './linked-text.js';

/** Decides the mark above the heading and its colour. */
export type MessageTone = 'danger' | 'neutral' | 'success';

interface MessageActionStyle {
  readonly icon?: IconName;
  readonly label: string;
  /** Draws the filled button of the page, for the next step and never for a way back. */
  readonly primary?: boolean;
}

export type MessageAction =
  | (MessageActionStyle & { readonly kind: 'back' })
  | (MessageActionStyle & { readonly href: string; readonly kind: 'link' })
  | (MessageActionStyle & {
      /** Draws the button in the danger colour, for an action that cannot be undone. */
      readonly danger?: boolean;
      /** The ID of a form elsewhere on the page. */
      readonly form: string;
      readonly kind: 'submit';
      readonly name?: string;
      readonly value?: string;
    });

/** The link to the front page looks and reads the same on every message page. */
export const HOME_ACTION = {
  href: '/',
  icon: 'home',
  kind: 'link',
  label: english.common.homeAction,
} as const satisfies MessageAction;

export interface MessageCardInput {
  /** The main action comes first. */
  readonly actions: readonly MessageAction[];
  /** Trusted markup between the text and the actions. */
  readonly content?: string;
  readonly detail?: { readonly label: string; readonly value: string };
  readonly heading: string;
  readonly lead: string;
  /** Links for tokens such as `{contact}` in the lead. */
  readonly leadLinks?: Readonly<Record<string, TextLink>>;
  /** Small closing line, such as what happened to the data of the attempt. */
  readonly note?: string;
  readonly tone: MessageTone;
}

export interface MessageFact {
  /** Trusted markup. */
  readonly content: string;
  readonly icon: IconName;
}

const TONE_ICONS = {
  danger: 'warning',
  neutral: 'user',
  success: 'check',
} as const satisfies Record<MessageTone, IconName>;

/**
 * The one card for a page that reports an outcome or asks a single question. The page needs
 * `messageCardStyles`.
 */
export function renderMessageCard(input: MessageCardInput): string {
  const { content, detail, note, tone } = input;
  return `      <section class="card consent-card" aria-labelledby="message-heading">
        <div class="consent-title">
          ${renderIcon(TONE_ICONS[tone], `message-icon message-icon-${tone}`)}
          <h1 id="message-heading">${escapeHtml(input.heading)}</h1>
          <p class="lead">${renderLinkedText(input.lead, input.leadLinks ?? {})}</p>${
            detail === undefined
              ? ''
              : `
          <p class="field-hint">${escapeHtml(detail.label)}: <code>${escapeHtml(detail.value)}</code></p>`
          }${
            note === undefined
              ? ''
              : `
          <p class="field-hint">${escapeHtml(note)}</p>`
          }
        </div>${content === undefined ? '' : `\n        ${content}`}${renderActions(input.actions)}
      </section>`;
}

/** What the question on the card is about, one line each. */
export function renderMessageFacts(facts: readonly MessageFact[]): string {
  return `<ul class="message-facts">
          ${facts
            .map(
              (fact): string =>
                `<li>${renderIcon(fact.icon, 'list-icon')}<span>${fact.content}</span></li>`,
            )
            .join('\n          ')}
        </ul>`;
}

function renderActions(actions: readonly MessageAction[]): string {
  if (actions.length === 0) {
    return '';
  }
  // Going back needs the script, which reveals the button together with its bar.
  const hidden = actions.every((action): boolean => action.kind === 'back') ? ' hidden' : '';
  return `
        <div class="consent-actions"${hidden}>
          ${actions.map(renderAction).join('\n          ')}
        </div>`;
}

function renderAction(action: MessageAction): string {
  const icon = action.icon === undefined ? '' : renderIcon(action.icon, 'button-icon');
  const content = `${icon}${escapeHtml(action.label)}`;
  const plain = action.primary === true ? 'button' : 'button button-secondary';
  switch (action.kind) {
    case 'back':
      return `<button type="button" class="${plain}" data-go-back hidden>${content}</button>`;
    case 'link':
      return `<a class="${plain}" href="${escapeHtml(action.href)}">${content}</a>`;
    case 'submit': {
      const { danger, form, name, value } = action;
      const attributes = Object.entries({ form, name, value })
        .filter((attribute): attribute is [string, string] => attribute[1] !== undefined)
        .map(([attribute, text]): string => ` ${attribute}="${escapeHtml(text)}"`)
        .join('');
      return `<button type="submit" class="${danger === true ? 'button button-danger' : plain}"${attributes}>${content}</button>`;
    }
  }
}
