import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

import {
  AppIconError,
  normalizeAppIcon,
  type AppIconErrorCode,
  type NormalizedAppIcon,
} from '../../developers/app-icon.js';
import type { AuthenticatedDeveloperSession } from '../../developers/session-service.js';
import { ArrivalQueue } from '../../infrastructure/arrival-queue.js';
import { english } from '../../locales/en.js';
import {
  AppLimitError,
  DeveloperAccessEndedError,
  MAX_APPS_PER_DEVELOPER,
  parseAppRegistrationInput,
  type AppRegistrationInput,
} from '../app-registration.js';
import { appIconWriteRateLimit, developerAppCreateRateLimit } from '../rate-limit.js';
import {
  developerAppCreateRouteSchema,
  developerAppDeleteConfirmRouteSchema,
  developerAppDeleteRouteSchema,
  developerAppGeneralRouteSchema,
  developerAppIconDeleteRouteSchema,
  developerAppIconUploadRouteSchema,
  developerAppNewRouteSchema,
  developerAppsRouteSchema,
} from '../schemas.js';
import {
  describeRegistrationIssues,
  parseRedirectUris,
  type ApplicationFormErrors,
  type ApplicationFormValues,
} from './application-form.js';
import { renderApplicationsPage } from './applications-page.js';
import { renderDeleteApplicationPage } from './confirm-pages.js';
import {
  findOwnerName,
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
import { renderGeneralPage } from './general-page.js';
import { readIconUpload } from './icon-upload.js';
import {
  renderApplicationLimitPage,
  renderCreatedApplicationPage,
  renderNewApplicationPage,
} from './new-application-page.js';
import { noticeUrl, reviewLossOf, shownNotice, type NoticeQuery } from './notices.js';
import { APPLICATIONS_PATH, applicationPath, NEW_APPLICATION_PATH, SIGN_IN_PATH } from './paths.js';
import type { ConsoleViewer } from './shell.js';

interface CreateAppBody extends CsrfBody {
  readonly clientType: 'confidential' | 'public';
  readonly name: string;
  readonly redirectUris: string;
}

/** An equal form this soon after the first one is a repeated click, not a second application. */
const REPEATED_CREATION_MS = 10_000;

const ICON_ERRORS: Record<AppIconErrorCode, string> = {
  'invalid-image': english.developer.general.iconErrors.invalidImage,
  'not-png': english.developer.general.iconErrors.notPng,
  'too-large-bytes': english.developer.general.iconErrors.tooLargeBytes,
  'too-large-dimensions': english.developer.general.iconErrors.tooLargeDimensions,
};

export function registerConsoleApplicationRoutes(
  server: FastifyInstance,
  options: DeveloperRoutesOptions,
): void {
  const creations = new ArrivalQueue();

  server.get<{ Querystring: NoticeQuery }>(
    APPLICATIONS_PATH,
    { schema: developerAppsRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      const [viewer, apps] = await Promise.all([
        loadViewer(options, session),
        options.appManager.listSummaries(session.userUuid),
      ]);
      await sendPage(
        reply,
        renderApplicationsPage({ ...shownNotice('applications', request.query), apps, viewer }),
      );
    },
  );

  server.get(
    NEW_APPLICATION_PATH,
    { schema: developerAppNewRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      const viewer = await loadViewer(options, session);
      const atLimit =
        session.role !== 'admin' &&
        (await options.appManager.countOwned(session.userUuid)) >= MAX_APPS_PER_DEVELOPER;
      await sendPage(
        reply,
        atLimit ? renderApplicationLimitPage(viewer) : renderNewApplicationPage({ viewer }),
      );
    },
  );

  server.post<{ Body: CreateAppBody }>(
    '/developers/apps',
    {
      attachValidation: true,
      config: { rateLimit: developerAppCreateRateLimit },
      schema: developerAppCreateRouteSchema,
    },
    async (request, reply): Promise<void> => {
      // A browser shows only the answer to the last click of a double click, so that click has
      // to come second. The place is taken before the first await. The token stands for the
      // session here; a wrong one is refused below.
      const csrfToken = readStringField(request.body, 'csrfToken');
      const turn = creations.join(csrfToken ?? '');
      const repeatsSince = new Date(Date.now() - REPEATED_CREATION_MS);
      try {
        const session = await requireSession(options, request, reply);
        if (session === undefined) {
          return;
        }
        options.authentication.requireCsrf(session, csrfToken);
        // Loaded first: a failure after the registration would lose the only copy of the secret.
        const viewer = await loadViewer(options, session);
        await turn.ready;
        await createApplication(options, { repeatsSince, session, viewer }, request, reply);
      } finally {
        turn.leave();
      }
    },
  );

  server.get<{ Params: AppParams; Querystring: NoticeQuery }>(
    '/developers/apps/:id',
    { schema: developerAppGeneralRouteSchema },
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
        renderGeneralPage({
          ...shownNotice('general', request.query),
          ...(await findOwnerName(options, viewer, app)),
          app,
          viewer,
        }),
      );
    },
  );

  server.get<{ Params: AppParams }>(
    '/developers/apps/:id/delete',
    { schema: developerAppDeleteConfirmRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      await sendPage(reply, renderDeleteApplicationPage(app, await loadViewer(options, session)));
    },
  );

  server.post<{ Body: CsrfBody; Params: AppParams }>(
    '/developers/apps/:id/delete',
    { schema: developerAppDeleteRouteSchema },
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
      if (!(await options.appManager.remove(app.id, session.userUuid, session.role))) {
        await redirectToMissingApplication(reply);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          clientId: app.clientId,
          event: 'developer_app_deleted',
        },
        'Developer deleted an OAuth application',
      );
      const list = app.ownerUuid === session.userUuid ? 'applications' : 'allApplications';
      await reply.redirect(noticeUrl(list, 'app-deleted'), 303);
    },
  );

  server.post<{ Params: AppParams }>(
    '/developers/apps/:id/icon',
    { config: { rateLimit: appIconWriteRateLimit }, schema: developerAppIconUploadRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await requireSession(options, request, reply);
      if (session === undefined) {
        return;
      }
      // The CSRF token travels as a multipart field so the form works without JavaScript.
      const upload = await readIconUpload(request);
      if (upload !== undefined) {
        options.authentication.requireCsrf(session, upload.csrfToken);
      }
      const app = await requireApplication(options, session, reply, request.params.id);
      if (app === undefined) {
        return;
      }
      const sendIconError = async (statusCode: 400 | 413, iconError: string): Promise<void> => {
        const viewer = await loadViewer(options, session);
        const owner = await findOwnerName(options, viewer, app);
        await sendPage(reply, renderGeneralPage({ ...owner, app, iconError, viewer }), statusCode);
      };
      if (upload === undefined) {
        // Nothing is written on this path, so the missing token does not matter.
        await sendIconError(400, english.developer.general.iconErrors.unreadableUpload);
        return;
      }
      if (upload.tooLarge) {
        await sendIconError(413, ICON_ERRORS['too-large-bytes']);
        return;
      }
      if (upload.bytes === undefined) {
        await sendIconError(400, english.developer.general.iconErrors.missingFile);
        return;
      }

      let icon: NormalizedAppIcon;
      try {
        icon = await normalizeAppIcon(upload.bytes);
      } catch (error: unknown) {
        if (!(error instanceof AppIconError)) {
          throw error;
        }
        await sendIconError(400, ICON_ERRORS[error.code]);
        return;
      }

      if (!(await options.appManager.setIcon(app.id, session.userUuid, session.role, icon))) {
        await redirectToMissingApplication(reply);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          event: 'developer_app_icon_updated',
        },
        'Developer updated an application icon',
      );
      await reply.redirect(noticeUrl('general', 'icon-saved', app.id, reviewLossOf(app)), 303);
    },
  );

  server.post<{ Body: CsrfBody; Params: AppParams }>(
    '/developers/apps/:id/icon/delete',
    { schema: developerAppIconDeleteRouteSchema },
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
      if (!(await options.appManager.removeIcon(app.id, session.userUuid, session.role))) {
        // The icon is already gone, for example after a double click.
        await reply.redirect(applicationPath(app.id), 303);
        return;
      }
      options.logger.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          event: 'developer_app_icon_removed',
        },
        'Developer removed an application icon',
      );
      await reply.redirect(noticeUrl('general', 'icon-removed', app.id, reviewLossOf(app)), 303);
    },
  );
}

