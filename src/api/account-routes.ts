import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';

import { servesIcon } from '../developers/app-icon-store.js';
import { ACCOUNT_CLIENT_ID, CONSOLE_CLIENT_ID } from '../developers/console-client.js';
import { getErrorKind } from '../logging/error-kind.js';
import { RedisOidcAdapter } from '../oauth/redis-oidc-adapter.js';
import {
  accountDeleteToken,
  accountRevokeToken,
  OIDC_INTERACTION_COOKIE,
  OIDC_INTERACTION_SIGNATURE_COOKIE,
  OIDC_RESUME_COOKIE,
  OIDC_RESUME_SIGNATURE_COOKIE,
  OIDC_SESSION_COOKIE,
  OIDC_SESSION_SIGNATURE_COOKIE,
  readAccountSession,
  revokeTokenMatches,
  verifiedSessionId,
  type AccountSession,
} from './account-session.js';
import { accountStyles } from './account-assets.js';
import {
  renderAccountDeletedPage,
  renderAccountDeletionFailedPage,
  renderAccountDeletePage,
  renderAccountPage,
  renderAccountSignInPage,
  renderAccountSignOutFailedPage,
  type ConnectedServiceView,
} from './account-page.js';
import { registerAccountSignInRoutes } from './account-sign-in-routes.js';
import type { DeveloperAccessRepository } from '../developers/developer-repository.js';
import type { DeveloperSessionService } from '../developers/session-service.js';
import type { CurrentUserLookup } from './current-user.js';
import { PAGE_CONTENT_SECURITY_POLICY } from './page-csp.js';
import {
  accountDeleteRateLimit,
  accountPageRateLimit,
  accountRevokeRateLimit,
} from './rate-limit.js';
import {
  accountDeletePageRouteSchema,
  accountDeleteRouteSchema,
  accountPageRouteSchema,
  accountRevokeRouteSchema,
  landingAssetRouteSchema,
} from './schemas.js';

interface ConnectedGrantRow {
  readonly adapterPayload: unknown;
  readonly app: {
    readonly iconHash: string | null;
    readonly name: string;
    readonly owner: { readonly blockedAt: Date | null } | null;
    readonly verifiedAt: Date | null;
  };
  readonly clientId: string;
  readonly expiresAt: Date;
  readonly grantIdHash: string;
}

/** The exact Prisma surface the account page needs; the real client satisfies it. */
export interface AccountTokenStore {
  readonly oidcGrant: {
    updateMany(options: {
      where: { clientId?: string; revokedAt: null; userUuid: string };
      data: { revokedAt: Date };
    }): Promise<{ count: number }>;
    findMany(options: {
      select: {
        adapterPayload: true;
        app: {
          select: {
            iconHash: true;
            name: true;
            owner: { select: { blockedAt: true } };
            verifiedAt: true;
          };
        };
        clientId: true;
        expiresAt: true;
        grantIdHash: true;
      };
      where: {
        clientId: { not: string };
        expiresAt: { gt: Date };
        revokedAt: null;
        userUuid: string;
      };
    }): Promise<readonly ConnectedGrantRow[]>;
  };
}

const connectedGrantSelect = {
  adapterPayload: true,
  app: {
    select: {
      iconHash: true,
      name: true,
      owner: { select: { blockedAt: true } },
      verifiedAt: true,
    },
  },
  clientId: true,
  expiresAt: true,
  grantIdHash: true,
} as const;

const connectedGrantPayloadSchema = z.looseObject({
  grantId: z.string().min(1).max(512).optional(),
  iat: z.number().int().positive().optional(),
  scope: z.string().optional(),
  openid: z.object({ scope: z.string().optional() }).optional(),
});

/** Another sign-in in the same browser replaces the session that the tokens of a page belong to. */
const STALE_FORM_PATH = '/account?stale=1';
const DELETED_PATH = '/account?deleted=1';

interface AccountPageQuery {
  readonly deleted?: string;
  readonly revoked?: string;
  readonly signin?: string;
  readonly stale?: string;
}

interface AccountRevokeBody {
  readonly client: string;
  readonly token: string;
}

