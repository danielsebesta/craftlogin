import type { FastifyInstance, FastifyReply } from 'fastify';

import { appSearchTextSchema, type ManagedApp } from '../../developers/app-management.js';
import {
  resolveDeveloperIdentifier,
  type ResolvedDeveloper,
} from '../../developers/developer-identifier.js';
import {
  LastAdministratorError,
  OwnerAccessError,
  type DeveloperListEntry,
  type DeveloperRole,
} from '../../developers/developer-repository.js';
import type { Page } from '../../developers/paging.js';
import type { AuthenticatedDeveloperSession } from '../../developers/session-service.js';
import {
  developerAllAppsRouteSchema,
  developerBlockConfirmRouteSchema,
  developerBlockRouteSchema,
  developerDetailRouteSchema,
  developerListRouteSchema,
  developerRoleRouteSchema,
  developerVerificationDecisionRouteSchema,
} from '../schemas.js';
import { renderAllApplicationsPage } from './admin-app-pages.js';
import { renderBlockDeveloperPage } from './confirm-pages.js';
import {
  findOwnerNames,
  loadViewer,
  readStringField,
  requireSession,
  sendPage,
  type CsrfBody,
  type DeveloperRoutesOptions,
} from './context.js';
import { renderDeveloperPage, renderDevelopersPage } from './developers-pages.js';
import { noticeUrl, shownNotice, type ConsoleNotice, type NoticeQuery } from './notices.js';
import { ALL_APPLICATIONS_PATH, DEVELOPERS_PATH } from './paths.js';
import type { BLOCKED_FILTER } from './search.js';

interface ListQuery {
  readonly page?: string;
  readonly q?: string;
}

interface DeveloperListQuery extends ListQuery {
  readonly filter?: typeof BLOCKED_FILTER;
}

interface DeveloperParams {
  readonly uuid: string;
}

interface RoleBody extends CsrfBody {
  readonly role: DeveloperRole;
}

interface LabelDecisionBody extends CsrfBody {
  readonly decision: 'revoke' | 'verify';
}

const NOTHING_FOUND = { items: [], page: 1, pageCount: 1, total: 0 };

