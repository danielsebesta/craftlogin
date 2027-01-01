import rateLimit, { normalizeIP } from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';

import { ADMIN_PAGE_SIZE } from '../developers/paging.js';
import { english } from '../locales/en.js';
import { chargedAddress } from './console-exchange-source.js';
import { ApiError } from './errors.js';

export const appRegistrationRateLimit = {
  groupId: 'app-registration',
  max: 5,
  timeWindow: 60 * 60 * 1_000,
};

// A rejected form counts too, so a few typing mistakes must not lock a developer out.
// The application limit per developer bounds what gets created.
export const developerAppCreateRateLimit = {
  groupId: 'developer-app-create',
  max: 20,
  timeWindow: 60 * 60 * 1_000,
};

// Same abuse profile as app registration, but its own bucket.
export const developerAppVerificationRateLimit = {
  groupId: 'developer-app-verification',
  max: appRegistrationRateLimit.max,
  timeWindow: appRegistrationRateLimit.timeWindow,
};

export const tokenRateLimit = {
  groupId: 'oauth-token',
  keyGenerator: (request: FastifyRequest): string =>
    `token:${normalizeIP(chargedAddress(request))}`,
  max: 1200,
  timeWindow: 60 * 1_000,
};

// This shared admission ceiling complements the bounded Argon2 work queue. Runs via createRateLimit() — a second rateLimit()
// hook would be skipped — and the constant key makes the bucket global.
export const tokenEndpointGlobalRateLimit = {
  groupId: 'oauth-grant-global',
  keyGenerator: (): string => 'oauth-grant-global',
  max: 6000,
  timeWindow: 60 * 1_000,
};

// Each authorize call keeps an interaction record of up to 12 KiB in the noeviction Redis
// for ten minutes, so this number and the logout one below bound the memory one address can
// hold there. The keyGenerator prefix keeps this bucket separate from limiters sharing one
// store prefix.
export const authorizeRateLimit = {
  groupId: 'oauth-authorize',
  keyGenerator: (request: FastifyRequest): string => `authorize:${normalizeIP(request.ip)}`,
  max: 1200,
  timeWindow: 60 * 1_000,
};

// Without a session cookie, opening the sign-out page or confirming it can leave a session
// record of up to 12 KiB for five minutes.
export const logoutRateLimit = {
  groupId: 'oauth-logout',
  keyGenerator: (request: FastifyRequest): string => `logout:${normalizeIP(request.ip)}`,
  max: 120,
  timeWindow: 60 * 1_000,
};

// Cheap unauthenticated OIDC endpoints (jwks, discovery, webfinger, userinfo)
// share one per-address bucket; token, authorize and logout keep their
// stricter dedicated budgets.
export const publicOidcRateLimit = {
  groupId: 'oauth-public',
  keyGenerator: (request: FastifyRequest): string =>
    `public:${normalizeIP(chargedAddress(request))}`,
  max: 2400,
  timeWindow: 60 * 1_000,
};

// The interaction page render hits Postgres (client + owner) on every load.
export const interactionPageRateLimit = {
  groupId: 'interaction-page',
  max: 2400,
  timeWindow: 60 * 1_000,
};

// Same profile as the interaction page: a Redis session read plus a Postgres
// token listing on every render.
export const accountPageRateLimit = {
  groupId: 'account-page',
  max: interactionPageRateLimit.max,
  timeWindow: interactionPageRateLimit.timeWindow,
};

export const accountRevokeRateLimit = {
  groupId: 'account-revoke',
  max: 30,
  timeWindow: 60 * 1_000,
};

export const accountSignInRateLimit = {
  groupId: 'account-sign-in',
  max: 120,
  timeWindow: 60 * 1_000,
};

// A sign-in needs one callback, and each one starts a server-side token exchange.
export const accountCallbackRateLimit = {
  groupId: 'account-callback',
  max: 30,
  timeWindow: 60 * 1_000,
};

export const accountDeleteRateLimit = {
  groupId: 'account-delete',
  max: 30,
  timeWindow: 60 * 1_000,
};