async function createApplication(
  options: DeveloperRoutesOptions,
  submit: {
    readonly repeatsSince: Date;
    readonly session: AuthenticatedDeveloperSession;
    readonly viewer: ConsoleViewer;
  },
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const { repeatsSince, session, viewer } = submit;
  const values = readFormValues(request.body);
  const sendErrors = async (
    statusCode: 400 | 409,
    errors: ApplicationFormErrors,
  ): Promise<void> => {
    await sendPage(reply, renderNewApplicationPage({ errors, values, viewer }), statusCode);
  };
  const input: AppRegistrationInput = {
    clientType: values.clientType,
    name: values.name,
    redirectUris: parseRedirectUris(values.redirectUris),
  };
  try {
    if (request.validationError !== undefined) {
      // The route schema stops at the first failure and names no line of the URI list.
      parseAppRegistrationInput(input, session.role);
      await sendErrors(400, { form: english.developer.app.formError });
      return;
    }
    const app = await options.apps.register(input, session.userUuid, repeatsSince);
    const repeated = app.repeated === true;
    options.logger.info(
      {
        actorUuid: session.userUuid,
        appId: app.id,
        audit: true,
        clientId: app.clientId,
        event: repeated ? 'developer_app_creation_repeated' : 'developer_app_created',
      },
      repeated
        ? 'Developer sent an application form twice and got the application again'
        : 'Developer registered an OAuth application',
    );
    await sendPage(reply, renderCreatedApplicationPage(app, viewer), 201);
  } catch (error: unknown) {
    if (error instanceof DeveloperAccessEndedError) {
      // Signing in again explains a block and registers a removed developer anew.
      await reply.redirect(SIGN_IN_PATH, 303);
      return;
    }
    if (error instanceof AppLimitError) {
      await sendErrors(409, { form: english.api.errors.appLimitReached });
      return;
    }
    if (!(error instanceof ZodError)) {
      throw error;
    }
    await sendErrors(400, describeRegistrationIssues(error.issues, values));
  }
}

function readFormValues(body: unknown): ApplicationFormValues {
  return {
    clientType: readStringField(body, 'clientType') === 'confidential' ? 'confidential' : 'public',
    name: readStringField(body, 'name') ?? '',
    redirectUris: readStringField(body, 'redirectUris') ?? '',
  };
}
