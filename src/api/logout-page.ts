import { english } from '../locales/en.js';
import type { LogoutSourceRenderer, PostLogoutSuccessRenderer } from '../oauth/provider.js';
import { DEVELOPER_SESSION_COOKIE } from './developer-cookies.js';
import { escapeHtml } from './html.js';
import { PAGE_CONTENT_SECURITY_POLICY } from './page-csp.js';
import { renderLinkedText } from './ui/linked-text.js';
import { HOME_ACTION, renderMessageFacts } from './ui/message-card.js';
import { renderOAuthErrorPage, type OAuthErrorPageInput } from './ui/oauth-error-page.js';

type LogoutPageContext = Pick<Parameters<LogoutSourceRenderer>[0], 'body' | 'set' | 'type'>;

export interface SignedOutPageInput {
  /** True while the Developer Console may still be open in this browser. */
  readonly consoleSession: boolean;
}

/**
 * Asks before the provider ends the session. Staying is a plain link: submitting the
 * provider's form without `logout` would still disconnect the application that asked.
 */
export const renderLogoutPage = ((context: LogoutPageContext, form: string): void => {
  const strings = english.logout;
  sendPage(context, {
    action: {
      form: 'op.logoutForm',
      kind: 'submit',
      label: strings.confirm,
      name: 'logout',
      primary: true,
      value: 'yes',
    },
    // One element, because the form has no height but would add a gap of its own.
    content: `<div>${renderMessageFacts([
      { content: escapeHtml(strings.consequences.session), icon: 'link' },
      {
        content: renderLinkedText(strings.consequences.offline, {
          account: { href: '/account', label: strings.accountLinkLabel },
        }),
        icon: 'clock',
      },
    ])}${form}</div>`,
    heading: strings.heading,
    lead: strings.body,
    secondaryAction: { href: '/oauth2/logout/success', kind: 'link', label: strings.decline },
    title: strings.title,
    tone: 'neutral',
  });
}) satisfies LogoutSourceRenderer;

/**
 * The provider sends the browser here after confirming and after declining, and anyone can
 * link to it, so the session decides what the page says.
 */
export const renderLogoutSuccessPage = (async (context): Promise<void> => {
  const session = await context.oidc.provider.Session.get(context);
  if (session.accountId === undefined) {
    renderSignedOutPage(context, {
      consoleSession:
        context.cookies.get(DEVELOPER_SESSION_COOKIE, { signed: false }) !== undefined,
    });
  } else {
    renderStillSignedInPage(context);
  }
}) satisfies PostLogoutSuccessRenderer;

export function renderSignedOutPage(context: LogoutPageContext, input: SignedOutPageInput): void {
  const strings = english.logoutSuccess;
  sendPage(context, {
    action: HOME_ACTION,
    heading: strings.heading,
    lead: input.consoleSession ? `${strings.body} ${strings.consoleNote}` : strings.body,
    leadLinks: { console: { href: '/developers', label: strings.consoleLinkLabel } },
    title: strings.title,
    tone: 'success',
  });
}

export function renderStillSignedInPage(context: LogoutPageContext): void {
  const strings = english.logout.declined;
  sendPage(context, {
    action: { href: '/account', kind: 'link', label: strings.accountAction },
    heading: strings.heading,
    lead: strings.body,
    title: strings.title,
    tone: 'neutral',
  });
}

function sendPage(
  context: LogoutPageContext,
  page: Omit<OAuthErrorPageInput, 'brand' | 'footer'>,
): void {
  context.set('cache-control', 'no-store');
  context.set('content-security-policy', PAGE_CONTENT_SECURITY_POLICY);
  context.set('referrer-policy', 'no-referrer');
  context.set('x-content-type-options', 'nosniff');
  context.set('x-frame-options', 'DENY');
  context.type = 'html';
  context.body = renderOAuthErrorPage({
    ...page,
    brand: english.interaction.brand,
    footer: english.interaction.footer,
  });
}
