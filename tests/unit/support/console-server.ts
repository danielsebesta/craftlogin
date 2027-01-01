import type { IncomingMessage, ServerResponse } from 'node:http';

import type { FastifyInstance, InjectOptions } from 'fastify';
import { afterEach, expect } from 'vitest';
import { z } from 'zod';

import { parseAppRegistrationInput, type AppRegistrar } from '../../../src/api/app-registration.js';
import type { DeveloperAuthentication } from '../../../src/api/developer-authentication.js';
import { ApiError } from '../../../src/api/errors.js';
import type { OidcHttpHandler } from '../../../src/api/oauth-http-routes.js';
import { createApiServer } from '../../../src/api/server.js';
import type {
  ManagedApp,
  PendingReview,
  RedirectUrisOutcome,
  SecretReset,
} from '../../../src/developers/app-management.js';
import type {
  DeveloperListEntry,
  DeveloperRole,
} from '../../../src/developers/developer-repository.js';
import type {
  AuthenticatedDeveloperSession,
  DeveloperSessionView,
} from '../../../src/developers/session-service.js';
import { english } from '../../../src/locales/en.js';
import { createLogger } from '../../../src/logging/logger.js';
import { redirectUriListSchema } from '../../../src/oauth/redirect-uri.js';

export const viewerUuid = '123e4567-e89b-42d3-a456-426614174000';
export const appId = '123e4567-e89b-42d3-a456-426614174001';
export const otherUuid = '223e4567-e89b-42d3-a456-426614174002';
export const ownerUuid = '323e4567-e89b-42d3-a456-426614174003';
export const consoleClientId = 'cl_console-test-client';
export const csrfToken = 'developer-csrf-token';

/** Left behind by a deleted account. */
export const ownerlessApp: ManagedApp = {
  clientId: 'cl_local-map',
  clientType: 'public',
  createdAt: '2026-02-07T12:00:00.000Z',
  id: appId,
  name: 'Local map client',
  redirectUris: ['https://client.example/callback'],
  revision: 7,
  skinVerificationEnabled: false,
  verification: 'none',
};

export const managedApp: ManagedApp = { ...ownerlessApp, ownerUuid: viewerUuid };

export const pendingApp: ManagedApp = {
  ...managedApp,
  ownerUuid: otherUuid,
  verification: 'requested',
  verificationNote: 'Community wiki used by 500 players',
  verificationRequestedAt: '2026-02-08T09:00:00.000Z',
};

export const otherDeveloper: DeveloperListEntry = {
  appCount: 2,
  createdAt: '2026-02-07T12:00:00.000Z',
  role: 'developer',
  username: 'OtherPlayer',
  uuid: otherUuid,
  verified: false,
};

/** Every change a route asks for: the name of the dependency call and what it was given. */
export type ConsoleWrite = readonly [call: string, ...details: unknown[]];

export interface ConsoleServerOptions {
  /** What the application storage holds. A developer finds only the ones they own. */
  readonly apps?: readonly ManagedApp[];
  readonly authenticated?: boolean;
  readonly authenticationMethods?: readonly string[];
  readonly blockError?: Error;
  readonly developerAccess?: 'blocked' | 'new';
  readonly developers?: readonly DeveloperListEntry[];
  readonly fetchCalls?: string[];
  /** Awaited by every application read, to make one request slower than another. */
  readonly findGate?: () => Promise<void>;
  readonly idTokenSubject?: string;
  readonly logs?: string[];
  /** Replaces the provider behind the /oauth2 routes. */
  readonly oidcHandler?: OidcHttpHandler;
  readonly ownerUuid?: string;
  /** Pages of the administrator lists, for `page` and `pageCount`. */
  readonly pageCount?: number;
  readonly pending?: PendingReview;
  /** The UUIDs of the players that Mojang knows, by name. */
  readonly players?: Readonly<Record<string, string>>;
  /** Every read of a list that is large or for administrators, with its search. */
  readonly reads?: ConsoleWrite[];
  readonly redirectUrisOutcome?: RedirectUrisOutcome;
  /** Replaces the storage of new applications. */
  readonly register?: AppRegistrar['register'];
  readonly registerError?: Error;
  readonly resetSecret?: () => Promise<SecretReset>;
  readonly role?: DeveloperRole;
  readonly sessions?: readonly DeveloperSessionView[];
  readonly tokenBehavior?: 'failure' | 'ok';
  /** Writes that find nothing to change, by the name of the dependency call. */
  readonly unavailable?: readonly string[];
  /** Awaited before a page knows its viewer, to make one request slower than another. */
  readonly viewerGate?: () => Promise<void>;
  readonly writes?: ConsoleWrite[];
}

