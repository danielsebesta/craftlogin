import { english } from '../../locales/en.js';
import { HOME_ACTION } from '../ui/message-card.js';
import { renderOAuthErrorPage } from '../ui/oauth-error-page.js';
import { SIGN_IN_PATH } from './paths.js';

export function renderDeveloperBlockedPage(): string {
  const strings = english.developer.blocked;
  const contact = english.common.contactAddress;
  return renderOAuthErrorPage({
    // Signing in again would lead straight back here, so the page offers no retry.
    action: HOME_ACTION,
    brand: english.developer.navigation.brand,
    footer: english.interaction.footer,
    heading: strings.heading,
    lead: strings.detail,
    leadLinks: { contact: { href: `mailto:${contact}`, label: contact } },
    title: strings.title,
  });
}

/** Stopping here keeps a sign-in that was cancelled, or fails every time, from starting itself again. */
export function renderConsoleSignInFailedPage(): string {
  const strings = english.developer.signInFailed;
  return renderOAuthErrorPage({
    action: { href: SIGN_IN_PATH, kind: 'link', label: strings.retryAction, primary: true },
    brand: english.developer.navigation.brand,
    footer: english.interaction.footer,
    heading: strings.heading,
    lead: strings.lead,
    secondaryAction: HOME_ACTION,
    title: strings.title,
    tone: 'neutral',
  });
}

/** Leaving the console keeps the CraftLogin session, which would open it again without asking. */
export function renderConsoleSignedOutPage(): string {
  const strings = english.developer.signedOut;
  return renderOAuthErrorPage({
    action: {
      href: '/oauth2/logout',
      icon: 'logout',
      kind: 'link',
      label: strings.fullSignOutAction,
      primary: true,
    },
    brand: english.developer.navigation.brand,
    footer: english.interaction.footer,
    heading: strings.heading,
    lead: strings.lead,
    secondaryAction: HOME_ACTION,
    title: strings.title,
    tone: 'success',
  });
}
