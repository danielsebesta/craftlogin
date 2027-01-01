import type { FastifyInstance } from 'fastify';

import { registerConsoleAdministrationRoutes } from './console/administration-routes.js';
import { registerConsoleApplicationRoutes } from './console/application-routes.js';
import type { DeveloperRoutesOptions } from './console/context.js';
import { registerConsoleOAuth2Routes } from './console/oauth2-routes.js';
import { registerConsoleReviewRoutes } from './console/review-routes.js';
import { registerConsoleSessionRoutes } from './console/session-routes.js';
import { registerConsoleSignInRoutes } from './console/sign-in-routes.js';
import { developerStyles } from './developer-assets.js';
import { developerAssetRouteSchema } from './schemas.js';

/** Every route checks the session first, then CSRF for writes, then the administrator role. */
export function registerDeveloperRoutes(
  server: FastifyInstance,
  options: DeveloperRoutesOptions,
): void {
  registerConsoleSignInRoutes(server, options);
  registerConsoleApplicationRoutes(server, options);
  registerConsoleOAuth2Routes(server, options);
  registerConsoleReviewRoutes(server, options);
  registerConsoleAdministrationRoutes(server, options);
  registerConsoleSessionRoutes(server, options);

  server.get(
    '/assets/developer.css',
    { schema: developerAssetRouteSchema },
    async (_request, reply): Promise<void> => {
      void reply.header('cache-control', 'public, max-age=0, must-revalidate');
      await reply.type('text/css; charset=utf-8').send(developerStyles);
    },
  );
}