/** Builds console servers for one describe block and closes them after each test. */
export function useConsoleServers(): (options?: ConsoleServerOptions) => Promise<FastifyInstance> {
  const servers: FastifyInstance[] = [];
  afterEach(async (): Promise<void> => {
    await Promise.all(servers.splice(0).map((server): Promise<undefined> => server.close()));
  });
  return async (options = {}): Promise<FastifyInstance> => {
    const server = await buildConsoleServer(options);
    servers.push(server);
    await server.ready();
    return server;
  };
}

async function buildConsoleServer(options: ConsoleServerOptions): Promise<FastifyInstance> {
  const role = options.role ?? 'admin';
  const session: AuthenticatedDeveloperSession = {
    csrfToken,
    expiresInSeconds: 3_600,
    role,
    sessionId: `ds_${'a'.repeat(43)}`,
    userUuid: viewerUuid,
  };
  const apps = options.apps ?? [managedApp];
  const developers = options.developers ?? [otherDeveloper];
  const players = Object.entries(options.players ?? {}).map(([username, uuid]) => ({
    username,
    uuid,
  }));
  const unavailable = (): never => {
    throw new Error('Unexpected developer console test dependency call');
  };
  const administratorsOnly = (): void => {
    if (role !== 'admin') {
      unavailable();
    }
  };
  const write = (call: string, ...details: unknown[]): boolean => {
    options.writes?.push([call, ...details]);
    return options.unavailable?.includes(call) !== true;
  };
  const page = <Item>(
    items: readonly Item[],
    requested = 1,
  ): { items: readonly Item[]; page: number; pageCount: number; total: number } => ({
    items,
    page: Math.min(requested, options.pageCount ?? 1),
    pageCount: options.pageCount ?? 1,
    total: items.length,
  });
  const pending = options.pending ?? {
    apps: apps.filter((app): boolean => app.verification === 'requested'),
    total: apps.filter((app): boolean => app.verification === 'requested').length,
  };

  return await createApiServer({
    accessTokens: { authenticate: unavailable },
    appManager: {
      countOwned: (actorUuid) =>
        Promise.resolve(apps.filter((app) => app.ownerUuid === actorUuid).length),
      countPendingReview: () => {
        administratorsOnly();
        return Promise.resolve(pending.total);
      },
      decideVerification: (id, decision, revision) =>
        Promise.resolve(
          write('decideVerification', id, decision, revision) ? 'applied' : 'unavailable',
        ),
      find: async (id, actorUuid, actorRole) => {
        await options.findGate?.();
        return apps.find(
          (app) => app.id === id && (actorRole === 'admin' || app.ownerUuid === actorUuid),
        );
      },
      list: (actorUuid) => {
        options.reads?.push(['listWithRedirectUris', actorUuid]);
        return Promise.resolve(apps.filter((app) => app.ownerUuid === actorUuid));
      },
      listAll: (search) => {
        administratorsOnly();
        options.reads?.push(['listAll', search]);
        return Promise.resolve(page(apps, search?.page));
      },
      listPendingReview: () => {
        administratorsOnly();
        return Promise.resolve(pending);
      },
      listSummaries: (actorUuid) =>
        Promise.resolve(apps.filter((app) => app.ownerUuid === actorUuid)),
      remove: (id, _actor, actorRole) => Promise.resolve(write('remove', id, actorRole)),
      removeIcon: (id, _actor, actorRole) => Promise.resolve(write('removeIcon', id, actorRole)),
      requestVerification: (id, actorUuid, note) =>
        Promise.resolve(
          write('requestVerification', id, actorUuid, note) ? 'applied' : 'unavailable',
        ),
      resetSecret: async (id, _actor, actorRole) => {
        const found = write('resetSecret', id, actorRole);
        if (options.resetSecret !== undefined) {
          return await options.resetSecret();
        }
        return found
          ? { clientSecret: 'cls_rotated-secret', status: 'reset' }
          : { status: 'unavailable' };
      },
      setIcon: (id, _actor, _actorRole, icon) =>
        Promise.resolve(write('setIcon', id, icon.png.byteLength, icon.hash)),
      setSkinVerification: (id, _actor, actorRole, enabled) =>
        Promise.resolve(write('setSkinVerification', id, actorRole, enabled)),
      updateRedirectUris: (id, _actor, _actorRole, redirectUris) =>
        // The real manager parses first; mirroring it exercises the ZodError branch of the
        // route the same way a rejected write would.
        Promise.resolve(
          write('updateRedirectUris', id, redirectUriListSchema.parse(redirectUris))
            ? (options.redirectUrisOutcome ?? 'changed')
            : 'unavailable',
        ),
    },
    apps: {
      register: async (input, uuid, repeatsSince) => {
        if (options.registerError !== undefined) {
          return await Promise.reject(options.registerError);
        }
        if (options.register !== undefined) {
          return await options.register(input, uuid, repeatsSince);
        }
        const parsed = parseAppRegistrationInput(input, role);
        write('register', parsed);
        return {
          clientId: 'cl_created',
          ...(parsed.clientType === 'confidential' ? { clientSecret: 'cls_created-secret' } : {}),
          createdAt: '2026-12-25T09:00:00.000Z',
          id: appId,
          ...parsed,
        };
      },
    },
    clients: {
      findClient: unavailable,
      findClientOwnerUuid: unavailable,
      isAllowedOrigin: unavailable,
    },
    consoleClient: { clientId: consoleClientId },
    cookieKeys: ['a'.repeat(32), 'b'.repeat(32)],
    database: { oidcGrant: { findMany: unavailable, updateMany: unavailable } },
    developerAuthentication: createAuthentication(options, session),
    developerSessions: {
      create: () => Promise.resolve(session),
      list: () => Promise.resolve([...(options.sessions ?? [])]),
      revokeAll: (uuid) => {
        write('revokeAll', uuid);
        return Promise.resolve();
      },
      revokeByKeyId: (userUuid, sessionKey) => {
        write('revokeByKeyId', userUuid, sessionKey);
        return Promise.resolve(
          options.sessions?.some(({ sessionKeyId }) => sessionKeyId === sessionKey) === true,
        );
      },
    },
    developers: {
      block: (uuid) =>
        options.blockError === undefined
          ? Promise.resolve(write('block', uuid))
          : Promise.reject(options.blockError),
      ensure: (uuid) =>
        Promise.resolve(
          options.developerAccess === 'blocked'
            ? undefined
            : {
                access: { createdAt: otherDeveloper.createdAt, role, uuid, verified: false },
                created: options.developerAccess === 'new',
              },
        ),
      find: unavailable,
      deleteAccount: unavailable,
      grant: unavailable,
      list: (search) => {
        administratorsOnly();
        options.reads?.push(['listDevelopers', search]);
        return Promise.resolve(
          page(
            developers.filter(
              (developer) =>
                (search?.uuid === undefined || developer.uuid === search.uuid) &&
                (search?.blocked !== true || developer.blockedAt !== undefined),
            ),
            search?.page,
          ),
        );
      },
      previewAccountDeletion: unavailable,
      setRole: (uuid, changed) => {
        const { blockedAt } = developers.find((developer) => developer.uuid === uuid) ?? {};
        return Promise.resolve(
          blockedAt === undefined && write('setRole', uuid, changed)
            ? { createdAt: otherDeveloper.createdAt, role: changed, uuid, verified: false }
            : undefined,
        );
      },
      setVerified: (uuid, verified) => Promise.resolve(write('setVerified', uuid, verified)),
      unblock: (uuid) => Promise.resolve(write('unblock', uuid)),
    },
    fetchImplementation: createProviderFetch(options),
    httpPort: 3000,
    icons: { findIcon: unavailable },
    interactions: {
      abort: unavailable,
      complete: unavailable,
      resetVerification: unavailable,
      start: unavailable,
      status: unavailable,
    },
    issuer: 'https://craftlogin.com',
    ...(options.logs === undefined
      ? {}
      : {
          logger: createLogger('info', {
            write: (line: string): void => {
              options.logs?.push(line);
            },
          }),
        }),
    minecraft: {
      avatars: {
        findAvailableCapes: unavailable,
        findCape: unavailable,
        findProcessedSkin: unavailable,
        findRawSkin: unavailable,
        render: unavailable,
      },
      players: {
        findProfileById: (uuid) => Promise.resolve(players.find((player) => player.uuid === uuid)),
        findProfileByName: (name) =>
          Promise.resolve(
            players.find((player) => player.username.toLowerCase() === name.toLowerCase()),
          ),
      },
      skins: { fetchSkin: unavailable },
    },
    minecraftBaseDomain: 'craftlogin.com',
    nodeEnvironment: 'test',
    oidcHandler:
      options.oidcHandler ??
      ((_request: IncomingMessage, response: ServerResponse): void => {
        response.statusCode = 404;
        response.end();
      }),
    ...(options.ownerUuid === undefined ? {} : { ownerUuid: options.ownerUuid }),
    readiness: { check: unavailable },
    redis: { eval: unavailable, get: () => Promise.resolve(null) },
    users: {
      findCurrentUser: async (uuid) => {
        await options.viewerGate?.();
        return { username: 'VerifiedPlayer', uuid };
      },
      findStoredUsernames: (uuids) =>
        Promise.resolve(
          new Map(
            uuids.map((uuid) => [uuid, uuid === otherUuid ? 'OtherPlayer' : 'VerifiedPlayer']),
          ),
        ),
    },
  });
}

