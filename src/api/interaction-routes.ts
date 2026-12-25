import type { IncomingMessage, ServerResponse } from 'node:http';

import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';

import { english } from '../locales/en.js';
import { getErrorKind } from '../logging/error-kind.js';
import type { MinecraftPlayerLookup } from '../mojang/client.js';
import type {
  AnsweredOAuthInteraction,
  OAuthInteractionAbortion,
  OAuthInteractionCompletion,
  PendingOAuthInteraction,
} from '../oauth/interaction-service.js';
import {
  OAuthInteractionExpiredError,
  OAuthInteractionStateError,
} from '../oauth/interaction-gateway.js';
import { VerificationStateError } from '../verification/redis-verification-store.js';
import { renderInteractionErrorPage } from './interaction-error-page.js';
import type { VerificationStatus } from '../verification/types.js';
import {
  SkinVerificationStateError,
  type SkinVerificationChallenge,
} from '../verification/redis-skin-verification-store.js';
import {
  SkinVerificationPlayerNotFoundError,
  SkinVerificationResolutionError,
} from '../verification/skin-verification-service.js';
import { renderAutoForwardPage } from './auto-forward-page.js';
import { ApiError } from './errors.js';
import { interactionScript, interactionStyles } from './interaction-assets.js';
import {
  renderInteractionPage,
  type InteractionOwner,
  type InteractionPageInput,
  type SkinProblem,
} from './interaction-page.js';
import { PAGE_CONTENT_SECURITY_POLICY } from './page-csp.js';
import {
  interactionPageRateLimit,
  skinVerificationLookupRateLimit,
  skinVerificationStartRateLimit,
  verificationStatusRateLimit,
} from './rate-limit.js';
import {
  interactionAbortRouteSchema,
  interactionAssetRouteSchema,
  interactionCompleteRouteSchema,
  interactionNotYouRouteSchema,
  interactionPageRouteSchema,
  interactionStatusRouteSchema,
  skinVerificationDiscardRouteSchema,
  skinVerificationDownloadRouteSchema,
  skinVerificationLookupRouteSchema,
  skinVerificationStartRouteSchema,
  skinVerificationStatusRouteSchema,
} from './schemas.js';

interface InteractionParams {
  readonly uid: string;
}

interface SkinVerificationBody {
  readonly username: string;
}

interface SkinVerificationLookupQuery {
  readonly username: string;
}

interface InteractionPageQuery {
  readonly confirm?: NonNullable<InteractionPageInput['confirmProblem']>;
  readonly method?: NonNullable<InteractionPageInput['selectedMethod']>;
  readonly skin?: SkinProblem;
}

interface InteractionCompletionBody {
  readonly code?: string;
}

