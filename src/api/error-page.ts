import { english } from '../locales/en.js';
import { HOME_ACTION, type MessageAction } from './ui/message-card.js';
import { renderOAuthErrorPage } from './ui/oauth-error-page.js';

export interface ErrorPageInput {
  /** The public message of the error, never its cause. */
  readonly message: string;
  /** Path of the request, without the query. */
  readonly path: string;
  /** How long a limit still lasts, from the header the reply carries. */
  readonly retryAfterSeconds?: number;
  readonly statusCode: number;
}

/** What a browser gets instead of the JSON error, with one way back into the site. */
export function renderErrorPage(input: ErrorPageInput): string {
  const { message, path, retryAfterSeconds, statusCode } = input;
  const { heading, lead = message } = explanationOf(statusCode, retryAfterSeconds);
  return renderOAuthErrorPage({
    action: wayBack(path),
    brand: english.interaction.brand,
    footer: english.interaction.footer,
    heading,
    lead,
    title: heading,
  });
}

function explanationOf(
  statusCode: number,
  retryAfterSeconds: number | undefined,
): { readonly heading: string; readonly lead?: string } {
  const strings = english.errorPage;
  switch (statusCode) {
    case 403:
      return { heading: strings.forbidden };
    case 404:
      return strings.notFound;
    case 429:
      return { heading: strings.rateLimited.heading, lead: waitOf(retryAfterSeconds) };
    default:
      return statusCode >= 500 ? strings.internal : { heading: strings.rejected };
  }
}

/** Rounded up, so nobody comes back too early. No limit lasts longer than an hour. */
function waitOf(seconds = 60): string {
  const strings = english.errorPage.rateLimited;
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= 1) {
    return strings.minute;
  }
  return minutes < 55 ? strings.minutes(minutes) : strings.hour;
}

/** The start of a section that failed itself is no way back, so it leads to the front page. */
function wayBack(path: string): MessageAction {
  const strings = english.errorPage.wayBack;
  for (const section of [
    { href: '/account', label: strings.account },
    { href: '/developers', label: strings.console },
  ]) {
    if (path.startsWith(`${section.href}/`)) {
      return { ...section, kind: 'link' };
    }
  }
  return HOME_ACTION;
}