function createProviderFetch(options: ConsoleServerOptions): typeof fetch {
  return (input, init) => {
    const target =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    options.fetchCalls?.push(target);
    if (!target.endsWith('/oauth2/token')) {
      return Promise.resolve(Response.json({ sub: viewerUuid }));
    }
    if (options.tokenBehavior === 'failure') {
      return Promise.resolve(new Response('unavailable', { status: 500 }));
    }
    expect(init?.method).toBe('POST');
    return Promise.resolve(
      Response.json({
        access_token: 'console-access-token',
        id_token: consoleIdToken(
          options.idTokenSubject ?? viewerUuid,
          options.authenticationMethods ?? ['minecraft_online_mode'],
        ),
        token_type: 'Bearer',
      }),
    );
  };
}

function createAuthentication(
  options: ConsoleServerOptions,
  session: AuthenticatedDeveloperSession,
): DeveloperAuthentication {
  let authenticated = options.authenticated ?? true;
  return {
    authenticate: (_request, reply): Promise<AuthenticatedDeveloperSession | undefined> => {
      if (!authenticated) {
        return Promise.resolve(undefined);
      }
      void reply.setCookie('__Host-craftlogin_developer_session', 'signed-test-session', {
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        secure: true,
      });
      return Promise.resolve(session);
    },
    logout: (current): Promise<void> => {
      authenticated = false;
      options.writes?.push(['logout', current.userUuid]);
      return Promise.resolve();
    },
    require: (): Promise<AuthenticatedDeveloperSession> =>
      authenticated
        ? Promise.resolve(session)
        : Promise.reject(new ApiError(401, 'developer_unauthorized', 'Sign in to continue.')),
    requireAdministrator: (current): void => {
      if (current.role !== 'admin') {
        throw new ApiError(403, 'forbidden', english.api.errors.administratorRequired);
      }
    },
    requireCsrf: (current, candidate): void => {
      if (candidate !== current.csrfToken) {
        throw new ApiError(403, 'forbidden', english.api.errors.csrfInvalid);
      }
    },
  };
}

