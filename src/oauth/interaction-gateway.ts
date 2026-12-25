import type { IncomingMessage, ServerResponse } from 'node:http';

import type Provider from 'oidc-provider';
import { errors as oidcErrors } from 'oidc-provider';
import { z } from 'zod';

import type { AuthenticatedMinecraftPlayer, VerificationMethod } from '../verification/types.js';
import type { AccountUserStore } from './account-lookup.js';
import { permitsAuthenticationContext } from './authentication-context.js';
import {
  MICROSOFT_OAUTH_ACR,
  MINECRAFT_ONLINE_MODE_ACR,
  MINECRAFT_PROFILE_SKIN_ACR,
} from './constants.js';

// Only a player who cancels leaves this result, so it also tells a cancellation from an answer.
const CANCELLED_ERROR = 'access_denied';

const interactionContextSchema = z.object({
  clientId: z.string().min(1).max(64),
  interactionId: z.string().min(1).max(512),
  promptName: z.string(),
  scope: z.string().min(1),
  promptDetails: z
    .object({
      missingOIDCScope: z.array(z.string()).optional(),
      missingOIDCClaims: z.array(z.string()).optional(),
      missingResourceScopes: z.record(z.string(), z.array(z.string())).optional(),
    })
    .loose(),
  sessionAccountId: z.string().min(1).optional(),
  grantId: z.string().min(1).optional(),
  acrValues: z.string().optional(),
  redirectUri: z.string().optional(),
  answeredUrl: z.string().optional(),
});

export interface OAuthConsentDetails {
  readonly missingOIDCScope?: readonly string[] | undefined;
  readonly missingOIDCClaims?: readonly string[] | undefined;
  readonly missingResourceScopes?: Readonly<Record<string, readonly string[]>> | undefined;
}

export interface OAuthInteractionContext {
  readonly clientId: string;
  readonly interactionId: string;
  readonly promptName: string;
  readonly scope: string;
  readonly promptDetails: OAuthConsentDetails;
  readonly sessionAccountId?: string | undefined;
  readonly grantId?: string | undefined;
  readonly acrValues?: string | undefined;
  readonly redirectUri?: string | undefined;
  /** Where the browser continues once this prompt has its answer. Absent after a cancellation. */
  readonly answeredUrl?: string | undefined;
}

export interface OAuthInteractionGateway {
  abort(request: IncomingMessage, response: ServerResponse): Promise<string>;
  switchAccount?(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<string>;
  inspect(request: IncomingMessage, response: ServerResponse): Promise<OAuthInteractionContext>;
  findInteraction(interactionId: string): Promise<OAuthInteractionContext>;
  persistConsent?(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId: string,
  ): Promise<string>;
  persistVerifiedResult(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId: string,
    player: AuthenticatedMinecraftPlayer,
    resolvedAt: string,
    method: VerificationMethod,
  ): Promise<string>;
}

export class ProviderInteractionGateway implements OAuthInteractionGateway {
  public constructor(
    private readonly provider: Provider,
    private readonly accounts: AccountUserStore,
  ) {}

  public async abort(request: IncomingMessage, response: ServerResponse): Promise<string> {
    // A denied request finishes through oidc-provider so the client gets a
    // standard access_denied redirect.
    return await this.provider.interactionResult(request, response, {
      error: CANCELLED_ERROR,
      error_description: 'The user denied the authorization request.',
    });
  }

