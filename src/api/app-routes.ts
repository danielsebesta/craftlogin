import type { FastifyInstance } from 'fastify';

import type { AppManager } from '../developers/app-management.js';
import { english } from '../locales/en.js';
import {
  AppLimitError,
  DeveloperAccessEndedError,
  type AppRegistrar,
  type AppRegistrationInput,
  type RegisteredApp,
} from './app-registration.js';
import type { DeveloperAuthentication } from './developer-authentication.js';
import { ApiError } from './errors.js';
import { appRegistrationRateLimit } from './rate-limit.js';
import { appDeleteRouteSchema, appListRouteSchema, appRegistrationRouteSchema } from './schemas.js';

interface AppRegistrationBody {
  readonly clientType: 'confidential' | 'public';
  readonly name: string;
  readonly redirectUris: string[];
}

interface AppDeleteParams {
  readonly id: string;
}

interface CsrfHeaders {
  readonly 'x-csrf-token': string;
}

export function registerAppRoutes(
  server: FastifyInstance,
  apps: AppRegistrar,
  appManager: AppManager,
  authentication: DeveloperAuthentication,
): void {
  server.get('/api/apps', { schema: appListRouteSchema }, async (request, reply): Promise<void> => {
    const session = await authentication.require(request, reply);
    void reply.header('cache-control', 'no-store');
    await reply.send(await appManager.list(session.userUuid));
  });

  server.post<{ Body: AppRegistrationBody; Headers: CsrfHeaders }>(
    '/api/apps',
    { config: { rateLimit: appRegistrationRateLimit }, schema: appRegistrationRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await authentication.require(request, reply);
      authentication.requireCsrf(session, request.headers['x-csrf-token']);
      const input: AppRegistrationInput = {
        clientType: request.body.clientType,
        name: request.body.name,
        redirectUris: request.body.redirectUris,
      };
      const app = await registerApp(apps, input, session.userUuid);
      server.log.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          clientId: app.clientId,
          event: 'developer_app_created',
        },
        'Developer registered an OAuth application',
      );
      void reply.header('cache-control', 'no-store');
      await reply.status(201).send(app);
    },
  );

  server.delete<{ Headers: CsrfHeaders; Params: AppDeleteParams }>(
    '/api/apps/:id',
    { schema: appDeleteRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await authentication.require(request, reply);
      authentication.requireCsrf(session, request.headers['x-csrf-token']);
      // Read first, because the audit entry names the client ID that players and logs know.
      const app = await appManager.find(request.params.id, session.userUuid, session.role);
      if (app === undefined || !(await appManager.remove(app.id, session.userUuid, session.role))) {
        throw new ApiError(404, 'not_found', english.api.errors.appNotFound);
      }
      server.log.info(
        {
          actorUuid: session.userUuid,
          appId: app.id,
          audit: true,
          clientId: app.clientId,
          event: 'developer_app_deleted',
        },
        'Developer deleted an OAuth application',
      );
      void reply.header('cache-control', 'no-store');
      await reply.status(204).send();
    },
  );
}

async function registerApp(
  apps: AppRegistrar,
  input: AppRegistrationInput,
  ownerUuid: string,
): Promise<RegisteredApp> {
  try {
    return await apps.register(input, ownerUuid);
  } catch (error: unknown) {
    if (error instanceof AppLimitError) {
      throw new ApiError(409, 'app_limit_reached', english.api.errors.appLimitReached);
    }
    if (error instanceof DeveloperAccessEndedError) {
      // The next request with this session would get the same answer.
      throw new ApiError(
        401,
        'developer_unauthorized',
        english.api.errors.developerAuthenticationRequired,
      );
    }
    throw error;
  }
}
