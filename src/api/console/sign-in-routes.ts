import type { FastifyInstance } from 'fastify';

import { developerUuidSchema } from '../../developers/developer-repository.js';
import { requestSignal } from '../developer-authentication.js';
import {
  clearConsoleOAuthCookie,
  clearDeveloperSessionCookie,
  DEVELOPER_SESSION_COOKIE,
  readConsoleOAuthCookie,
  setConsoleOAuthCookie,
  setDeveloperSessionCookie,
} from '../developer-cookies.js';
import {
  assertConsoleAuthentication,
  consoleAuthorizeUrl,
  ConsoleOidcError,
  consoleStatesEqual,
  createConsoleOidcTransaction,
  exchangeConsoleCode,
  fetchConsoleSubject,
} from '../developer-oidc-login.js';
import { developerCallbackRateLimit, developerLoginPageRateLimit } from '../rate-limit.js';
import {
  developerCallbackRouteSchema,
  developerLoginPageRouteSchema,
  developerLogoutRouteSchema,
  developerSignedOutRouteSchema,
} from '../schemas.js';
import {
  renderConsoleSignedOutPage,
  renderConsoleSignInFailedPage,
  renderDeveloperBlockedPage,
} from './access-pages.js';
import { sendPage, type CsrfBody, type DeveloperRoutesOptions } from './context.js';
import { APPLICATIONS_PATH, SIGN_IN_PATH, SIGNED_OUT_PATH } from './paths.js';

interface DeveloperCallbackQuery {
  readonly code?: string;
  readonly error?: string;
  readonly error_description?: string;
  readonly iss?: string;
  readonly state?: string;
}

export function registerConsoleSignInRoutes(
  server: FastifyInstance,
  options: DeveloperRoutesOptions,
): void {
  // The console authenticates like any other OAuth client; token exchange and
  // userinfo hit the loopback listener so no TLS trust is needed server-to-server.
  const oidcEndpoints = {
    authorizationEndpoint: `${options.issuer}/oauth2/authorize`,
    clientId: options.consoleClient.clientId,
    ...(options.fetchImplementation === undefined
      ? {}
      : { fetchImplementation: options.fetchImplementation }),
    redirectUri: `${options.issuer}/developers/callback`,
    tokenEndpoint: `http://127.0.0.1:${options.httpPort.toString()}/oauth2/token`,
    userInfoEndpoint: `http://127.0.0.1:${options.httpPort.toString()}/oauth2/userinfo`,
  };

  server.get(
    SIGN_IN_PATH,
    { config: { rateLimit: developerLoginPageRateLimit }, schema: developerLoginPageRouteSchema },
    async (request, reply): Promise<void> => {
      if ((await options.authentication.authenticate(request, reply)) !== undefined) {
        await reply.redirect(APPLICATIONS_PATH, 303);
        return;
      }
      const transaction = createConsoleOidcTransaction();
      setConsoleOAuthCookie(reply, { state: transaction.state, verifier: transaction.verifier });
      await reply.redirect(
        consoleAuthorizeUrl(oidcEndpoints, transaction.state, transaction.challenge),
        303,
      );
    },
  );

  server.get<{ Querystring: DeveloperCallbackQuery }>(
    '/developers/callback',
    { config: { rateLimit: developerCallbackRateLimit }, schema: developerCallbackRouteSchema },
    async (request, reply): Promise<void> => {
      const stored = readConsoleOAuthCookie(request);
      clearConsoleOAuthCookie(reply);
      const { code, error, iss, state } = request.query;
      if (
        error !== undefined ||
        (iss !== undefined && iss !== options.issuer) ||
        stored === undefined ||
        state === undefined ||
        code === undefined ||
        !consoleStatesEqual(stored.state, state)
      ) {
        await sendPage(reply, renderConsoleSignInFailedPage(), 403);
        return;
      }
      try {
        const tokens = await exchangeConsoleCode(oidcEndpoints, code, stored.verifier, request.ip);
        const subject = await fetchConsoleSubject(oidcEndpoints, tokens.accessToken, request.ip);
        assertConsoleAuthentication(tokens.idToken, subject);
        const parsedUuid = developerUuidSchema.safeParse(subject);
        if (!parsedUuid.success) {
          throw new ConsoleOidcError('Console userinfo returned an invalid subject');
        }
        const developer = await options.developers.ensure(parsedUuid.data);
        if (developer === undefined) {
          await sendPage(reply, renderDeveloperBlockedPage(), 403);
          return;
        }
        if (developer.created) {
          options.logger.info(
            { actorUuid: parsedUuid.data, audit: true, event: 'developer_self_registered' },
            'Player became a developer at the first console sign-in',
          );
        }
        const session = await options.sessions.create(
          parsedUuid.data,
          developer.access.role,
          requestSignal(request),
        );
        setDeveloperSessionCookie(reply, session.sessionId, session.expiresInSeconds);
        await reply.redirect(APPLICATIONS_PATH, 303);
      } catch {
        // The access token stays server-side and unlogged.
        options.logger.warn('Developer Console OIDC callback failed');
        await sendPage(reply, renderConsoleSignInFailedPage(), 403);
      }
    },
  );

  server.post<{ Body: CsrfBody }>(
    '/developers/logout',
    { schema: developerLogoutRouteSchema },
    async (request, reply): Promise<void> => {
      // The second click of a double click finds no session any more. The sign-in page would
      // start a new one at once, because the CraftLogin session is still active.
      const session = await options.authentication.authenticate(request, reply);
      if (session !== undefined) {
        options.authentication.requireCsrf(session, request.body.csrfToken);
        await options.authentication.logout(session, reply);
      } else if (request.cookies[DEVELOPER_SESSION_COOKIE] !== undefined) {
        // A form on another site sends no cookie, so it cannot clear a session that is alive.
        clearDeveloperSessionCookie(reply);
      }
      await reply.redirect(SIGNED_OUT_PATH, 303);
    },
  );

  server.get(
    SIGNED_OUT_PATH,
    { schema: developerSignedOutRouteSchema },
    async (_request, reply): Promise<void> => {
      await sendPage(reply, renderConsoleSignedOutPage());
    },
  );
}