export const developerLoginPageRateLimit = {
  groupId: 'developer-login-page',
  max: 120,
  timeWindow: 60 * 1_000,
};

// A sign-in needs one callback, and each one starts a server-side token exchange.
export const developerCallbackRateLimit = {
  groupId: 'developer-callback',
  max: 30,
  timeWindow: 60 * 1_000,
};

// Status needs an unguessable interaction id plus the signed session cookie, so
// this is volumetric protection tolerant of polling tabs behind one shared IP.
export const verificationStatusRateLimit = {
  groupId: 'verification-status',
  keyGenerator: (request: FastifyRequest): string => {
    const params = request.params;
    const uid =
      typeof params === 'object' &&
      params !== null &&
      'uid' in params &&
      typeof params.uid === 'string'
        ? params.uid
        : '';
    return `status:${normalizeIP(request.ip)}:${uid}`;
  },
  max: 120,
  timeWindow: 60 * 1_000,
};

// Same budget as status polling, but an independent bucket so background polls
// can't block a provider callback.
export const microsoftVerificationRateLimit = {
  groupId: 'microsoft-verification',
  max: verificationStatusRateLimit.max,
  timeWindow: verificationStatusRateLimit.timeWindow,
};

export const skinVerificationStartRateLimit = {
  groupId: 'skin-verification-start',
  max: 10,
  timeWindow: 60 * 60 * 1_000,
};

export const skinVerificationLookupRateLimit = {
  groupId: 'skin-verification-lookup',
  max: 30,
  timeWindow: 60 * 1_000,
};

// These routes can each cost a Mojang request, so besides their own limits they
// share one allowance per address (see SHARED_BUDGETS).
const PLAYER_LOOKUP_GROUP = 'player-lookup';

export const avatarRenderRateLimit = {
  groupId: PLAYER_LOOKUP_GROUP,
  max: 60,
  timeWindow: 60 * 1_000,
};

// A page of an administrator list shows a small face in every row and one of the viewer.
// Ten such pages a minute are quick paging. Most of these faces come from the cache.
const SMALL_FACES_PER_MINUTE = 10 * (ADMIN_PAGE_SIZE + 1);

/** Counts small faces apart from the larger ones, which cost more to draw and to send. */
export const avatarFaceRateLimit = {
  groupId: PLAYER_LOOKUP_GROUP,
  keyGenerator: (request: FastifyRequest): string =>
    `${asksForSmallFace(request) ? 'small' : 'large'}-face:${normalizeIP(request.ip)}`,
  max: (request: FastifyRequest): number =>
    asksForSmallFace(request) ? SMALL_FACES_PER_MINUTE : avatarRenderRateLimit.max,
  timeWindow: avatarRenderRateLimit.timeWindow,
};

export const avatarRawRateLimit = {
  groupId: PLAYER_LOOKUP_GROUP,
  max: 120,
  timeWindow: 60 * 1_000,
};

export const playerProfileRateLimit = {
  groupId: PLAYER_LOOKUP_GROUP,
  max: 120,
  timeWindow: 60 * 1_000,
};

// Icons are cached hard; this is only volumetric protection for the DB read behind an uncached URL.
export const appIconReadRateLimit = {
  groupId: 'app-icon-read',
  max: 240,
  timeWindow: 60 * 1_000,
};

// The CSP collector is a telemetry sink; a strict ceiling bounds log volume
// while staying far above real browser report rates.
export const cspReportRateLimit = {
  groupId: 'csp-report',
  max: 60,
  timeWindow: 60 * 1_000,
};

// An independent bucket keeps an icon refresh loop off the registration budget.
export const appIconWriteRateLimit = {
  groupId: 'app-icon-write',
  max: 20,
  timeWindow: 60 * 60 * 1_000,
};

const APP_UPDATE_GROUP = 'developer-app-update';

// Redirect edits, skin opt-in and secret rotations share one write bucket apart from
// registration, so iterating during development cannot drain either budget.
export const developerAppUpdateRateLimit = {
  groupId: APP_UPDATE_GROUP,
  max: appIconWriteRateLimit.max,
  timeWindow: appIconWriteRateLimit.timeWindow,
};