interface AccountDeleteBody {
  /** Sent by the page that reports a deletion whose sign-out failed. */
  readonly step?: 'sign-out';
  readonly token: string;
}

export interface AccountRoutesOptions {
  readonly cookieKeys: readonly string[];
  readonly database: AccountTokenStore;
  readonly developers: Pick<DeveloperAccessRepository, 'deleteAccount' | 'previewAccountDeletion'>;
  readonly developerSessions: Pick<DeveloperSessionService, 'revokeAll'>;
  readonly fetchImplementation?: typeof fetch;
  readonly httpPort: number;
  readonly issuer: string;
  readonly logger: Pick<FastifyBaseLogger, 'error' | 'info' | 'warn'>;
  readonly redis: Pick<Redis, 'eval' | 'get'>;
  readonly users: CurrentUserLookup;
}

export function registerAccountRoutes(
  server: FastifyInstance,
  options: AccountRoutesOptions,
): void {
  const signingKey = options.cookieKeys[0];
  if (signingKey === undefined) {
    throw new TypeError('A cookie signing key is required for the account page');
  }
  const sessions = new RedisOidcAdapter('Session', options.redis);
  const readSession = async (request: FastifyRequest): Promise<AccountSession | undefined> =>
    await readAccountSession(request, options.cookieKeys, sessions, options.logger);
  const wasJustDeleted = async (request: FastifyRequest): Promise<boolean> => {
    const jti = verifiedSessionId(request, options.cookieKeys);
    return jti !== undefined && (await sessions.endedByAccountDeletion(jti));
  };

  registerAccountSignInRoutes(server, {
    ...(options.fetchImplementation === undefined
      ? {}
      : { fetchImplementation: options.fetchImplementation }),
    httpPort: options.httpPort,
    issuer: options.issuer,
    logger: options.logger,
    readSession,
  });

  server.get(
    '/assets/account.css',
    { schema: landingAssetRouteSchema },
    async (_request, reply): Promise<void> => {
      void reply.header('cache-control', 'public, max-age=0, must-revalidate');
      await reply.type('text/css; charset=utf-8').send(accountStyles);
    },
  );

  server.get<{ Querystring: AccountPageQuery }>(
    '/account',
    { config: { rateLimit: accountPageRateLimit }, schema: accountPageRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await readSession(request);
      setAccountPageHeaders(reply);
      if (session === undefined) {
        const deleted = request.query.deleted === '1';
        // The cookies go with this page and not with the redirect to it. A second click on the
        // form still arrives in between, and its cookie says that the account is gone.
        if (deleted && (await wasJustDeleted(request))) {
          clearOidcCookies(reply);
        }
        await reply
          .type('text/html; charset=utf-8')
          .send(
            deleted
              ? renderAccountDeletedPage()
              : renderAccountSignInPage({ failed: request.query.signin === 'failed' }),
          );
        return;
      }
      const [user, tokens] = await Promise.all([
        options.users.findCurrentUser(session.accountId),
        options.database.oidcGrant.findMany({
          select: connectedGrantSelect,
          where: {
            // The sign-in of this page is not a connected application: its tokens are
            // dropped at once, and disconnecting it would not sign the player out.
            clientId: { not: ACCOUNT_CLIENT_ID },
            expiresAt: { gt: new Date() },
            revokedAt: null,
            userUuid: session.accountId,
          },
        }),
      ]);
      await reply.type('text/html; charset=utf-8').send(
        renderAccountPage({
          accountUuid: session.accountId,
          ...(request.query.revoked === '1' ? { notice: 'revoked' as const } : {}),
          ...(request.query.stale === '1' ? { notice: 'stale' as const } : {}),
          services: groupConnectedServices(tokens, signingKey, session),
          signedInAtSeconds: session.issuedAtSeconds,
          ...(user === undefined ? {} : { username: user.username }),
        }),
      );
    },
  );

  server.post<{ Body: AccountRevokeBody }>(
    '/account/revoke',
    { config: { rateLimit: accountRevokeRateLimit }, schema: accountRevokeRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await readSession(request);
      if (session === undefined) {
        await reply.redirect('/account', 303);
        return;
      }
      const { client, token } = request.body;
      if (!revokeTokenMatches(accountRevokeToken(signingKey, session.jti, client), token)) {
        await reply.redirect(STALE_FORM_PATH, 303);
        return;
      }
      // This single write revokes authorizations, including those without a
      // refresh token. Token issuance locks the same grant row; all adapters
      // reject revoked grants, even if an in-flight Redis write finishes later.
      const removed = await options.database.oidcGrant.updateMany({
        where: { clientId: client, userUuid: session.accountId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      // The console keeps its own sessions, which outlive the grant they started from.
      if (client === CONSOLE_CLIENT_ID) {
        await options.developerSessions.revokeAll(session.accountId);
      }
      options.logger.info(
        { clientId: client, removed: removed.count, userUuid: session.accountId },
        'Account revoked application authorizations',
      );
      await reply.redirect('/account?revoked=1', 303);
    },
  );

  server.get(
    '/account/delete',
    { config: { rateLimit: accountPageRateLimit }, schema: accountDeletePageRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await readSession(request);
      if (session === undefined) {
        await reply.redirect('/account', 303);
        return;
      }
      const [user, apps] = await Promise.all([
        options.users.findCurrentUser(session.accountId),
        options.developers.previewAccountDeletion(session.accountId),
      ]);
      setAccountPageHeaders(reply);
      await reply.type('text/html; charset=utf-8').send(
        renderAccountDeletePage({
          accountUuid: session.accountId,
          apps,
          deleteToken: accountDeleteToken(signingKey, session.jti),
          ...(user === undefined ? {} : { username: user.username }),
        }),
      );
    },
  );

  server.post<{ Body: AccountDeleteBody }>(
    '/account/delete',
    { config: { rateLimit: accountDeleteRateLimit }, schema: accountDeleteRouteSchema },
    async (request, reply): Promise<void> => {
      const session = await readSession(request);
      if (session === undefined) {
        await reply.redirect((await wasJustDeleted(request)) ? DELETED_PATH : '/account', 303);
        return;
      }
      if (!revokeTokenMatches(accountDeleteToken(signingKey, session.jti), request.body.token)) {
        await reply.redirect(STALE_FORM_PATH, 303);
        return;
      }
      // The player may have verified again since the deletion. Finishing the sign-out must not
      // delete that new account.
      let deleted = request.body.step === 'sign-out';
      try {
        if (!deleted) {
          await deleteStoredAccount(options, session.accountId);
          deleted = true;
        }
        await endAccountSessions(options, sessions, session);
      } catch (error: unknown) {
        // An attempt before this one may have deleted the account already.
        deleted ||= await isAccountGone(options.users, session.accountId);
        options.logger.error(
          { deleted, errorKind: getErrorKind(error), userUuid: session.accountId },
          'Account deletion did not finish',
        );
        setAccountPageHeaders(reply);
        await reply
          .status(500)
          .type('text/html; charset=utf-8')
          .send(
            deleted
              ? renderAccountSignOutFailedPage({ deleteToken: request.body.token })
              : renderAccountDeletionFailedPage(),
          );
        return;
      }
      await reply.redirect(DELETED_PATH, 303);
    },
  );
}

/** This step and the next can run again after a failure, because the session they need ends last. */
async function deleteStoredAccount(
  options: AccountRoutesOptions,
  accountId: string,
): Promise<void> {
  await options.developerSessions.revokeAll(accountId);
  const { deletedApps, retained } = await options.developers.deleteAccount(accountId);
  for (const app of deletedApps) {
    options.logger.info(
      {
        actorUuid: accountId,
        appId: app.id,
        audit: true,
        clientId: app.clientId,
        event: 'developer_app_deleted',
      },
      'Account deletion removed an application',
    );
  }
  if (retained !== undefined) {
    options.logger.info(
      { reason: retained, userUuid: accountId },
      'Account deletion kept a protected developer record',
    );
  }
}

async function endAccountSessions(
  options: AccountRoutesOptions,
  sessions: RedisOidcAdapter,
  { accountId, jti }: AccountSession,
): Promise<void> {
  // First, so a second click learns about the deletion as soon as its session is over.
  await sessions.rememberDeletedAccount(jti);
  // Again, for a console sign-in that was still running during the first call.
  await options.developerSessions.revokeAll(accountId);
  await sessions.invalidateAccountSessions(accountId);
  await sessions.destroy(jti);
  options.logger.info({ userUuid: accountId }, 'Account identity erased');
}

async function isAccountGone(users: CurrentUserLookup, accountId: string): Promise<boolean> {
  try {
    return (await users.findCurrentUser(accountId)) === undefined;
  } catch {
    // Nobody knows, so the page must not claim it.
    return false;
  }
}

function tokenMetadata(payload: unknown): {
  readonly grantId?: string | undefined;
  readonly iat?: number | undefined;
  readonly scope?: string | undefined;
} {
  const parsed = connectedGrantPayloadSchema.safeParse(payload);
  return parsed.success
    ? { ...parsed.data, scope: parsed.data.openid?.scope ?? parsed.data.scope }
    : {};
}

function groupConnectedServices(
  tokens: readonly ConnectedGrantRow[],
  signingKey: string,
  session: AccountSession,
): ConnectedServiceView[] {
  interface ServiceGroup {
    iconHash: string | null;
    name: string;
    rowCount: number;
    scopes: Set<string>;
    signedInAtSeconds?: number;
    validUntil: Date;
    verified: boolean;
  }
  const groups = new Map<string, ServiceGroup>();
  for (const row of tokens) {
    const metadata = tokenMetadata(row.adapterPayload);
    const existing = groups.get(row.clientId);
    if (existing === undefined) {
      groups.set(row.clientId, {
        iconHash: servesIcon({ clientId: row.clientId, owner: row.app.owner })
          ? row.app.iconHash
          : null,
        name: row.app.name,
        rowCount: 1,
        scopes: scopeSet(metadata.scope),
        validUntil: row.expiresAt,
        verified: row.app.verifiedAt !== null,
        ...(metadata.iat === undefined ? {} : { signedInAtSeconds: metadata.iat }),
      });
      continue;
    }
    existing.rowCount += 1;
    if (row.expiresAt > existing.validUntil) {
      existing.validUntil = row.expiresAt;
    }
    if (
      metadata.iat !== undefined &&
      (existing.signedInAtSeconds === undefined || metadata.iat < existing.signedInAtSeconds)
    ) {
      existing.signedInAtSeconds = metadata.iat;
    }
    for (const scope of scopeSet(metadata.scope)) {
      existing.scopes.add(scope);
    }
  }
  return [...groups.entries()]
    .map(([clientId, group]): ConnectedServiceView => ({
      clientId,
      ...(group.iconHash === null
        ? {}
        : {
            iconUrl: `/api/apps/${encodeURIComponent(clientId)}/icon?v=${encodeURIComponent(group.iconHash)}`,
          }),
      name: group.name,
      revokeToken: accountRevokeToken(signingKey, session.jti, clientId),
      scopes: [...group.scopes].sort(),
      sessionCount: group.rowCount,
      ...(group.signedInAtSeconds === undefined
        ? {}
        : { signedInAtSeconds: group.signedInAtSeconds }),
      validUntil: group.validUntil,
      verified: group.verified,
    }))
    .sort((a, b): number => a.name.localeCompare(b.name) || a.clientId.localeCompare(b.clientId));
}

function scopeSet(scope: string | undefined): Set<string> {
  return new Set((scope ?? '').split(/\s+/u).filter((token): boolean => token.length > 0));
}

function clearOidcCookies(reply: FastifyReply): void {
  const attributes = { httpOnly: true, path: '/', sameSite: 'lax', secure: true } as const;
  for (const name of [
    OIDC_SESSION_COOKIE,
    OIDC_SESSION_SIGNATURE_COOKIE,
    OIDC_INTERACTION_COOKIE,
    OIDC_INTERACTION_SIGNATURE_COOKIE,
    OIDC_RESUME_COOKIE,
    OIDC_RESUME_SIGNATURE_COOKIE,
  ]) {
    void reply.clearCookie(name, attributes);
  }
}

function setAccountPageHeaders(reply: FastifyReply): void {
  void reply.headers({
    'cache-control': 'no-store',
    'content-security-policy': PAGE_CONTENT_SECURITY_POLICY,
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
  });
}
