import type { FastifyInstance } from 'fastify';

import {
  appVerificationDecisionSchema,
  appVerificationNoteSchema,
  type AppVerificationDecision,
} from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { developerAppVerificationRateLimit } from '../rate-limit.js';
import {
  developerAppVerificationDecisionRouteSchema,
  developerAppVerificationRemoveRouteSchema,
  developerAppVerificationRequestRouteSchema,
  developerAppVerificationRouteSchema,
  developerReviewsRouteSchema,
} from '../schemas.js';
import { renderReviewQueuePage } from './admin-app-pages.js';
import { renderRemoveVerificationPage } from './confirm-pages.js';
import {
  findOwnerName,
  findOwnerNames,
  loadViewer,
  readStringField,
  requireApplication,
  requireSession,
  sendPage,
  type AppParams,
  type CsrfBody,
  type DeveloperRoutesOptions,
} from './context.js';
import {
  noticeUrl,
  shownNotice,
  type ConsoleNotice,
  type NoticeQuery,
  type ReviewOrigin,
} from './notices.js';
import { REVIEWS_PATH } from './paths.js';
import { renderVerificationPage } from './verification-page.js';

interface VerificationRequestBody extends CsrfBody {
  readonly note?: string;
}

interface VerificationDecisionBody extends CsrfBody {
  readonly decision: AppVerificationDecision;
  readonly origin: ReviewOrigin;
  readonly revision: string;
}

export function registerConsoleReviewRoutes(
  server: FastifyInstance,
  options: DeveloperRoutesOptions,
): void {
  server.get<{ Params: AppParams; Querystring: NoticeQuery }>(
    '/developers/apps/:id/verification',
    { schema: developerAppVerificationRouteSchema },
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
        renderVerificationPage({
          ...shownNotice('verification', request.query),
          ...(await findOwnerName(options, viewer, app)),
          app,
          viewer,
        }),
      );
    },
  );

  server.post<{ Body: VerificationRequestBody; Params: AppParams }>(
    '/developers/apps/:id/verification',
    {
      attachValidation: true,
      config: { rateLimit: developerAppVerificationRateLimit },
      schema: developerAppVerificationRequestRouteSchema,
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
      if (app.verification !== 'none') {
        await reply.redirect(noticeUrl('verification', 'decision-outdated', app.id), 303);
        return;
      }
      const typed = readStringField(request.body, 'note') ?? '';
      // Line breaks and outer spaces of a text area are layout, and the stored note is one line.
      const note = typed.trim().replaceAll(/\s*\n\s*/gu, ' ');
      const parsedNote = note.length === 0 ? undefined : appVerificationNoteSchema.safeParse(note);
      if (request.validationError !== undefined || parsedNote?.success === false) {
        const viewer = await loadViewer(options, session);
        const rejected = { error: english.developer.review.noteError, note: typed };
        await sendPage(reply, renderVerificationPage({ app, rejected, viewer }), 400);
        return;
      }
      const outcome = await options.appManager.requestVerification(
        app.id,
        session.userUuid,
        parsedNote?.data,
      );
      if (outcome !== 'applied') {
        await reply.redirect(noticeUrl('verification', 'decision-outdated', app.id), 303);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          event: 'developer_app_verification_requested',
        },
        'Developer requested application verification',
      );
      await reply.redirect(noticeUrl('verification', 'verification-requested', app.id), 303);
    },
  );

  server.get<{ Querystring: NoticeQuery }>(
    REVIEWS_PATH,
    { schema: developerReviewsRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireAdministrator(session);
      const [viewer, pending] = await Promise.all([
        loadViewer(options, session),
        options.appManager.listPendingReview(),
      ]);
      await sendPage(
        reply,
        renderReviewQueuePage({
          ...shownNotice('reviews', request.query),
          pending,
          playerNames: await findOwnerNames(options, pending.apps),
          viewer,
        }),
      );
    },
  );

  server.get<{ Params: AppParams }>(
    '/developers/admin/apps/:id/verification/remove',
    { schema: developerAppVerificationRemoveRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireAdministrator(session);
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      if (app.verification !== 'verified') {
        await reply.redirect(noticeUrl('verification', 'decision-outdated', app.id), 303);
        return;
      }
      const viewer = await loadViewer(options, session);
      const { ownerName } = await findOwnerName(options, viewer, app);
      await sendPage(reply, renderRemoveVerificationPage(app, viewer, ownerName));
    },
  );

  server.post<{ Body: VerificationDecisionBody; Params: AppParams }>(
    '/developers/admin/apps/:id/verification',
    { attachValidation: true, schema: developerAppVerificationDecisionRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, readStringField(request.body, 'csrfToken'));
      options.authentication.requireAdministrator(session);
      const appId = request.params.id;
      const fromQueue = readStringField(request.body, 'origin') === 'queue';
      const returnTo = (notice: ConsoleNotice<'reviews'>): string =>
        fromQueue ? noticeUrl('reviews', notice) : noticeUrl('verification', notice, appId);
      const decision = appVerificationDecisionSchema.safeParse(
        readStringField(request.body, 'decision'),
      );
      if (request.validationError !== undefined || !decision.success) {
        await reply.redirect(returnTo('invalid-form'), 303);
        return;
      }
      const outcome = await options.appManager.decideVerification(
        appId,
        decision.data,
        Number(request.body.revision),
      );
      if (outcome !== 'applied') {
        await reply.redirect(returnTo('decision-outdated'), 303);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          appId,
          audit: true,
          decision: decision.data,
          event: 'admin_app_verification_decided',
        },
        'Administrator changed application verification',
      );
      await reply.redirect(
        decision.data === 'revoke'
          ? noticeUrl('verification', 'verification-revoked', appId)
          : returnTo(
              decision.data === 'approve' ? 'verification-approved' : 'verification-rejected',
            ),
        303,
      );
    },
  );
}