// The console reads an ID token straight from the token endpoint over TLS, so
// OIDC Core 3.1.3.7 lets it skip the signature; this fake needs only the payload.
function consoleIdToken(subject: string, amr: readonly string[]): string {
  const payload = Buffer.from(JSON.stringify({ amr, sub: subject })).toString('base64url');
  return `header.${payload}.signature`;
}

/** A form submission with a valid CSRF token unless the fields replace it. */
export function formPost(
  url: string,
  fields: Readonly<Record<string, string>> = {},
): InjectOptions {
  return {
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    method: 'POST',
    payload: new URLSearchParams({ csrfToken, ...fields }).toString(),
    url,
  };
}

const auditEntrySchema = z.object({
  actorUuid: z.string(),
  audit: z.literal(true),
  developerUuid: z.string().optional(),
  event: z.string(),
});

export function auditEvents(
  logs: readonly string[],
): Omit<z.infer<typeof auditEntrySchema>, 'audit'>[] {
  return logs.flatMap((line) => {
    const entry = auditEntrySchema.safeParse(JSON.parse(line));
    if (!entry.success) {
      return [];
    }
    const { actorUuid, developerUuid, event } = entry.data;
    return [{ actorUuid, ...(developerUuid === undefined ? {} : { developerUuid }), event }];
  });
}
