import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

import type { RedirectUrisOutcome } from '../../developers/app-management.js';
import { ArrivalQueue } from '../../infrastructure/arrival-queue.js';
import { english } from '../../locales/en.js';
import { redirectUriListSchema } from '../../oauth/redirect-uri.js';
import { developerAppUpdateRateLimit } from '../rate-limit.js';
import {
  developerAppOAuth2RouteSchema,
  developerAppRedirectsUpdateRouteSchema,
  developerAppSecretResetRouteSchema,
  developerAppSecretRouteSchema,
  developerAppSkinVerificationRouteSchema,
  developerAppSkinVerificationUpdateRouteSchema,
} from '../schemas.js';
import { describeRedirectUriIssues, parseRedirectUris } from './application-form.js';
import { renderSecretResetPage } from './client-secret.js';
import { renderResetSecretPage, renderSkinSignInPage } from './confirm-pages.js';
import {
  loadViewer,
  readStringField,
  redirectToMissingApplication,
  requireApplication,
  requireSession,
  sendPage,
  type AppParams,
  type CsrfBody,
  type DeveloperRoutesOptions,
} from './context.js';
import { noticeUrl, reviewLossOf, shownNotice, type NoticeQuery } from './notices.js';
import { renderOAuth2Page } from './oauth2-page.js';

interface RedirectUrisBody extends CsrfBody {
  readonly redirectUris: string;
}

interface SkinVerificationBody extends CsrfBody {
  readonly enabled: 'false' | 'true';
}

export function registerConsoleOAuth2Routes(
  server: FastifyInstance,
  options: DeveloperRoutesOptions,
): void {
  const secretResets = new ArrivalQueue();

  server.get<{ Params: AppParams; Querystring: NoticeQuery }>(
    '/developers/apps/:id/oauth2',
    { schema: developerAppOAuth2RouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      const viewer = await loadViewer(options, session);
      await sendPage(
        reply,
        renderOAuth2Page({ ...shownNotice('oauth2', request.query), app, viewer }),
      );
    },
  );

  server.post<{ Body: RedirectUrisBody; Params: AppParams }>(
    '/developers/apps/:id/redirects',
    {
      attachValidation: true,
      config: { rateLimit: developerAppUpdateRateLimit },
      schema: developerAppRedirectsUpdateRouteSchema,
    },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, readStringField(request.body, 'csrfToken'));
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      const redirectUris = readStringField(request.body, 'redirectUris') ?? '';
      const sendRejected = async (error: string): Promise<void> => {
        const viewer = await loadViewer(options, session);
        await sendPage(
          reply,
          renderOAuth2Page({ app, rejected: { error, redirectUris }, viewer }),
          400,
        );
      };
      const uris = parseRedirectUris(redirectUris);
      let outcome: RedirectUrisOutcome;
      try {
        if (request.validationError !== undefined) {
          redirectUriListSchema.parse(uris);
          await sendRejected(english.developer.app.formError);
          return;
        }
        outcome = await options.appManager.updateRedirectUris(
          app.id,
          session.userUuid,
          session.role,
          uris,
        );
      } catch (error: unknown) {
        if (!(error instanceof ZodError)) {
          throw error;
        }
        await sendRejected(describeRedirectUriIssues(error.issues, redirectUris));
        return;
      }
      if (outcome === 'unavailable') {
        await redirectToMissingApplication(reply);
        return;
      }
      if (outcome === 'unchanged') {
        await reply.redirect(noticeUrl('oauth2', 'redirects-unchanged', app.id), 303);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          event: 'developer_app_redirects_updated',
        },
        'Developer updated application redirect URIs',
      );
      await reply.redirect(noticeUrl('oauth2', 'redirects-saved', app.id, reviewLossOf(app)), 303);
    },
  );

  server.get<{ Params: AppParams }>(
    '/developers/apps/:id/skin-verification',
    { schema: developerAppSkinVerificationRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      await sendPage(reply, renderSkinSignInPage(app, await loadViewer(options, session)));
    },
  );

  server.post<{ Body: SkinVerificationBody; Params: AppParams }>(
    '/developers/apps/:id/skin-verification',
    {
      config: { rateLimit: developerAppUpdateRateLimit },
      schema: developerAppSkinVerificationUpdateRouteSchema,
    },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, request.body.csrfToken);
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      const enabled = request.body.enabled === 'true';
      if (
        !(await options.appManager.setSkinVerification(
          app.id,
          session.userUuid,
          session.role,
          enabled,
        ))
      ) {
        await redirectToMissingApplication(reply);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          enabled,
          event: 'developer_app_skin_verification_changed',
        },
        'Developer changed application skin verification',
      );
      await reply.redirect(
        noticeUrl('oauth2', enabled ? 'skin-enabled' : 'skin-disabled', app.id),
        303,
      );
    },
  );

  server.get<{ Params: AppParams }>(
    '/developers/apps/:id/secret',
    { schema: developerAppSecretRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      if (app.clientType !== 'confidential') {
        await reply.redirect(noticeUrl('oauth2', 'secret-unavailable', app.id), 303);
        return;
      }
      await sendPage(reply, renderResetSecretPage(app, await loadViewer(options, session)));
    },
  );

  server.post<{ Body: CsrfBody; Params: AppParams }>(
    '/developers/apps/:id/secret/reset',
    {
      config: { rateLimit: developerAppUpdateRateLimit },
      schema: developerAppSecretResetRouteSchema,
    },
    async (request, reply): Promise<void> => {
      // A browser shows only the answer to the last click of a double click, so that click has
      // to store the last secret. The place is taken before the first await, and waiting for
      // it uses no database connection.
      const turn = secretResets.join(request.params.id);
      try {
        const session = await requireSession(options, request, reply);
        if (session === undefined) {
          return;
        }
        options.authentication.requireCsrf(session, request.body.csrfToken);
        const app = await requireApplication(options, session, reply, request.params.id);
        if (app === undefined) {
          return;
        }
        // Loaded first: a failure after the rotation would lose the only copy of the new secret.
        const viewer = await loadViewer(options, session);
        await turn.ready;
        const reset = await options.appManager.resetSecret(app.id, session.userUuid, session.role);
        if (reset.status !== 'reset') {
          await reply.redirect(noticeUrl('oauth2', `secret-${reset.status}`, app.id), 303);
          return;
        }
        options.logger.info(
          {
            actorUuid: session.userUuid,
            appId: app.id,
            audit: true,
            event: 'developer_app_secret_reset',
          },
          'Developer rotated an application client secret',
        );
        await sendPage(reply, renderSecretResetPage(app, reset.clientSecret, viewer));
      } finally {
        turn.leave();
      }
    },
  );
}
