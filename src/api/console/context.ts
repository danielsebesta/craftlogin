import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from 'fastify';

import type { AppManager, ManagedApp } from '../../developers/app-management.js';
import type { DeveloperAccessRepository } from '../../developers/developer-repository.js';
import type {
  AuthenticatedDeveloperSession,
  DeveloperSessionService,
} from '../../developers/session-service.js';
import { english } from '../../locales/en.js';
import type { MinecraftPlayerLookup } from '../../mojang/client.js';
import type { AppRegistrar } from '../app-registration.js';
import type { CurrentUserLookup, StoredUsernameLookup } from '../current-user.js';
import type { DeveloperAuthentication } from '../developer-authentication.js';
import { ApiError } from '../errors.js';
import { PAGE_CONTENT_SECURITY_POLICY } from '../page-csp.js';
import { isFirstPartyApp } from './app-view.js';
import { noticeUrl } from './notices.js';
import { SIGN_IN_PATH } from './paths.js';
import type { ConsoleViewer } from './shell.js';

export interface DeveloperRoutesOptions {
  readonly appManager: AppManager;
  readonly apps: AppRegistrar;
  readonly authentication: DeveloperAuthentication;
  readonly consoleClient: { readonly clientId: string };
  readonly developers: DeveloperAccessRepository;
  readonly fetchImplementation?: typeof fetch;
  readonly httpPort: number;
  readonly issuer: string;
  readonly logger: FastifyBaseLogger;
  readonly ownerUuid?: string;
  readonly players?: MinecraftPlayerLookup;
  readonly sessions: Pick<
    DeveloperSessionService,
    'create' | 'list' | 'revokeAll' | 'revokeByKeyId'
  >;
  readonly users: CurrentUserLookup & StoredUsernameLookup;
}

export interface AppParams {
  readonly id: string;
}

export interface CsrfBody {
  readonly csrfToken: string;
}

/** Undefined means the reply already leads to the sign-in. */
export async function requireSession(
  options: DeveloperRoutesOptions,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AuthenticatedDeveloperSession | undefined> {
  const session = await options.authentication.authenticate(request, reply);
  if (session === undefined) {
    await reply.redirect(SIGN_IN_PATH, 303);
  }
  return session;
}

export async function loadViewer(
  options: DeveloperRoutesOptions,
  session: AuthenticatedDeveloperSession,
): Promise<ConsoleViewer> {
  const [user, pendingReviews] = await Promise.all([
    options.users.findCurrentUser(session.userUuid),
    session.role === 'admin' ? options.appManager.countPendingReview() : undefined,
  ]);
  if (user?.uuid !== session.userUuid) {
    throw new ApiError(500, 'internal_error', english.api.errors.internal);
  }
  return {
    csrfToken: session.csrfToken,
    ...(pendingReviews === undefined ? {} : { pendingReviews }),
    role: session.role,
    username: user.username,
    uuid: session.userUuid,
  };
}

/**
 * One application the session may manage, never a first-party client. Undefined means
 * the reply already leads back to the list, which says that there is no such application.
 */
export async function requireApplication(
  options: DeveloperRoutesOptions,
  session: AuthenticatedDeveloperSession,
  reply: FastifyReply,
  appId: string,
): Promise<ManagedApp | undefined> {
  const app = await options.appManager.find(appId, session.userUuid, session.role);
  if (app === undefined || isFirstPartyApp(app)) {
    await redirectToMissingApplication(reply);
    return undefined;
  }
  return app;
}

export async function redirectToMissingApplication(reply: FastifyReply): Promise<void> {
  await reply.redirect(noticeUrl('applications', 'app-not-found'), 303);
}

/** Stored name of the owner. Only administrators see it, so nobody else pays for the query. */
export async function findOwnerName(
  options: DeveloperRoutesOptions,
  viewer: ConsoleViewer,
  app: ManagedApp,
): Promise<{ readonly ownerName?: string }> {
  if (viewer.role !== 'admin' || app.ownerUuid === undefined) {
    return {};
  }
  const names = await options.users.findStoredUsernames([app.ownerUuid]);
  const ownerName = names.get(app.ownerUuid);
  return ownerName === undefined ? {} : { ownerName };
}

export async function findOwnerNames(
  options: DeveloperRoutesOptions,
  apps: readonly ManagedApp[],
): Promise<ReadonlyMap<string, string>> {
  return await options.users.findStoredUsernames(
    apps.flatMap((app): string[] => (app.ownerUuid === undefined ? [] : [app.ownerUuid])),
  );
}

export async function sendPage(
  reply: FastifyReply,
  html: string,
  statusCode: 200 | 201 | 400 | 403 | 409 | 413 = 200,
): Promise<void> {
  await reply
    .status(statusCode)
    .headers({
      'cache-control': 'no-store',
      'content-security-policy': PAGE_CONTENT_SECURITY_POLICY,
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
    })
    .type('text/html; charset=utf-8')
    .send(html);
}

/** For a body that failed validation and may therefore have any shape. */
export function readStringField(source: unknown, key: string): string | undefined {
  const value = isRecord(source) ? source[key] : undefined;
  return typeof value === 'string' ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
