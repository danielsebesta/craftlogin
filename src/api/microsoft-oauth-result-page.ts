import { english } from '../locales/en.js';
import { HOME_ACTION } from './ui/message-card.js';
import { renderOAuthErrorPage } from './ui/oauth-error-page.js';

export type MicrosoftOAuthResultPageInput =
  | {
      readonly interactionId: string;
      readonly kind: 'ownership-required' | 'rejected' | 'temporarily-unavailable';
    }
  /** The interaction is unknown when the transaction cookie is missing or damaged. */
  | { readonly interactionId?: string; readonly kind: 'expired' };

export function renderMicrosoftOAuthResultPage(input: MicrosoftOAuthResultPageInput): string {
  const strings = english.interaction.microsoft;
  const page = { brand: english.interaction.brand, footer: english.interaction.footer };
  if (input.interactionId === undefined) {
    return renderOAuthErrorPage({
      ...page,
      action: HOME_ACTION,
      heading: strings.expiredHeading,
      lead: strings.expiredLead,
      title: strings.expiredHeading,
    });
  }

  const interactionPath = `/interaction/${encodeURIComponent(input.interactionId)}`;
  if (input.kind === 'expired') {
    return renderOAuthErrorPage({
      ...page,
      action: {
        href: interactionPath,
        kind: 'link',
        label: strings.otherMethodButton,
        primary: true,
      },
      heading: strings.expiredHeading,
      lead: strings.expiredMethodLead,
      title: strings.expiredHeading,
    });
  }

  const { heading, lead } = failureText(input.kind);
  return renderOAuthErrorPage({
    ...page,
    action: {
      href: `${interactionPath}/microsoft/start`,
      icon: 'microsoft',
      kind: 'link',
      label: strings.retryButton,
      primary: true,
    },
    heading,
    lead,
    note: strings.privacyNote,
    secondaryAction: {
      href: interactionPath,
      kind: 'link',
      label: strings.otherMethodButton,
    },
    title: heading,
  });
}

function failureText(kind: 'ownership-required' | 'rejected' | 'temporarily-unavailable'): {
  readonly heading: string;
  readonly lead: string;
} {
  const strings = english.interaction.microsoft;
  switch (kind) {
    case 'ownership-required':
      return { heading: strings.ownershipHeading, lead: strings.ownershipLead };
    case 'rejected':
      return { heading: strings.rejectedHeading, lead: strings.rejectedLead };
    case 'temporarily-unavailable':
      return { heading: strings.unavailableHeading, lead: strings.unavailableLead };
  }
}