export interface ApiInteractionService {
  abort(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<OAuthInteractionAbortion>;
  switchAccount?(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<OAuthInteractionAbortion>;
  start(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<AnsweredOAuthInteraction | PendingOAuthInteraction>;
  resetVerification(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<void>;
  status(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<VerificationStatus>;
  complete(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
    confirmationCode?: string,
  ): Promise<OAuthInteractionCompletion>;
  prepareMicrosoft?(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<{ readonly interactionId: string }>;
  prepareMicrosoftCallback?(interactionId: string): Promise<{ readonly interactionId: string }>;
  checkSkin?(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<VerificationStatus>;
  lookupSkin?(
    request: IncomingMessage,
    response: ServerResponse,
    username: string,
    expectedInteractionId?: string,
  ): Promise<
    import('../verification/skin-verification-service.js').SkinVerificationLookup | undefined
  >;
  getSkinChallenge?(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<SkinVerificationChallenge | undefined>;
  startSkin?(
    request: IncomingMessage,
    response: ServerResponse,
    username: string,
    expectedInteractionId?: string,
  ): Promise<unknown>;
  discardSkin?(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<void>;
}

export interface ClientDirectoryEntry {
  /** Registration time, shown to players as the age of the application. */
  readonly createdAt?: Date;
  /** Current application icon version, absent when the client has no icon. */
  readonly iconHash?: string;
  readonly name: string;
  /** Server-side opt-in; a client that has not chosen it never offers skin verification. */
  readonly skinVerificationEnabled?: boolean;
  /** Manual verification label shown beside the app name on the consent screen. */
  readonly verified: boolean;
}

export interface ClientDirectoryLookup {
  findClient(clientId: string): Promise<ClientDirectoryEntry | undefined>;
  findClientOwnerUuid(clientId: string): Promise<string | undefined>;
}

export interface AccountNameLookup {
  findCurrentUser(uuid: string): Promise<{ readonly username: string } | undefined>;
}

export interface InteractionRoutesOptions {
  readonly accounts?: AccountNameLookup;
  readonly clients: ClientDirectoryLookup;
  readonly interactions: ApiInteractionService;
  readonly minecraftBaseDomain: string;
  readonly players?: MinecraftPlayerLookup;
}

export function registerInteractionRoutes(
  server: FastifyInstance,
  options: InteractionRoutesOptions,
): void {
  server.get<{ Params: InteractionParams; Querystring: InteractionPageQuery }>(
    '/interaction/:uid',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: interactionPageRouteSchema,
    },
    async (request, reply): Promise<void> => {
      let interaction: AnsweredOAuthInteraction | PendingOAuthInteraction;
      try {
        interaction = await options.interactions.start(request.raw, reply.raw, request.params.uid);
      } catch (error: unknown) {
        if (await sendInteractionErrorPage(reply, error)) {
          return;
        }
        throw error;
      }
      if (interaction.kind === 'answered') {
        await sendForwardPage(reply, interaction.redirectTo);
        return;
      }
      const client = await options.clients.findClient(interaction.clientId);
      const appName = client?.name ?? interaction.clientId;
      const ownerUuid = await options.clients.findClientOwnerUuid(interaction.clientId);
      const owner =
        ownerUuid === undefined ? undefined : await resolveOwner(options.players, ownerUuid);
      const account =
        interaction.accountId === undefined || options.accounts === undefined
          ? undefined
          : await options.accounts.findCurrentUser(interaction.accountId);

      setInteractionHeaders(reply);
      await reply.type('text/html; charset=utf-8').send(
        renderInteractionPage({
          ...(client?.createdAt === undefined ? {} : { appActiveSince: client.createdAt }),
          appName,
          ...(client?.iconHash === undefined
            ? {}
            : {
                appIconUrl: `/api/apps/${encodeURIComponent(interaction.clientId)}/icon?v=${client.iconHash}`,
              }),
          ...(client?.verified === true ? { appVerified: true } : {}),
          ...(interaction.code === undefined ? {} : { code: interaction.code }),
          interactionId: interaction.interactionId,
          minecraftBaseDomain: options.minecraftBaseDomain,
          kind: interaction.kind,
          redirectHost: interaction.redirectHost,
          ...(account === undefined ? {} : { accountName: account.username }),
          ...(interaction.accountId === undefined
            ? {}
            : {
                accountAvatarUrl: `/api/avatars/${encodeURIComponent(interaction.accountId)}/face?size=64&layers=all`,
              }),
          ...(owner === undefined ? {} : { owner }),
          scope: interaction.scope,
          ...(interaction.verifiedPlayer === undefined
            ? {}
            : { verifiedPlayer: interaction.verifiedPlayer }),
          ...(interaction.requiresConfirmCode === true ? { requiresConfirmCode: true } : {}),
          ...(request.query.confirm === undefined ? {} : { confirmProblem: request.query.confirm }),
          ...(request.query.method === undefined ? {} : { selectedMethod: request.query.method }),
          ...(request.query.skin === undefined ? {} : { skinProblem: request.query.skin }),
          ...(interaction.skinChallenge === undefined
            ? {}
            : { skinChallenge: interaction.skinChallenge }),
          ...(interaction.allowsSkinVerification === undefined
            ? {}
            : { allowsSkinVerification: interaction.allowsSkinVerification }),
          ...(interaction.allowsOnlineVerification === undefined
            ? {}
            : { allowsOnlineVerification: interaction.allowsOnlineVerification }),
          ...(interaction.allowsMicrosoftVerification === undefined
            ? {}
            : { allowsMicrosoftVerification: interaction.allowsMicrosoftVerification }),
        }),
      );
    },
  );

  server.get<{ Params: InteractionParams }>(
    '/interaction/:uid/status',
    {
      config: { rateLimit: verificationStatusRateLimit },
      schema: interactionStatusRouteSchema,
    },
    async (request, reply): Promise<void> => {
      const verification = await options.interactions.status(
        request.raw,
        reply.raw,
        request.params.uid,
      );
      void reply.header('cache-control', 'no-store');
      await reply.send({ status: verification.status });
    },
  );

  server.post<{ Params: InteractionParams }>(
    '/interaction/:uid/abort',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: interactionAbortRouteSchema,
    },
    async (request, reply): Promise<void> => {
      let abortion: OAuthInteractionAbortion;
      try {
        abortion = await options.interactions.abort(request.raw, reply.raw, request.params.uid);
      } catch (error: unknown) {
        if (isInteractionClientError(error)) {
          await reply.redirect(interactionPageUrl(request.params.uid), 303);
          return;
        }
        throw error;
      }
      await sendForwardPage(reply, abortion.redirectTo);
    },
  );

  server.post<{ Body: SkinVerificationBody; Params: InteractionParams }>(
    '/interaction/:uid/skin/start',
    {
      config: { rateLimit: skinVerificationStartRateLimit },
      // A browser form posts here, so every failure returns to the page, including a rejected
      // username and an exhausted limit, which never reach the handler. The answer depends
      // only on the submitted form, never on whether some other interaction exists.
      errorHandler: (error, request, reply): void => {
        if (error.validationContext === 'params') {
          throw error;
        }
        const pageUrl = interactionPageUrl(request.params.uid);
        const problem = skinProblemOf(error);
        if (problem === undefined && isInteractionClientError(error)) {
          void reply.redirect(pageUrl, 303);
          return;
        }
        if (problem === undefined) {
          request.log.error(
            { errorKind: getErrorKind(error), requestId: request.id },
            'Skin verification start failed',
          );
        }
        void reply.redirect(`${pageUrl}?skin=${problem ?? 'unavailable'}`, 303);
      },
      schema: skinVerificationStartRouteSchema,
    },
    async (request, reply): Promise<void> => {
      if (options.interactions.startSkin === undefined) {
        throw new ApiError(501, 'internal_error', english.api.errors.internal);
      }
      await options.interactions.startSkin(
        request.raw,
        reply.raw,
        request.body.username,
        request.params.uid,
      );
      await reply.redirect(interactionPageUrl(request.params.uid), 303);
    },
  );

  server.post<{ Params: InteractionParams }>(
    '/interaction/:uid/skin/discard',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: skinVerificationDiscardRouteSchema,
    },
    async (request, reply): Promise<void> => {
      if (options.interactions.discardSkin === undefined) {
        throw new ApiError(501, 'internal_error', english.api.errors.internal);
      }
      try {
        await options.interactions.discardSkin(request.raw, reply.raw, request.params.uid);
      } catch (error: unknown) {
        if (isInteractionClientError(error)) {
          await reply.redirect(interactionPageUrl(request.params.uid), 303);
          return;
        }
        throw error;
      }
      await reply.redirect(`${interactionPageUrl(request.params.uid)}?method=skin`, 303);
    },
  );

  server.get<{ Params: InteractionParams; Querystring: SkinVerificationLookupQuery }>(
    '/interaction/:uid/skin/lookup',
    {
      config: { rateLimit: skinVerificationLookupRateLimit },
      schema: skinVerificationLookupRouteSchema,
    },
    async (request, reply): Promise<void> => {
      if (options.interactions.lookupSkin === undefined) {
        throw new ApiError(501, 'internal_error', english.api.errors.internal);
      }
      try {
        const profile = await options.interactions.lookupSkin(
          request.raw,
          reply.raw,
          request.query.username,
          request.params.uid,
        );
        void reply.header('cache-control', 'no-store');
        await reply.send(
          profile === undefined
            ? { found: false }
            : {
                found: true,
                hasSkin: profile.hasSkin,
                model: profile.model,
                username: profile.username,
                uuid: profile.uuid,
              },
        );
      } catch (error: unknown) {
        if (error instanceof SkinVerificationResolutionError) {
          throw new ApiError(
            503,
            'service_unavailable',
            english.api.errors.minecraftSkinUnavailable,
            {
              cause: error,
            },
          );
        }
        throw error;
      }
    },
  );

  server.get<{ Params: InteractionParams }>(
    '/interaction/:uid/skin/download',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: skinVerificationDownloadRouteSchema,
    },
    async (request, reply): Promise<void> => {
      if (options.interactions.getSkinChallenge === undefined) {
        throw new ApiError(501, 'internal_error', english.api.errors.internal);
      }
      let challenge: SkinVerificationChallenge | undefined;
      try {
        challenge = await options.interactions.getSkinChallenge(
          request.raw,
          reply.raw,
          request.params.uid,
        );
      } catch (error: unknown) {
        if (isInteractionClientError(error)) {
          await reply.redirect(interactionPageUrl(request.params.uid), 303);
          return;
        }
        throw error;
      }
      if (challenge === undefined) {
        await reply.redirect(interactionPageUrl(request.params.uid), 303);
        return;
      }
      void reply.headers({
        'cache-control': 'no-store',
        'content-disposition': `attachment; filename="craftlogin-${challenge.username}.png"`,
        'x-content-type-options': 'nosniff',
      });
      await reply.type('image/png').send(challenge.body);
    },
  );

  server.get<{ Params: InteractionParams }>(
    '/interaction/:uid/skin/original-download',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: skinVerificationDownloadRouteSchema,
    },
    async (request, reply): Promise<void> => {
      if (options.interactions.getSkinChallenge === undefined) {
        throw new ApiError(501, 'internal_error', english.api.errors.internal);
      }
      let challenge: SkinVerificationChallenge | undefined;
      try {
        challenge = await options.interactions.getSkinChallenge(
          request.raw,
          reply.raw,
          request.params.uid,
        );
      } catch (error: unknown) {
        if (isInteractionClientError(error)) {
          await reply.redirect(interactionPageUrl(request.params.uid), 303);
          return;
        }
        throw error;
      }
      if (challenge?.originalBody === undefined) {
        await reply.redirect(interactionPageUrl(request.params.uid), 303);
        return;
      }
      void reply.headers({
        'cache-control': 'no-store',
        'content-disposition': `attachment; filename="craftlogin-${challenge.username}-original.png"`,
        'x-content-type-options': 'nosniff',
      });
      await reply.type('image/png').send(challenge.originalBody);
    },
  );

  server.get<{ Params: InteractionParams }>(
    '/interaction/:uid/skin/status',
    {
      config: { rateLimit: verificationStatusRateLimit },
      schema: skinVerificationStatusRouteSchema,
    },
    async (request, reply): Promise<void> => {
      if (options.interactions.checkSkin === undefined) {
        throw new ApiError(501, 'internal_error', english.api.errors.internal);
      }
      let verification: VerificationStatus;
      try {
        verification = await options.interactions.checkSkin(
          request.raw,
          reply.raw,
          request.params.uid,
        );
      } catch (error: unknown) {
        if (error instanceof SkinVerificationResolutionError) {
          throw new ApiError(
            503,
            'service_unavailable',
            english.api.errors.minecraftSkinUnavailable,
            { cause: error },
          );
        }
        throw error;
      }
      void reply.header('cache-control', 'no-store');
      await reply.send({ status: verification.status });
    },
  );

  server.post<{ Params: InteractionParams }>(
    '/interaction/:uid/not-you',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: interactionNotYouRouteSchema,
    },
    async (request, reply): Promise<void> => {
      try {
        await options.interactions.resetVerification(request.raw, reply.raw, request.params.uid);
      } catch (error: unknown) {
        // A moved-on interaction (completed, expired, or consent prompt) still
        // lands back on the friendly page rather than a JSON error.
        if (!isInteractionClientError(error)) {
          throw error;
        }
      }
      await reply.redirect(interactionPageUrl(request.params.uid), 303);
    },
  );

  server.post<{ Body: InteractionCompletionBody; Params: InteractionParams }>(
    '/interaction/:uid/complete',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: interactionCompleteRouteSchema,
    },
    async (request, reply): Promise<void> => {
      let completion: OAuthInteractionCompletion;
      try {
        completion = await options.interactions.complete(
          request.raw,
          reply.raw,
          request.params.uid,
          request.body.code,
        );
      } catch (error: unknown) {
        if (isInteractionClientError(error)) {
          await reply.redirect(interactionPageUrl(request.params.uid), 303);
          return;
        }
        throw error;
      }
      if (completion.status === 'complete') {
        await sendForwardPage(reply, completion.redirectTo);
        return;
      }
      await reply.redirect(
        `${interactionPageUrl(request.params.uid)}${COMPLETION_QUERIES[completion.status]}`,
        303,
      );
    },
  );

  server.post<{ Params: InteractionParams }>(
    '/interaction/:uid/switch',
    {
      config: { rateLimit: interactionPageRateLimit },
      schema: interactionAbortRouteSchema,
    },
    async (request, reply): Promise<void> => {
      if (options.interactions.switchAccount === undefined) {
        throw new ApiError(501, 'internal_error', english.api.errors.internal);
      }
      let result: OAuthInteractionAbortion;
      try {
        result = await options.interactions.switchAccount(
          request.raw,
          reply.raw,
          request.params.uid,
        );
      } catch (error: unknown) {
        if (isInteractionClientError(error)) {
          await reply.redirect(interactionPageUrl(request.params.uid), 303);
          return;
        }
        throw error;
      }
      await sendForwardPage(reply, result.redirectTo);
    },
  );

  server.get(
    '/assets/interaction.css',
    { schema: interactionAssetRouteSchema },
    async (_request, reply): Promise<void> => {
      void reply.header('cache-control', 'public, max-age=0, must-revalidate');
      await reply.type('text/css; charset=utf-8').send(interactionStyles);
    },
  );

  server.get(
    '/assets/interaction.js',
    { schema: interactionAssetRouteSchema },
    async (_request, reply): Promise<void> => {
      void reply.header('cache-control', 'public, max-age=0, must-revalidate');
      await reply.type('text/javascript; charset=utf-8').send(interactionScript);
    },
  );
}

// The page turns these into a sentence, so a player sees why the code did not finish sign-in.
const COMPLETION_QUERIES = {
  attempts_exhausted: '?confirm=exhausted',
  code_mismatch: '?confirm=incorrect',
  expired: '?confirm=expired',
  pending: '',
} as const satisfies Record<Exclude<OAuthInteractionCompletion['status'], 'complete'>, string>;

// Publisher identity is decorative; a failed Mojang lookup degrades to a short UUID.
async function resolveOwner(
  players: MinecraftPlayerLookup | undefined,
  ownerUuid: string,
): Promise<InteractionOwner> {
  let name: string | undefined;
  try {
    name = (await players?.findProfileById(ownerUuid))?.username;
  } catch {
    name = undefined;
  }
  return { name: name ?? `${ownerUuid.slice(0, 8)}…` };
}

function skinProblemOf(error: FastifyError): SkinProblem | undefined {
  if (error instanceof SkinVerificationPlayerNotFoundError) {
    return 'not-found';
  }
  if (
    error instanceof SkinVerificationResolutionError ||
    error instanceof SkinVerificationStateError
  ) {
    return 'unavailable';
  }
  if (error.statusCode === 429) {
    return 'limited';
  }
  return error.statusCode !== undefined && error.statusCode < 500 ? 'invalid' : undefined;
}

// Browser posts never see raw JSON: expired interactions become a friendly
// page or a redirect; unexpected failures reach the centralized JSON handler.
export function isInteractionClientError(error: unknown): boolean {
  return (
    error instanceof OAuthInteractionStateError ||
    error instanceof VerificationStateError ||
    error instanceof SkinVerificationStateError
  );
}

function interactionPageUrl(uid: string): string {
  return `/interaction/${encodeURIComponent(uid)}`;
}

async function sendForwardPage(reply: FastifyReply, targetUrl: string): Promise<void> {
  setInteractionHeaders(reply);
  await reply.type('text/html; charset=utf-8').send(renderAutoForwardPage(targetUrl));
}

async function sendInteractionErrorPage(reply: FastifyReply, error: unknown): Promise<boolean> {
  if (!isInteractionClientError(error)) {
    return false;
  }
  const expired = error instanceof OAuthInteractionExpiredError;
  setInteractionHeaders(reply);
  await reply
    .status(expired ? 410 : 404)
    .type('text/html; charset=utf-8')
    .send(renderInteractionErrorPage(expired ? 'expired' : 'invalid'));
  return true;
}

function setInteractionHeaders(reply: FastifyReply): void {
  void reply.headers({
    'cache-control': 'no-store',
    'content-security-policy': PAGE_CONTENT_SECURITY_POLICY,
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
  });
}
