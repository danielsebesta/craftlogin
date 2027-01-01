import type { IncomingMessage, ServerResponse } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

import type {
  RedisVerificationStore,
  VerificationFinalizationClaim,
  VerifiedClaimResult,
} from '../verification/redis-verification-store.js';
import type { AuthenticatedMinecraftPlayer, VerificationStatus } from '../verification/types.js';
import type { SkinVerificationChallenge } from '../verification/redis-skin-verification-store.js';
import type { SkinVerificationLookup } from '../verification/skin-verification-service.js';
import { getErrorKind } from '../logging/error-kind.js';
import { permitsAuthenticationContext } from './authentication-context.js';
import type { OAuthInteractionContext, OAuthInteractionGateway } from './interaction-gateway.js';
import {
  OAuthInteractionIdentityError,
  OAuthInteractionStateError,
} from './interaction-gateway.js';
import {
  MICROSOFT_OAUTH_ACR,
  MINECRAFT_ONLINE_MODE_ACR,
  MINECRAFT_PROFILE_SKIN_ACR,
} from './constants.js';

// Storing one result takes milliseconds, so this is far longer than a healthy finalization.
const FINALIZATION_CHECKS = 20;
const FINALIZATION_CHECK_INTERVAL_MS = 150;

interface VerificationInteractionStore {
  allocate(interactionId: string, clientName?: string): Promise<string>;
  claimVerified(interactionId: string, confirmationCode?: string): Promise<VerifiedClaimResult>;
  completeFinalization(claim: VerificationFinalizationClaim): Promise<boolean>;
  discardFinalization(claim: VerificationFinalizationClaim): Promise<boolean>;
  getStatus(interactionId: string): Promise<VerificationStatus>;
  releaseFinalization(claim: VerificationFinalizationClaim): Promise<boolean>;
  renew(interactionId: string, clientName?: string): Promise<string>;
  reset(interactionId: string): Promise<boolean>;
}

export interface InteractionClientNameLookup {
  findClient(clientId: string): Promise<
    | {
        readonly name: string;
        readonly skinVerificationEnabled?: boolean;
      }
    | undefined
  >;
}

interface SkinInteractionVerification {
  check(interactionId: string): Promise<VerificationStatus>;
  discard(interactionId: string): Promise<void>;
  getChallenge(interactionId: string): Promise<SkinVerificationChallenge | undefined>;
  lookup?(username: string): Promise<SkinVerificationLookup | undefined>;
  start(interactionId: string, username: string): Promise<SkinVerificationChallenge>;
}

export interface SkinInteractionChallenge {
  /** False for a player on a default skin, who has nothing to save before the upload. */
  readonly hasOriginalSkin: boolean;
  readonly model: 'classic' | 'slim';
  readonly username: string;
}

export interface OAuthInteractionLogger {
  error(bindings: { readonly errorKind: string }, message: string): void;
}

export interface PendingOAuthInteraction {
  readonly clientId: string;
  readonly interactionId: string;
  readonly scope: string;
  readonly kind: 'consent' | 'login';
  readonly accountId?: string;
  readonly code?: string;
  /** Where the browser lands after this authorization, shown so a changed target is visible. */
  readonly redirectHost: string;
  readonly skinChallenge?: SkinInteractionChallenge;
  readonly allowsSkinVerification?: boolean;
  readonly allowsOnlineVerification?: boolean;
  readonly allowsMicrosoftVerification?: boolean;
  /** True when the in-game kick delivered a confirmation code the browser must echo back. */
  readonly requiresConfirmCode?: boolean;
  /** Server-side verified identity awaiting the user's explicit confirmation. */
  readonly verifiedPlayer?: AuthenticatedMinecraftPlayer;
}

/** The player finished this step before, so the browser only has to go on. */
export interface AnsweredOAuthInteraction {
  readonly kind: 'answered';
  readonly redirectTo: string;
}

export type OAuthInteractionCompletion =
  | { status: 'complete'; redirectTo: string }
  | { status: 'attempts_exhausted' | 'code_mismatch' | 'expired' | 'pending' };

export interface OAuthInteractionAbortion {
  readonly redirectTo: string;
}

export class OAuthInteractionService {
  public constructor(
    private readonly gateway: OAuthInteractionGateway,
    private readonly verification:
      | Pick<
          RedisVerificationStore,
          | 'allocate'
          | 'claimVerified'
          | 'completeFinalization'
          | 'discardFinalization'
          | 'getStatus'
          | 'releaseFinalization'
          | 'renew'
          | 'reset'
        >
      | VerificationInteractionStore,
    private readonly logger: OAuthInteractionLogger,
    private readonly skinVerification?: SkinInteractionVerification,
    private readonly microsoftVerificationEnabled = false,
    private readonly clientNames?: InteractionClientNameLookup,
  ) {}