  public async switchAccount(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<string> {
    const interaction = await this.switchableInteraction(request, response);
    if (
      interaction.prompt.name !== 'consent' ||
      (expectedInteractionId !== undefined && interaction.uid !== expectedInteractionId)
    ) {
      throw new OAuthInteractionStateError('The account switch is not available here');
    }
    await this.requireRegisteredRedirect(interaction);
    if (interaction.session?.uid !== undefined) {
      const session = await this.provider.Session.findByUid(interaction.session.uid);
      if (session !== undefined) {
        await session.destroy();
      }
    }
    const authorizationUrl = new URL(`${this.provider.issuer}/oauth2/authorize`);
    const params = z
      .record(z.string(), z.union([z.string(), z.array(z.string())]))
      .parse(interaction.params);
    for (const [name, value] of Object.entries(params)) {
      if (Array.isArray(value)) {
        for (const item of value) authorizationUrl.searchParams.append(name, item);
      } else {
        authorizationUrl.searchParams.set(name, value);
      }
    }
    return authorizationUrl.toString();
  }

  // The first click ends the session, and without it the provider no longer finds the
  // interaction. The second click of a double click has to get the same address, so only the
  // signed cookie counts here. Nothing that already has an answer starts again this way, and
  // neither does a browser that has signed in since.
  private async switchableInteraction(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<InteractionDetails> {
    try {
      return await this.details(request, response);
    } catch (error: unknown) {
      if (!(error instanceof OAuthInteractionExpiredError)) {
        throw error;
      }
      const context = this.provider.createContext(request, response);
      const id = context.cookies.get(this.provider.cookieName('interaction'), { signed: true });
      const interaction = id === undefined ? undefined : await this.provider.Interaction.find(id);
      if (
        interaction?.session?.uid === undefined ||
        interaction.result !== undefined ||
        (await this.provider.Session.findByUid(interaction.session.uid)) !== undefined ||
        (await this.provider.Session.get(context)).accountId !== undefined
      ) {
        throw error;
      }
      return interaction;
    }
  }

  // An expired interaction surfaces as SessionNotFound (HTTP 400); converting it
  // to the expired state error lets pages render the friendly card instead of a
  // raw JSON envelope.
  private async details(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<InteractionDetails> {
    try {
      return await this.provider.interactionDetails(request, response);
    } catch (error: unknown) {
      throw asInteractionStateError(error);
    }
  }

  public async inspect(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<OAuthInteractionContext> {
    return await this.resolvableContext(await this.details(request, response));
  }

  public async findInteraction(interactionId: string): Promise<OAuthInteractionContext> {
    // Cookie-less lookup for callback paths outside the interaction cookie
    // scope; the caller binds the id through the signed transaction cookie.
    const interaction = await this.provider.Interaction.find(interactionId);
    if (interaction === undefined) {
      throw new OAuthInteractionExpiredError('The OIDC interaction is no longer available');
    }
    return await this.resolvableContext(interaction);
  }

  // Without its application a request can never finish, so no step may go on: a player would
  // join the server and confirm a code for nothing.
  private async resolvableContext(
    interaction: InteractionDetails,
  ): Promise<OAuthInteractionContext> {
    await this.requireRegisteredRedirect(interaction);
    return toInteractionContext(interaction);
  }

  public async persistConsent(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId: string,
  ): Promise<string> {
    const interaction = await this.details(request, response);
    const context = interactionContextSchema.parse({
      clientId: interaction.params['client_id'],
      interactionId: interaction.uid,
      promptName: interaction.prompt.name,
      scope: interaction.params['scope'],
      promptDetails: interaction.prompt.details,
      acrValues: interaction.params['acr_values'],
      ...(interaction.session === undefined
        ? {}
        : { sessionAccountId: interaction.session.accountId }),
      ...(interaction.grantId === undefined ? {} : { grantId: interaction.grantId }),
    });
    if (
      context.interactionId !== expectedInteractionId ||
      context.promptName !== 'consent' ||
      context.sessionAccountId === undefined
    ) {
      throw new OAuthInteractionStateError(
        'The OIDC consent interaction changed before completion',
      );
    }

    await this.requireRegisteredRedirect(interaction);

    const grant =
      context.grantId === undefined
        ? new this.provider.Grant({
            accountId: context.sessionAccountId,
            clientId: context.clientId,
          })
        : await this.provider.Grant.find(context.grantId);
    if (grant === undefined) {
      throw new OAuthInteractionStateError('The OIDC consent grant is no longer available');
    }
    const details = context.promptDetails;
    if (details.missingOIDCScope !== undefined) grant.addOIDCScope(details.missingOIDCScope);
    if (details.missingOIDCClaims !== undefined) grant.addOIDCClaims(details.missingOIDCClaims);
    if (details.missingResourceScopes !== undefined) {
      for (const [resource, scopes] of Object.entries(details.missingResourceScopes)) {
        grant.addResourceScope(resource, scopes);
      }
    }
    try {
      const grantId = await grant.save();
      return await this.provider.interactionResult(
        request,
        response,
        { consent: { grantId } },
        { mergeWithLastSubmission: true },
      );
    } catch (error: unknown) {
      if (context.grantId === undefined) {
        try {
          await grant.destroy();
        } catch (cleanupError: unknown) {
          throw new OAuthInteractionStateError('The OIDC consent grant cleanup failed', {
            cause: new AggregateError([error, cleanupError]),
          });
        }
      }
      throw new OAuthInteractionStateError('The OIDC consent could not be persisted', {
        cause: error,
      });
    }
  }

  // The application can be deleted or blocked, and its redirect URI removed, while the player
  // is still verifying. The provider does not check the URI again when it resumes the request.
  private async requireRegisteredRedirect(interaction: InteractionDetails): Promise<void> {
    const redirectUri = interaction.params['redirect_uri'];
    const clientId = interaction.params['client_id'];
    const client =
      typeof clientId === 'string' ? await this.provider.Client.find(clientId) : undefined;
    if (typeof redirectUri !== 'string' || client?.redirectUriAllowed(redirectUri) !== true) {
      throw new OAuthInteractionExpiredError('The client or its redirect URI no longer resolves');
    }
  }

  public async persistVerifiedResult(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId: string,
    player: AuthenticatedMinecraftPlayer,
    resolvedAt: string,
    method: VerificationMethod,
  ): Promise<string> {
    const interaction = await this.details(request, response);
    const context = interactionContextSchema.parse({
      clientId: interaction.params['client_id'],
      interactionId: interaction.uid,
      promptName: interaction.prompt.name,
      scope: interaction.params['scope'],
      promptDetails: interaction.prompt.details,
      acrValues: interaction.params['acr_values'],
      ...(interaction.session === undefined
        ? {}
        : { sessionAccountId: interaction.session.accountId }),
      ...(interaction.grantId === undefined ? {} : { grantId: interaction.grantId }),
    });
    if (context.interactionId !== expectedInteractionId || context.promptName !== 'login') {
      throw new OAuthInteractionStateError('The OIDC interaction changed before completion');
    }
    const acr = authenticationContextForMethod(method);
    if (!permitsAuthenticationContext(context.acrValues, acr)) {
      throw new OAuthInteractionIdentityError(
        'The completed authentication method does not satisfy the authorization request',
      );
    }

    await this.requireRegisteredRedirect(interaction);
    // The provider checked the hint's signature when the request started, before
    // it knew who would sign in.
    const hintedSubject = subjectOfHint(interaction.params['id_token_hint']);
    if (hintedSubject !== undefined && hintedSubject !== player.uuid) {
      return await this.provider.interactionResult(request, response, {
        error: 'login_required',
        error_description: 'A different player signed in than the application asked for.',
      });
    }

    const grant = new this.provider.Grant({
      accountId: player.uuid,
      clientId: context.clientId,
    });
    grant.addOIDCScope(context.scope);

    try {
      const grantId = await grant.save();
      return await this.provider.interactionResult(
        request,
        response,
        {
          consent: { grantId },
          login: {
            accountId: player.uuid,
            acr,
            amr: [method],
            ts: toEpochSeconds(resolvedAt),
          },
        },
        { mergeWithLastSubmission: false },
      );
    } catch (error: unknown) {
      try {
        await grant.destroy();
      } catch (cleanupError: unknown) {
        throw new OAuthInteractionStateError('The OIDC interaction and grant cleanup both failed', {
          cause: new AggregateError([error, cleanupError]),
        });
      }
      if (await this.accountIsGone(player.uuid)) {
        throw new OAuthInteractionIdentityError('The verified player no longer has an account', {
          cause: error,
        });
      }
      throw new OAuthInteractionStateError('The OIDC interaction could not be persisted', {
        cause: error,
      });
    }
  }

  /** True after an account deletion, also when it happened in another browser. */
  private async accountIsGone(uuid: string): Promise<boolean> {
    try {
      return (await this.accounts.findAccountUser(uuid)) === undefined;
    } catch {
      // The database may answer again later. The caller reports the failure that led here.
      return false;
    }
  }
}

function authenticationContextForMethod(method: VerificationMethod): string {
  switch (method) {
    case 'minecraft_online_mode':
      return MINECRAFT_ONLINE_MODE_ACR;
    case 'minecraft_profile_skin':
      return MINECRAFT_PROFILE_SKIN_ACR;
    case 'microsoft_oauth':
      return MICROSOFT_OAUTH_ACR;
  }
}

const hintClaimsSchema = z.object({ sub: z.string() });

function subjectOfHint(hint: unknown): string | undefined {
  if (typeof hint !== 'string') {
    return undefined;
  }
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(hint.split('.')[1] ?? '', 'base64url').toString('utf8'),
    );
    return hintClaimsSchema.parse(claims).sub;
  } catch (error: unknown) {
    throw new OAuthInteractionStateError('The ID token hint is not readable', { cause: error });
  }
}

function toInteractionContext(interaction: InteractionDetails): OAuthInteractionContext {
  return interactionContextSchema.parse({
    clientId: interaction.params['client_id'],
    interactionId: interaction.uid,
    promptName: interaction.prompt.name,
    scope: interaction.params['scope'],
    promptDetails: interaction.prompt.details,
    acrValues: interaction.params['acr_values'],
    redirectUri: interaction.params['redirect_uri'],
    ...(interaction.result === undefined || interaction.result['error'] === CANCELLED_ERROR
      ? {}
      : { answeredUrl: interaction.returnTo }),
    ...(interaction.session === undefined
      ? {}
      : { sessionAccountId: interaction.session.accountId }),
    ...(interaction.grantId === undefined ? {} : { grantId: interaction.grantId }),
  });
}

export class OAuthInteractionStateError extends Error {
  public override readonly name: string = 'OAuthInteractionStateError';
}

/**
 * The interaction ran out, finished elsewhere, never belonged to this browser, or its
 * application is gone.
 */
export class OAuthInteractionExpiredError extends OAuthInteractionStateError {
  public override readonly name = 'OAuthInteractionExpiredError';
}

/**
 * The verified identity can never be stored for this request, so the player has to verify again
 * instead of trying again.
 */
export class OAuthInteractionIdentityError extends OAuthInteractionStateError {
  public override readonly name = 'OAuthInteractionIdentityError';
}

export function asInteractionStateError(error: unknown): unknown {
  if (error instanceof oidcErrors.SessionNotFound) {
    return new OAuthInteractionExpiredError('The OIDC interaction is no longer available', {
      cause: error,
    });
  }
  return error;
}

type InteractionDetails = Awaited<ReturnType<Provider['interactionDetails']>>;

function toEpochSeconds(timestamp: string): number {
  const milliseconds = Date.parse(timestamp);
  if (!Number.isFinite(milliseconds)) {
    throw new OAuthInteractionStateError('The verification timestamp is invalid');
  }
  return Math.floor(milliseconds / 1_000);
}