export function registerConsoleAdministrationRoutes(
  server: FastifyInstance,
  options: DeveloperRoutesOptions,
): void {
  const ownerUuid = options.ownerUuid?.toLowerCase();
  const owner = ownerUuid === undefined ? {} : { ownerUuid };

  /** Undefined means the reply already explains that the configured owner is read-only. */
  const changeableDeveloper = async (
    params: DeveloperParams,
    reply: FastifyReply,
  ): Promise<string | undefined> => {
    const uuid = params.uuid.toLowerCase();
    if (uuid === ownerUuid) {
      await reply.redirect(noticeUrl('developer', 'owner-protected', uuid), 303);
      return undefined;
    }
    return uuid;
  };

  server.get<{ Querystring: ListQuery & NoticeQuery }>(
    ALL_APPLICATIONS_PATH,
    { schema: developerAllAppsRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireAdministrator(session);
      const query = (request.query.q ?? '').trim();
      const [viewer, apps] = await Promise.all([
        loadViewer(options, session),
        findApplications(options, query, pageOf(request.query)),
      ]);
      await sendPage(
        reply,
        renderAllApplicationsPage({
          ...shownNotice('allApplications', request.query),
          apps,
          playerNames: await findOwnerNames(options, apps.items),
          query,
          viewer,
        }),
      );
    },
  );

  server.get<{ Querystring: DeveloperListQuery }>(
    DEVELOPERS_PATH,
    { schema: developerListRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireAdministrator(session);
      const query = (request.query.q ?? '').trim();
      const blockedOnly = request.query.filter !== undefined;
      const [viewer, found] = await Promise.all([
        loadViewer(options, session),
        query === ''
          ? listDevelopers(options, blockedOnly, pageOf(request.query))
          : findDeveloperByIdentifier(options, query),
      ]);
      await sendPage(
        reply,
        renderDevelopersPage({ ...owner, ...found, blockedOnly, query, viewer }),
      );
    },
  );

  server.get<{ Params: DeveloperParams; Querystring: NoticeQuery }>(
    '/developers/admin/developers/:uuid',
    { schema: developerDetailRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireAdministrator(session);
      const uuid = request.params.uuid.toLowerCase();
      const [viewer, developer] = await Promise.all([
        loadViewer(options, session),
        findDeveloper(options, uuid),
      ]);
      await sendPage(
        reply,
        renderDeveloperPage({
          ...owner,
          ...shownNotice('developer', request.query),
          ...(developer === undefined ? {} : { developer }),
          ...(await findPlayerName(options, uuid, developer)),
          uuid,
          viewer,
        }),
      );
    },
  );

  server.post<{ Body: RoleBody; Params: DeveloperParams }>(
    '/developers/admin/developers/:uuid/role',
    { attachValidation: true, schema: developerRoleRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, readStringField(request.body, 'csrfToken'));
      options.authentication.requireAdministrator(session);
      const uuid = await changeableDeveloper(request.params, reply);
      if (uuid === undefined) {
        return;
      }
      if (request.validationError !== undefined) {
        await reply.redirect(noticeUrl('developer', 'invalid-form', uuid), 303);
        return;
      }
      try {
        const access = await options.developers.setRole(uuid, request.body.role);
        if (access === undefined) {
          await reply.redirect(noticeUrl('developer', 'developer-is-blocked', uuid), 303);
          return;
        }
        options.logger.info(
          {
            actorUuid: session.userUuid,
            audit: true,
            developerRole: access.role,
            developerUuid: access.uuid,
            event: 'admin_developer_access_changed',
          },
          'Administrator changed developer access',
        );
      } catch (error: unknown) {
        await redirectRefusal(reply, error, uuid);
        return;
      }
      await reply.redirect(roleChangeUrl(session, uuid, request.body.role), 303);
    },
  );

  server.post<{ Body: LabelDecisionBody; Params: DeveloperParams }>(
    '/developers/admin/developers/:uuid/verification',
    { attachValidation: true, schema: developerVerificationDecisionRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, readStringField(request.body, 'csrfToken'));
      options.authentication.requireAdministrator(session);
      const developerUuid = await changeableDeveloper(request.params, reply);
      if (developerUuid === undefined) {
        return;
      }
      const returnTo = (notice: ConsoleNotice<'developer'>): string =>
        noticeUrl('developer', notice, developerUuid);
      if (request.validationError !== undefined) {
        await reply.redirect(returnTo('invalid-form'), 303);
        return;
      }
      const { decision } = request.body;
      if (!(await options.developers.setVerified(developerUuid, decision === 'verify'))) {
        await reply.redirect(returnTo('decision-outdated'), 303);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          audit: true,
          decision,
          developerUuid,
          event: 'admin_developer_verification_decided',
        },
        'Administrator changed developer verification',
      );
      await reply.redirect(
        returnTo(decision === 'verify' ? 'developer-verified' : 'developer-unverified'),
        303,
      );
    },
  );

  server.get<{ Params: DeveloperParams }>(
    '/developers/admin/developers/:uuid/block',
    { schema: developerBlockConfirmRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireAdministrator(session);
      const uuid = await changeableDeveloper(request.params, reply);
      if (uuid === undefined) {
        return;
      }
      const [viewer, developer] = await Promise.all([
        loadViewer(options, session),
        findDeveloper(options, uuid),
      ]);
      const { username } = await findPlayerName(options, uuid, developer);
      await sendPage(reply, renderBlockDeveloperPage(uuid, viewer, developer, username));
    },
  );

  server.post<{ Body: CsrfBody; Params: DeveloperParams }>(
    '/developers/admin/developers/:uuid/block',
    { schema: developerBlockRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, request.body.csrfToken);
      options.authentication.requireAdministrator(session);
      const developerUuid = await changeableDeveloper(request.params, reply);
      if (developerUuid === undefined) {
        return;
      }
      try {
        if (!(await options.developers.block(developerUuid))) {
          await reply.redirect(noticeUrl('developer', 'decision-outdated', developerUuid), 303);
          return;
        }
      } catch (error: unknown) {
        await redirectRefusal(reply, error, developerUuid);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          audit: true,
          developerUuid,
          event: 'admin_developer_blocked',
        },
        'Administrator blocked a developer',
      );
      await options.sessions.revokeAll(developerUuid);
      await reply.redirect(noticeUrl('developer', 'developer-blocked', developerUuid), 303);
    },
  );

  server.post<{ Body: CsrfBody; Params: DeveloperParams }>(
    '/developers/admin/developers/:uuid/unblock',
    { schema: developerBlockRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      options.authentication.requireCsrf(session, request.body.csrfToken);
      options.authentication.requireAdministrator(session);
      const developerUuid = await changeableDeveloper(request.params, reply);
      if (developerUuid === undefined) {
        return;
      }
      if (!(await options.developers.unblock(developerUuid))) {
        await reply.redirect(noticeUrl('developer', 'decision-outdated', developerUuid), 303);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          audit: true,
          developerUuid,
          event: 'admin_developer_unblocked',
        },
        'Administrator unblocked a developer',
      );
      await reply.redirect(noticeUrl('developer', 'developer-unblocked', developerUuid), 303);
    },
  );
}

