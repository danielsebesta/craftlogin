import { WorkBudget, WorkBudgetExceededError } from '../infrastructure/work-budget.js';
import {
  MicrosoftOAuthUnavailableError,
  type HttpMicrosoftOAuthClient,
  type MicrosoftMinecraftIdentity,
} from './microsoft-oauth-client.js';
import type { InteractionVerifiedIdentity } from './types.js';
import type { VerificationResolution } from './verification-resolver.js';

export interface MicrosoftInteractionResolver {
  resolveInteraction(
    interactionId: string,
    identity: InteractionVerifiedIdentity,
    verifiedAt: Date,
  ): Promise<VerificationResolution>;
}

export class MicrosoftVerificationResolutionError extends Error {
  public override readonly name = 'MicrosoftVerificationResolutionError';
}

export class MicrosoftOAuthVerificationService {
  // One verification makes up to six sequential upstream requests.
  private readonly budget = new WorkBudget(16, 64);

  public constructor(
    private readonly client: Pick<
      HttpMicrosoftOAuthClient,
      'createAuthorizationUrl' | 'verifyAuthorizationCode'
    >,
    private readonly resolver: MicrosoftInteractionResolver,
  ) {}

  public createAuthorizationUrl(state: string, codeChallenge: string): string {
    return this.client.createAuthorizationUrl(state, codeChallenge);
  }

  public async verify(
    interactionId: string,
    authorizationCode: string,
    codeVerifier: string,
  ): Promise<MicrosoftMinecraftIdentity> {
    const identity = await this.budget
      .run(() => this.client.verifyAuthorizationCode(authorizationCode, codeVerifier))
      .catch((error: unknown): never => {
        throw error instanceof WorkBudgetExceededError
          ? new MicrosoftOAuthUnavailableError('Too many Microsoft verifications are running', {
              cause: error,
            })
          : error;
      });
    const result = await this.resolver.resolveInteraction(
      interactionId,
      {
        ...identity.player,
        verifiedVia: 'microsoft-oauth',
      },
      new Date(),
    );
    if (result.status !== 'resolved') {
      throw new MicrosoftVerificationResolutionError(
        'The Microsoft verification interaction is no longer available',
      );
    }
    return identity;
  }
}
