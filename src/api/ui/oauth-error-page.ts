import { renderPageDocument } from './document.js';
import { renderMessageCard, type MessageAction, type MessageCardInput } from './message-card.js';

export interface OAuthErrorPageInput extends Omit<MessageCardInput, 'actions' | 'tone'> {
  readonly action?: MessageAction;
  readonly brand: string;
  readonly footer: string;
  readonly secondaryAction?: MessageAction;
  readonly title: string;
  readonly tone?: MessageCardInput['tone'];
}

/** The message card on a page of its own, without navigation. */
export function renderOAuthErrorPage(input: OAuthErrorPageInput): string {
  const { action, brand, footer, secondaryAction, title, tone = 'danger', ...card } = input;
  const actions = [action, secondaryAction].filter(
    (candidate): candidate is MessageAction => candidate !== undefined,
  );
  return renderPageDocument({
    content: renderMessageCard({ ...card, actions, tone }),
    footer: [footer],
    header: { brand },
    layout: 'narrow',
    mainClass: 'page-column signin',
    ...(actions.some((candidate): boolean => candidate.kind === 'back')
      ? { script: '/assets/interaction.js' }
      : {}),
    stylesheet: '/assets/interaction.css',
    title,
  });
}