// The plugin counts every route and method separately even within one groupId, and
// an automatic HEAD route has its own counter. These budgets span the whole group.
const SHARED_BUDGETS: Readonly<Record<string, { max: number; timeWindow: number }>> = {
  [APP_UPDATE_GROUP]: {
    max: developerAppUpdateRateLimit.max,
    timeWindow: developerAppUpdateRateLimit.timeWindow,
  },
  // As much as the highest limit of the group allows on its own.
  [PLAYER_LOOKUP_GROUP]: { max: SMALL_FACES_PER_MINUTE, timeWindow: 60 * 1_000 },
};

// Every page and form of the console together with the application API, whether or not a route
// has a limit of its own. A person stays far below this number.
export const consoleRateLimit = { max: 300, timeWindow: 60 * 1_000 };
const CONSOLE_ROUTE = /^\/(?:developers(?:\/|$)|api\/apps(?:\/:id)?$)/u;

export async function registerRateLimiting(
  server: FastifyInstance,
  redis?: Redis,
  namespace = 'craftlogin:rate-limit:',
): Promise<void> {
  const options = {
    errorResponseBuilder: buildRateLimitError,
    global: false,
    nameSpace: namespace,
    skipOnError: false,
  };

  await server.register(rateLimit, redis === undefined ? options : { ...options, redis });
  // Bound novel interaction ids as well as repeated polling of one id.
  const checkPollingAddress = server.createRateLimit({
    keyGenerator: (request: FastifyRequest): string => `poll-address:${normalizeIP(request.ip)}`,
    max: 30000,
    timeWindow: 60 * 1000,
  });
  const sharedBudgets = new Map(
    Object.entries(SHARED_BUDGETS).map(([group, budget]) => [
      group,
      server.createRateLimit({
        ...budget,
        keyGenerator: (request: FastifyRequest): string => `shared:${normalizeIP(request.ip)}:`,
      }),
    ]),
  );
  const checkConsole = server.createRateLimit({
    ...consoleRateLimit,
    keyGenerator: (request: FastifyRequest): string => `console:${normalizeIP(request.ip)}`,
  });
  server.addHook('onRequest', async (request, reply): Promise<void> => {
    const route = request.routeOptions.url ?? '';
    const polling =
      route === '/interaction/:uid/status' || route === '/interaction/:uid/skin/status';
    const checkGroup = polling ? checkPollingAddress : sharedBudgets.get(limitGroupOf(request));
    // A request over the console budget must not use up the smaller one of its group.
    if (CONSOLE_ROUTE.test(route)) {
      rejectExceeded(await checkConsole(withoutLimitGroup(request)), reply);
    }
    if (checkGroup !== undefined) {
      rejectExceeded(await checkGroup(request), reply);
    }
  });
}

function rejectExceeded(
  result: Awaited<ReturnType<ReturnType<FastifyInstance['createRateLimit']>>>,
  reply: FastifyReply,
): void {
  if (!result.isAllowed && result.isExceeded) {
    void reply.header('retry-after', result.ttlInSeconds);
    throw buildRateLimitError();
  }
}

/** The plugin adds the group of the route to every key, which would split one budget by group. */
function withoutLimitGroup(request: FastifyRequest): FastifyRequest {
  return new Proxy(request, {
    get: (target, property): unknown =>
      property === 'routeOptions'
        ? { ...target.routeOptions, config: {} }
        : Reflect.get(target, property),
  });
}

/** Runs before the query is validated. Anything unusual counts as a large face. */
function asksForSmallFace(request: FastifyRequest): boolean {
  const { query } = request;
  return typeof query === 'object' && query !== null && 'size' in query && query.size === '32';
}

function limitGroupOf(request: FastifyRequest): string {
  const { rateLimit: limit } = request.routeOptions.config;
  return typeof limit === 'object' ? (limit.groupId ?? '') : '';
}

function buildRateLimitError(): ApiError {
  return new ApiError(429, 'rate_limited', english.api.errors.rateLimited);
}
