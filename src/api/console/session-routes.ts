import type { FastifyInstance } from 'fastify';

import { requestSignal } from '../developer-authentication.js';
import { developerSessionRevokeRouteSchema, developerSessionsRouteSchema } from '../schemas.js';
import {
  loadViewer,
  requireSession,
  sendPage,
  type CsrfBody,
  type DeveloperRoutesOptions,
} from './context.js';
import { noticeUrl, shownNotice, type NoticeQuery } from './notices.js';
import { SESSIONS_PATH } from './paths.js';
import { renderSessionsPage } from './sessions-page.js';

interface SessionRevokeBody extends CsrfBody {
  readonly sessionKey: string;
}

export function registerConsoleSessionRoutes(
  server: FastifyInstance,
  options: DeveloperRoutesOptions,
): void {
  server.get<{ Querystring: NoticeQuery }>(
    SESSIONS_PATH,
    { schema: developerSessionsRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      const [viewer, sessions] = await Promise.all([
        loadViewer(options, session),
        options.sessions.list(session.userUuid, session.sessionId, requestSignal(request)),
      ]);
      await sendPage(
        reply,
        renderSessionsPage({ ...shownNotice('sessions', request.query), sessions, viewer }),
      );
    },
  );

  server.post<{ Body: SessionRevokeBody }>(
    '/developers/sessions/revoke',
    { schema: developerSessionRevokeRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, request.body.csrfToken);
      // The service scopes revocation to sessions in the caller's own index,
      // so a foreign key ID is a no-op rather than an information leak.
      const { sessionKey } = request.body;
      if (!(await options.sessions.revokeByKeyId(session.userUuid, sessionKey))) {
        await reply.redirect(noticeUrl('sessions', 'session-not-found'), 303);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          audit: true,
          event: 'developer_session_revoked',
          sessionKeyId: sessionKey,
        },
        'Developer revoked a console session',
      );
      await reply.redirect(noticeUrl('sessions', 'session-revoked'), 303);
    },
  );
}