function pageOf(query: ListQuery): number {
  return query.page === undefined ? 1 : Number(query.page);
}

async function findApplications(
  options: DeveloperRoutesOptions,
  text: string,
  page: number,
): Promise<Page<ManagedApp>> {
  // No stored name matches a text that the repository rejects.
  return appSearchTextSchema.safeParse(text).success
    ? await options.appManager.listAll({ page, text })
    : NOTHING_FOUND;
}

async function findDeveloper(
  options: DeveloperRoutesOptions,
  uuid: string,
): Promise<DeveloperListEntry | undefined> {
  return (await options.developers.list({ uuid })).items[0];
}

/**
 * The stored name, or the one Mojang knows, because a player without an account here has none.
 * Only pages about a single player may ask Mojang.
 */
async function findPlayerName(
  options: DeveloperRoutesOptions,
  uuid: string,
  developer: DeveloperListEntry | undefined,
): Promise<{ readonly username?: string }> {
  if (developer?.username !== undefined) {
    return { username: developer.username };
  }
  const profile = await options.players?.findProfileById(uuid).catch((): undefined => undefined);
  return profile === undefined ? {} : { username: profile.username };
}

interface FoundDevelopers {
  readonly developers: Page<DeveloperListEntry>;
  readonly unregistered?: ResolvedDeveloper;
}

async function listDevelopers(
  options: DeveloperRoutesOptions,
  blockedOnly: boolean,
  page: number,
): Promise<FoundDevelopers> {
  return {
    developers: await options.developers.list({ ...(blockedOnly ? { blocked: true } : {}), page }),
  };
}

async function findDeveloperByIdentifier(
  options: DeveloperRoutesOptions,
  text: string,
): Promise<FoundDevelopers> {
  // Minecraft names ignore case, and UUIDs are stored in lower case.
  const found = await resolveDeveloperIdentifier(text.toLowerCase(), options.players);
  if (found === undefined) {
    return { developers: NOTHING_FOUND };
  }
  const { uuid } = found;
  const developer = await findDeveloper(options, uuid);
  const player = {
    uuid,
    ...(found.username === undefined
      ? await findPlayerName(options, uuid, developer)
      : { username: found.username }),
  };
  return developer === undefined
    ? { developers: NOTHING_FOUND, unregistered: player }
    : {
        developers: { items: [{ ...player, ...developer }], page: 1, pageCount: 1, total: 1 },
      };
}

/** An administrator who gives up the role can no longer open the page about a developer. */
function roleChangeUrl(
  session: AuthenticatedDeveloperSession,
  uuid: string,
  role: DeveloperRole,
): string {
  return uuid === session.userUuid && role !== 'admin'
    ? noticeUrl('applications', 'role-saved')
    : noticeUrl('developer', 'role-saved', uuid);
}

async function redirectRefusal(reply: FastifyReply, error: unknown, uuid: string): Promise<void> {
  if (error instanceof LastAdministratorError) {
    await reply.redirect(noticeUrl('developer', 'last-admin', uuid), 303);
    return;
  }
  if (error instanceof OwnerAccessError) {
    await reply.redirect(noticeUrl('developer', 'owner-protected', uuid), 303);
    return;
  }
  throw error;
}