  public async start(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<AnsweredOAuthInteraction | PendingOAuthInteraction> {
    const { context: interaction } = await this.requireActiveInteraction(
      request,
      response,
      expectedInteractionId,
    );
    const redirectHost = redirectHostOf(interaction);
    if (interaction.promptName === 'consent') {
      if (interaction.answeredUrl !== undefined) {
        return { kind: 'answered', redirectTo: interaction.answeredUrl };
      }
      if (interaction.sessionAccountId === undefined) {
        throw new OAuthInteractionStateError(
          'The consent interaction has no authenticated account',
        );
      }
      return {
        accountId: interaction.sessionAccountId,
        clientId: interaction.clientId,
        interactionId: interaction.interactionId,
        kind: 'consent',
        redirectHost,
        scope: consentScope(interaction),
      };
    }
    if (interaction.promptName !== 'login') {
      throw new OAuthInteractionStateError('The OIDC interaction prompt is not supported');
    }
    const status = await this.verification.getStatus(interaction.interactionId);
    if (status.status === 'expired' && status.finalized === true) {
      const redirectTo = await this.readAnsweredUrl(request, response, expectedInteractionId);
      if (redirectTo !== undefined) {
        return { kind: 'answered', redirectTo };
      }
    }
    const allowsSkinVerification = await this.allowsSkinVerification(interaction);
    const allowsOnlineVerification = permitsAuthenticationContext(
      interaction.acrValues,
      MINECRAFT_ONLINE_MODE_ACR,
    );
    const allowsMicrosoftVerification =
      this.microsoftVerificationEnabled &&
      permitsAuthenticationContext(interaction.acrValues, MICROSOFT_OAUTH_ACR);
    if (!allowsSkinVerification && !allowsOnlineVerification && !allowsMicrosoftVerification) {
      throw new OAuthInteractionStateError(
        'The authorization request permits no available authentication method',
      );
    }
    // A resolved verification waits for an explicit confirm/not-you decision
    // instead of completing automatically.
    if (status.status === 'verified') {
      return {
        clientId: interaction.clientId,
        interactionId: interaction.interactionId,
        kind: 'login',
        redirectHost,
        scope: interaction.scope,
        verifiedPlayer: status.player,
        ...(status.requiresConfirmCode === true ? { requiresConfirmCode: true } : {}),
      };
    }
    // 'processing' reports pending without a code; allocating here would collide
    // with the in-flight claim, so the join address stays unset for that window.
    const code =
      status.status === 'pending' && status.code === null
        ? undefined
        : await this.allocateVerification(interaction);
    const skinChallenge = await this.readSkinChallenge(interaction.interactionId);
    return {
      clientId: interaction.clientId,
      ...(allowsOnlineVerification && code !== undefined ? { code } : {}),
      interactionId: interaction.interactionId,
      kind: 'login',
      redirectHost,
      scope: interaction.scope,
      ...(skinChallenge === undefined ? {} : { skinChallenge }),
      allowsSkinVerification,
      allowsOnlineVerification,
      ...(this.microsoftVerificationEnabled ? { allowsMicrosoftVerification } : {}),
    };
  }

  public async prepareMicrosoft(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<{ readonly interactionId: string }> {
    const { context: interaction } = await this.requireLoginInteraction(
      request,
      response,
      expectedInteractionId,
    );
    if (
      !this.microsoftVerificationEnabled ||
      !permitsAuthenticationContext(interaction.acrValues, MICROSOFT_OAUTH_ACR)
    ) {
      throw new OAuthInteractionStateError(
        'The authorization request does not permit Microsoft OAuth verification',
      );
    }
    await this.allocateVerification(interaction);
    return { interactionId: interaction.interactionId };
  }

  public async prepareMicrosoftCallback(
    interactionId: string,
  ): Promise<{ readonly interactionId: string }> {
    // The callback path sits outside the interaction cookie scope, so resolve
    // by the id bound in the signed transaction cookie; the atomic claim still
    // gives exactly one winner.
    const interaction = await this.gateway.findInteraction(interactionId);
    if (interaction.interactionId !== interactionId || interaction.promptName !== 'login') {
      throw new OAuthInteractionStateError('Verification requires a login interaction');
    }
    if (
      !this.microsoftVerificationEnabled ||
      !permitsAuthenticationContext(interaction.acrValues, MICROSOFT_OAUTH_ACR)
    ) {
      throw new OAuthInteractionStateError(
        'The authorization request does not permit Microsoft OAuth verification',
      );
    }
    await this.allocateVerification(interaction);
    return { interactionId: interaction.interactionId };
  }

  public async startSkin(
    request: IncomingMessage,
    response: ServerResponse,
    username: string,
    expectedInteractionId?: string,
  ): Promise<SkinInteractionChallenge> {
    const { context: interaction } = await this.requireLoginInteraction(
      request,
      response,
      expectedInteractionId,
    );
    if (this.skinVerification === undefined) {
      throw new OAuthInteractionStateError('Skin verification is not available');
    }
    if (!(await this.allowsSkinVerification(interaction))) {
      throw new OAuthInteractionStateError(
        'The authorization request requires a different authentication method',
      );
    }
    await this.allocateVerification(interaction);
    const challenge = await this.skinVerification.start(interaction.interactionId, username);
    // The code on the page may be almost used up. The marker can only resolve a pending
    // record, so that record has to last long enough to change a skin.
    await this.verification.renew(
      interaction.interactionId,
      await this.resolveClientName(interaction.clientId),
    );
    return toSkinInteractionChallenge(challenge);
  }

  public async lookupSkin(
    request: IncomingMessage,
    response: ServerResponse,
    username: string,
    expectedInteractionId?: string,
  ): Promise<SkinVerificationLookup | undefined> {
    const { context: interaction } = await this.requireLoginInteraction(
      request,
      response,
      expectedInteractionId,
    );
    if (
      this.skinVerification?.lookup === undefined ||
      !(await this.allowsSkinVerification(interaction))
    ) {
      throw new OAuthInteractionStateError('Skin verification is not available');
    }
    return await this.skinVerification.lookup(username);
  }

  public async getSkinChallenge(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<SkinVerificationChallenge | undefined> {
    const { context: interaction } = await this.requireLoginInteraction(
      request,
      response,
      expectedInteractionId,
    );
    return await this.skinVerification?.getChallenge(interaction.interactionId);
  }

  /**
   * Drops the challenge so another username can be entered. The verification record is left
   * alone, so an identity that already resolved can only be rejected through `resetVerification`.
   */
  public async discardSkin(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<void> {
    const { context: interaction } = await this.requireLoginInteraction(
      request,
      response,
      expectedInteractionId,
    );
    await this.skinVerification?.discard(interaction.interactionId);
  }

  public async checkSkin(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<VerificationStatus> {
    const { context: interaction } = await this.requireLoginInteraction(
      request,
      response,
      expectedInteractionId,
    );
    if (this.skinVerification === undefined) {
      throw new OAuthInteractionStateError('Skin verification is not available');
    }
    // The client may have withdrawn its opt-in after the challenge started.
    if (!(await this.allowsSkinVerification(interaction))) {
      throw new OAuthInteractionStateError('Skin verification is not available');
    }
    return await this.skinVerification.check(interaction.interactionId);
  }

  public async abort(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<OAuthInteractionAbortion> {
    const { context: interaction } = await this.requireActiveInteraction(
      request,
      response,
      expectedInteractionId,
    );
    if (interaction.promptName === 'login') {
      // Nothing may continue with an identity after the player cancelled.
      await this.verification.reset(interaction.interactionId);
    }
    const redirectTo = await this.gateway.abort(request, response);
    return { redirectTo };
  }

  public async switchAccount(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<OAuthInteractionAbortion> {
    if (this.gateway.switchAccount === undefined) {
      throw new OAuthInteractionStateError('The account switch is not supported');
    }
    // The gateway checks the interaction itself, because a second click finds no session.
    return {
      redirectTo: await this.gateway.switchAccount(request, response, expectedInteractionId),
    };
  }

  // Rejecting the verified identity discards the resolved record and
  // re-allocates a fresh code so every method becomes selectable again.
  public async resetVerification(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<void> {
    const { context: interaction } = await this.requireLoginInteraction(
      request,
      response,
      expectedInteractionId,
    );
    // Drop any pending skin challenge first so it cannot re-resolve the fresh
    // record or block a different account's challenge.
    await this.skinVerification?.discard(interaction.interactionId);
    if (await this.verification.reset(interaction.interactionId)) {
      await this.allocateVerification(interaction);
    }
  }

  public async status(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<VerificationStatus> {
    const { context: interaction } = await this.requireActiveInteraction(
      request,
      response,
      expectedInteractionId,
    );
    if (interaction.promptName !== 'login') {
      throw new OAuthInteractionStateError(
        'The consent interaction has no Minecraft verification status',
      );
    }
    return await this.verification.getStatus(interaction.interactionId);
  }

  public async complete(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
    confirmationCode?: string,
  ): Promise<OAuthInteractionCompletion> {
    const { context: interaction } = await this.requireActiveInteraction(
      request,
      response,
      expectedInteractionId,
    );
    if (interaction.promptName === 'consent') {
      if (this.gateway.persistConsent === undefined) {
        throw new OAuthInteractionStateError('The OIDC consent interaction is not supported');
      }
      if (interaction.answeredUrl !== undefined) {
        return { status: 'complete', redirectTo: interaction.answeredUrl };
      }
      return {
        status: 'complete',
        redirectTo: await this.gateway.persistConsent(request, response, interaction.interactionId),
      };
    }
    if (interaction.promptName !== 'login') {
      throw new OAuthInteractionStateError('The OIDC interaction prompt is not supported');
    }
    const outcome = await this.claimVerified(interaction.interactionId, confirmationCode);
    switch (outcome.status) {
      case 'claimed':
        break;
      case 'finalized': {
        // The same page was submitted twice. The first submit stored the result, and this
        // browser may never have seen its answer.
        const redirectTo = await this.readAnsweredUrl(request, response, expectedInteractionId);
        return redirectTo === undefined
          ? { status: 'expired' }
          : { status: 'complete', redirectTo };
      }
      case 'finalizing':
        return { status: 'pending' };
      case 'unavailable': {
        const status = await this.verification.getStatus(interaction.interactionId);
        // Only the page of a verified player can be submitted, so an unused code means that the
        // identity on that page was dropped and the sign-in started over.
        const startedOver = status.status === 'pending' && status.code !== null;
        return { status: status.status === 'expired' || startedOver ? 'expired' : 'pending' };
      }
      case 'attempts_exhausted':
      case 'code_mismatch':
        // Exhausted guesses deleted the record, so the player has to verify again.
        return { status: outcome.status };
    }
    const claim = outcome.claim;

    let redirectTo: string;
    try {
      if (claim.method === 'minecraft_profile_skin') {
        await this.requireSkinAccepted(interaction.clientId);
      }
      redirectTo = await this.gateway.persistVerifiedResult(
        request,
        response,
        interaction.interactionId,
        claim.player,
        claim.resolvedAt,
        claim.method,
      );
    } catch (error: unknown) {
      const outdated = error instanceof OAuthInteractionIdentityError;
      await this.endFailedFinalization(claim, outdated);
      if (outdated) {
        return { status: 'expired' };
      }
      throw error;
    }

    try {
      if (!(await this.verification.completeFinalization(claim))) {
        this.logger.error(
          { errorKind: 'VerificationFinalizationClaimLost' },
          'Verified OIDC interaction cleanup was not applied',
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        { errorKind: getErrorKind(error) },
        'Verified OIDC interaction cleanup failed',
      );
    }

    return { status: 'complete', redirectTo };
  }

  // One request owns the claim. A second submit that arrives meanwhile waits for its outcome:
  // either the stored result, or the released claim when storing it failed.
  private async claimVerified(
    interactionId: string,
    confirmationCode: string | undefined,
  ): Promise<VerifiedClaimResult> {
    let outcome = await this.verification.claimVerified(interactionId, confirmationCode);
    for (
      let checks = 0;
      outcome.status === 'finalizing' && checks < FINALIZATION_CHECKS;
      checks += 1
    ) {
      await delay(FINALIZATION_CHECK_INTERVAL_MS);
      outcome = await this.verification.claimVerified(interactionId, confirmationCode);
    }
    return outcome;
  }

  // Read again on purpose: the result was stored before the record said so, but maybe after
  // this request first looked at the interaction.
  private async readAnsweredUrl(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId: string | undefined,
  ): Promise<string | undefined> {
    const { context: interaction } = await this.requireActiveInteraction(
      request,
      response,
      expectedInteractionId,
    );
    return interaction.answeredUrl;
  }

  private async requireActiveInteraction(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<{ readonly context: OAuthInteractionContext }> {
    const interaction = await this.gateway.inspect(request, response);
    if (interaction.promptName !== 'login' && interaction.promptName !== 'consent') {
      throw new OAuthInteractionStateError('The OIDC interaction prompt is not supported');
    }
    if (
      expectedInteractionId !== undefined &&
      interaction.interactionId !== expectedInteractionId
    ) {
      throw new OAuthInteractionStateError('The interaction URL does not match the active session');
    }
    return { context: interaction };
  }

  private async requireLoginInteraction(
    request: IncomingMessage,
    response: ServerResponse,
    expectedInteractionId?: string,
  ): Promise<{ readonly context: OAuthInteractionContext }> {
    const resolved = await this.requireActiveInteraction(request, response, expectedInteractionId);
    if (resolved.context.promptName !== 'login') {
      throw new OAuthInteractionStateError('Verification requires a login interaction');
    }
    return resolved;
  }

  private async readSkinChallenge(
    interactionId: string,
  ): Promise<SkinInteractionChallenge | undefined> {
    const challenge = await this.skinVerification?.getChallenge(interactionId);
    return challenge === undefined ? undefined : toSkinInteractionChallenge(challenge);
  }

  // The client display name is stored on the pending record so the in-game
  // disconnect can name the application being signed into; a lookup failure
  // degrades to a generic message instead of failing verification.
  private async allocateVerification(interaction: OAuthInteractionContext): Promise<string> {
    return await this.verification.allocate(
      interaction.interactionId,
      await this.resolveClientName(interaction.clientId),
    );
  }

  private async resolveClientName(clientId: string): Promise<string | undefined> {
    return (await this.findClient(clientId))?.name;
  }

  private async findClient(
    clientId: string,
  ): ReturnType<InteractionClientNameLookup['findClient']> {
    if (this.clientNames === undefined) {
      return undefined;
    }
    try {
      return await this.clientNames.findClient(clientId);
    } catch (error: unknown) {
      this.logger.error(
        { errorKind: getErrorKind(error) },
        'Interaction client name lookup failed',
      );
      return undefined;
    }
  }

  // The marker reaches the victim's profile with no CraftLogin page or code in
  // between, so persuading a player to upload it signs the sender in as them.
  // Only a server-side client setting can opt in: acr_values travels through the
  // browser of whoever is signing in, so it never widens what is allowed. An
  // unavailable client record fails closed.
  private async allowsSkinVerification(interaction: OAuthInteractionContext): Promise<boolean> {
    if (
      this.skinVerification === undefined ||
      !permitsAuthenticationContext(interaction.acrValues, MINECRAFT_PROFILE_SKIN_ACR)
    ) {
      return false;
    }
    return await this.clientAcceptsSkin(interaction.clientId);
  }

  private async clientAcceptsSkin(clientId: string): Promise<boolean> {
    return (await this.findClient(clientId))?.skinVerificationEnabled === true;
  }

  // An unknown client is no withdrawn opt-in: its lookup may have failed and work the next time.
  private async requireSkinAccepted(clientId: string): Promise<void> {
    const client = await this.findClient(clientId);
    if (client === undefined) {
      throw new OAuthInteractionStateError('The client behind a skin verification is unknown');
    }
    if (client.skinVerificationEnabled !== true) {
      throw new OAuthInteractionIdentityError('The client no longer accepts skin verification');
    }
  }

  /** Gives the identity back for another try, or drops it when no try can work. */
  private async endFailedFinalization(
    claim: VerificationFinalizationClaim,
    outdated: boolean,
  ): Promise<void> {
    try {
      const ended = outdated
        ? await this.verification.discardFinalization(claim)
        : await this.verification.releaseFinalization(claim);
      if (!ended) {
        this.logger.error(
          { errorKind: 'VerificationFinalizationClaimLost' },
          'Failed OIDC interaction claim could not be released',
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        { errorKind: getErrorKind(error) },
        'Failed OIDC interaction claim release failed',
      );
    }
  }
}

// Every sign-in page names the destination, so a request without one is refused instead of
// shown without that line. Native clients redirect to a custom scheme with no host, so the
// scheme identifies them.
function redirectHostOf(interaction: OAuthInteractionContext): string {
  const target = interaction.redirectUri === undefined ? null : URL.parse(interaction.redirectUri);
  if (target === null) {
    throw new OAuthInteractionStateError('The OIDC interaction has no readable redirect URI');
  }
  return target.host.length > 0 ? target.host : target.protocol.replace(/:$/u, '');
}

function toSkinInteractionChallenge(
  challenge: SkinVerificationChallenge,
): SkinInteractionChallenge {
  return {
    hasOriginalSkin: challenge.originalBody !== undefined,
    model: challenge.model,
    username: challenge.username,
  };
}

function consentScope(interaction: OAuthInteractionContext): string {
  const scope = interaction.promptDetails.missingOIDCScope;
  return scope === undefined || scope.length === 0 ? interaction.scope : scope.join(' ');
}
