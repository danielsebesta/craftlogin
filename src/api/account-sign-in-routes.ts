import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify';

import { ACCOUNT_CLIENT_ID, accountCallbackUrl } from '../developers/console-client.js';
import { getErrorKind } from '../logging/error-kind.js';
import type { AccountSession } from './account-session.js';
import {
  clearAccountOAuthCookie,
  readAccountOAuthCookie,
  setAccountOAuthCookie,
} from './developer-cookies.js';
import {
  assertConsoleAuthentication,
  consoleAuthorizeUrl,
  consoleStatesEqual,
  createConsoleOidcTransaction,
  exchangeConsoleCode,
  fetchConsoleSubject,
  type ConsoleOidcEndpoints,
} from './developer-oidc-login.js';
import { accountCallbackRateLimit, accountSignInRateLimit } from './rate-limit.js';
import { accountCallbackRouteSchema, accountSignInRouteSchema } from './schemas.js';

interface AccountCallbackQuery {
  readonly code?: string;
  readonly error?: string;
  readonly error_description?: string;
  readonly iss?: string;
  readonly state?: string;
}

export interface AccountSignInRoutesOptions {
  readonly fetchImplementation?: typeof fetch;
  readonly httpPort: number;
  readonly issuer: string;
  readonly logger: Pick<FastifyBaseLogger, 'warn'>;
  readonly readSession: (request: FastifyRequest) => Promise<AccountSession | undefined>;
}

/**
 * Sign-in for the account page, through the standard authorization flow. The provider
 * session is what `/account` reads, so the callback grants nothing itself: it only checks
 * the result, drops the tokens and sends the browser back.
 */
export function registerAccountSignInRoutes(
  server: FastifyInstance,
  options: AccountSignInRoutesOptions,
): void {
  // The exchange goes to the loopback listener, so no TLS trust is needed server-to-server.
  const loopback = `http://127.0.0.1:${options.httpPort.toString()}`;
  const endpoints: ConsoleOidcEndpoints = {
    authorizationEndpoint: `${options.issuer}/oauth2/authorize`,
    clientId: ACCOUNT_CLIENT_ID,
    ...(options.fetchImplementation === undefined
      ? {}
      : { fetchImplementation: options.fetchImplementation }),
    redirectUri: accountCallbackUrl(options.issuer),
    scope: 'openid profile',
    tokenEndpoint: `${loopback}/oauth2/token`,
    userInfoEndpoint: `${loopback}/oauth2/userinfo`,
  };

  server.get(
    '/account/login',
    { config: { rateLimit: accountSignInRateLimit }, schema: accountSignInRouteSchema },
    async (request, reply): Promise<void> => {
      void reply.header('cache-control', 'no-store');
      if ((await options.readSession(request)) !== undefined) {
        await reply.redirect('/account', 303);
        return;
      }
      const { challenge, state, verifier } = createConsoleOidcTransaction();
      setAccountOAuthCookie(reply, { state, verifier });
      await reply.redirect(consoleAuthorizeUrl(endpoints, state, challenge), 303);
    },
  );

  server.get<{ Querystring: AccountCallbackQuery }>(
    '/account/callback',
    { config: { rateLimit: accountCallbackRateLimit }, schema: accountCallbackRouteSchema },
    async (request, reply): Promise<void> => {
      void reply.header('cache-control', 'no-store');
      const stored = readAccountOAuthCookie(request);
      clearAccountOAuthCookie(reply);
      const { code, error, iss, state } = request.query;
      if (
        error !== undefined ||
        (iss !== undefined && iss !== options.issuer) ||
        stored === undefined ||
        state === undefined ||
        code === undefined ||
        !consoleStatesEqual(stored.state, state)
      ) {
        await reply.redirect('/account?signin=failed', 303);
        return;
      }
      try {
        const tokens = await exchangeConsoleCode(endpoints, code, stored.verifier, request.ip);
        const subject = await fetchConsoleSubject(endpoints, tokens.accessToken, request.ip);
        assertConsoleAuthentication(tokens.idToken, subject);
      } catch (failure: unknown) {
        options.logger.warn({ errorKind: getErrorKind(failure) }, 'Account sign-in failed');
        // A page with a button, not a new attempt: a lasting failure would loop.
        await reply.redirect('/account?signin=failed', 303);
        return;
      }
      await reply.redirect('/account', 303);
    },
  );
}
