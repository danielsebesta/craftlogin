import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';

import { describe, expect, it } from 'vitest';

import {
  OAuthInteractionIdentityError,
  OAuthInteractionStateError,
  type OAuthInteractionContext,
  type OAuthInteractionGateway,
} from '../../src/oauth/interaction-gateway.js';
import { OAuthInteractionService } from '../../src/oauth/interaction-service.js';
import type {
  InteractionClientNameLookup,
  OAuthInteractionCompletion,
  OAuthInteractionLogger,
} from '../../src/oauth/interaction-service.js';
import type { VerifiedClaimResult } from '../../src/verification/redis-verification-store.js';
import type {
  AuthenticatedMinecraftPlayer,
  VerificationMethod,
} from '../../src/verification/types.js';

const player: AuthenticatedMinecraftPlayer = {
  uuid: '123e4567-e89b-42d3-a456-426614174000',
  username: 'VerifiedPlayer',
};
const resolvedAt = '2026-09-06T12:00:00.000Z';

class RecordingGateway implements OAuthInteractionGateway {
  public fail = false;
  public failure = new Error('OIDC persistence failed');
  public persisted = 0;
  public context: OAuthInteractionContext = {
    clientId: 'test-client',
    interactionId: 'interaction-id',
    promptName: 'login',
    promptDetails: {},
    redirectUri: 'https://client.example/callback',
    scope: 'openid profile',
  };

  public inspect(): Promise<OAuthInteractionContext> {
    return Promise.resolve(this.context);
  }

  public findInteraction(interactionId: string): Promise<OAuthInteractionContext> {
    if (interactionId !== this.context.interactionId) {
      return Promise.reject(
        new OAuthInteractionStateError('The OIDC interaction is no longer available'),
      );
    }
    return Promise.resolve(this.context);
  }

  public abort(): Promise<string> {
    // The denial replaces a stored answer, as in oidc-provider.
    this.context = { ...this.context, answeredUrl: undefined };
    return Promise.resolve('/oauth2/authorize?error=access_denied');
  }

  public persistConsent(): Promise<string> {
    this.persisted += 1;
    this.context = { ...this.context, answeredUrl: '/oauth2/resume' };
    return Promise.resolve('/oauth2/resume');
  }

  public persistVerifiedResult(
    _request: IncomingMessage,
    _response: ServerResponse,
    expectedInteractionId: string,
    authenticatedPlayer: AuthenticatedMinecraftPlayer,
    verificationTime: string,
    method: VerificationMethod,
  ): Promise<string> {
    expect(expectedInteractionId).toBe(this.context.interactionId);
    expect(authenticatedPlayer).toEqual(player);
    expect(verificationTime).toBe(resolvedAt);
    expect(method).toBe('minecraft_online_mode');
    this.persisted += 1;
    if (this.fail) {
      return Promise.reject(this.failure);
    }
    this.context = { ...this.context, answeredUrl: '/oauth2/resume' };
    return Promise.resolve('/oauth2/resume');
  }
}

class SkinVerificationStub {
  public starts: { interactionId: string; username: string }[] = [];

  public check(): Promise<{ status: 'pending'; code: string }> {
    return Promise.resolve({ code: 'ABCDEFGH', status: 'pending' });
  }

  public getChallenge(): Promise<{
    body: Buffer;
    height: 64;
    markerHash: string;
    model: 'slim';
    status: 'pending';
    username: string;
    userUuid: string;
  }> {
    return Promise.resolve({
      body: Buffer.from('skin'),
      height: 64,
      markerHash: 'a'.repeat(64),
      model: 'slim',
      status: 'pending',
      username: 'VerifiedPlayer',
      userUuid: player.uuid,
    });
  }

  public discards: string[] = [];

  public async start(
    interactionId: string,
    username: string,
  ): ReturnType<SkinVerificationStub['getChallenge']> {
    this.starts.push({ interactionId, username });
    return await this.getChallenge();
  }

  public discard(interactionId: string): Promise<void> {
    this.discards.push(interactionId);
    return Promise.resolve();
  }
}

class FinalizationStore {
  public allocations: string[] = [];
  public allocatedClientNames: (string | undefined)[] = [];
  public completed = 0;
  public discarded = 0;
  public method: VerificationMethod = 'minecraft_online_mode';
  public released = 0;
  public renewals: string[] = [];
  public resets: string[] = [];
  public resetResult = true;
  public processing = false;
  public verified = false;
  public confirmCode: string | undefined;
  public confirmAttempts = 0;
  public completeError: Error | undefined;
  public completeResult = true;
  private claimed = false;
  private ended = false;
  private finalized = false;

  public allocate(interactionId: string, clientName?: string): Promise<string> {
    this.ended = false;
    this.allocations.push(interactionId);
    this.allocatedClientNames.push(clientName);
    return Promise.resolve('ABCDEFGH');
  }

  public renew(interactionId: string): Promise<string> {
    this.renewals.push(interactionId);
    return Promise.resolve('HGFEDCBA');
  }

  public claimVerified(
    _interactionId: string,
    confirmationCode?: string,
  ): Promise<VerifiedClaimResult> {
    if (this.finalized || this.claimed) {
      return Promise.resolve({ status: this.finalized ? 'finalized' : 'finalizing' });
    }
    if (!this.verified) {
      return Promise.resolve({ status: 'unavailable' });
    }
    if (this.confirmCode !== undefined && this.confirmCode !== confirmationCode) {
      this.confirmAttempts += 1;
      if (this.confirmAttempts >= 10) {
        this.verified = false;
        return Promise.resolve({ status: 'attempts_exhausted' });
      }
      return Promise.resolve({ status: 'code_mismatch' });
    }
    this.claimed = true;
    return Promise.resolve({
      status: 'claimed',
      claim: {
        claimId: 'claim-id',
        interactionKey: 'interaction-key',
        method: this.method,
        player,
        resolvedAt,
      },
    });
  }

  public completeFinalization(): Promise<boolean> {
    this.completed += 1;
    if (this.completeError === undefined && this.completeResult) {
      this.claimed = false;
      this.finalized = true;
      this.verified = false;
    }
    return this.completeError === undefined
      ? Promise.resolve(this.completeResult)
      : Promise.reject(this.completeError);
  }

  public getStatus(): Promise<
    | { status: 'expired'; finalized?: true }
    | { status: 'pending'; code: string | null }
    | {
        status: 'verified';
        player: AuthenticatedMinecraftPlayer;
        resolvedAt: string;
        requiresConfirmCode?: boolean;
      }
  > {
    if (this.finalized) {
      return Promise.resolve({ status: 'expired', finalized: true });
    }
    if (this.verified) {
      return Promise.resolve({
        status: 'verified',
        player,
        resolvedAt,
        ...(this.confirmCode === undefined ? {} : { requiresConfirmCode: true }),
      });
    }
    if (this.processing) {
      return Promise.resolve({ status: 'pending', code: null });
    }
    if (this.ended) {
      return Promise.resolve({ status: 'expired' });
    }
    return Promise.resolve({ status: 'pending', code: 'ABCDEFGH' });
  }

  public discardFinalization(): Promise<boolean> {
    this.discarded += 1;
    this.claimed = false;
    this.verified = false;
    this.ended = true;
    return Promise.resolve(true);
  }

  public releaseFinalization(): Promise<boolean> {
    this.released += 1;
    this.claimed = false;
    return Promise.resolve(true);
  }

  public reset(interactionId: string): Promise<boolean> {
    this.resets.push(interactionId);
    if (this.resetResult) {
      this.finalized = false;
      this.verified = false;
      this.processing = false;
    }
    return Promise.resolve(this.resetResult);
  }
}

class RecordingLogger implements OAuthInteractionLogger {
  public readonly errorKinds: string[] = [];

  public error(bindings: { readonly errorKind: string }): void {
    this.errorKinds.push(bindings.errorKind);
  }
}

describe('OAuthInteractionService', (): void => {
  it('uses the exact oidc-provider interaction id for verification allocation', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    await expect(service.start(request, response)).resolves.toEqual({
      allowsOnlineVerification: true,
      allowsSkinVerification: false,
      clientId: 'test-client',
      code: 'ABCDEFGH',
      interactionId: 'interaction-id',
      kind: 'login',
      redirectHost: 'client.example',
      scope: 'openid profile',
    });
    expect(store.allocations).toEqual(['interaction-id']);
  });

  it('shows the verified identity for confirmation instead of allocating a code', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.verified = true;
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    await expect(service.start(request, response)).resolves.toEqual({
      clientId: 'test-client',
      interactionId: 'interaction-id',
      kind: 'login',
      redirectHost: 'client.example',
      scope: 'openid profile',
      verifiedPlayer: player,
    });
    expect(store.allocations).toEqual([]);
  });

  it('does not allocate a code while a verification claim is in flight', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.processing = true;
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    const interaction = await service.start(request, response);
    expect(interaction.kind).toBe('login');
    expect(interaction).not.toHaveProperty('code');
    expect(store.allocations).toEqual([]);
  });

  it('rejects an interaction URL that is not bound to the active signed session', async (): Promise<void> => {
    const service = new OAuthInteractionService(
      new RecordingGateway(),
      new FinalizationStore(),
      new RecordingLogger(),
    );
    const { request, response } = createTransport();

    await expect(service.start(request, response, 'different-interaction')).rejects.toThrow(
      'does not match the active session',
    );
  });

  it('discards the verified identity and re-allocates on explicit rejection', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.verified = true;
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    await expect(service.resetVerification(request, response)).resolves.toBeUndefined();
    expect(store.resets).toEqual(['interaction-id']);
    expect(store.allocations).toEqual(['interaction-id']);
  });

  it('keeps the current state when the rejection races a completed finalization', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.resetResult = false;
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    await expect(service.resetVerification(request, response)).resolves.toBeUndefined();
    expect(store.resets).toEqual(['interaction-id']);
    expect(store.allocations).toEqual([]);
  });

  it('rejects a not-you URL that is not bound to the active signed session', async (): Promise<void> => {
    const service = new OAuthInteractionService(
      new RecordingGateway(),
      new FinalizationStore(),
      new RecordingLogger(),
    );
    const { request, response } = createTransport();

    await expect(
      service.resetVerification(request, response, 'different-interaction'),
    ).rejects.toThrow('does not match the active session');
  });

  it('offers skin verification only to opted-in clients', async (): Promise<void> => {
    const clients = [
      ['has not opted in', { name: 'Example App' }],
      ['opted out', { name: 'Example App', skinVerificationEnabled: false }],
      ['is unknown', undefined],
    ] as const;
    for (const [description, client] of clients) {
      const service = new OAuthInteractionService(
        new RecordingGateway(),
        new FinalizationStore(),
        new RecordingLogger(),
        new SkinVerificationStub(),
        false,
        { findClient: (): Promise<typeof client> => Promise.resolve(client) },
      );
      const page = createTransport();
      await expect(service.start(page.request, page.response), description).resolves.toMatchObject({
        allowsSkinVerification: false,
      });
      const denied = createTransport();
      await expect(
        service.startSkin(denied.request, denied.response, 'VerifiedPlayer'),
        description,
      ).rejects.toThrow('requires a different authentication method');
    }
  });

  it('never lets the browser opt a client in through acr_values', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    gateway.context = { ...gateway.context, acrValues: 'urn:craftlogin:minecraft-profile-skin' };
    const service = new OAuthInteractionService(
      gateway,
      new FinalizationStore(),
      new RecordingLogger(),
      new SkinVerificationStub(),
      false,
      { findClient: (): Promise<{ name: string }> => Promise.resolve({ name: 'Example App' }) },
    );
    const { request, response } = createTransport();

    // Skin is all the request permits and the client never accepted it, so nothing is offered.
    await expect(service.start(request, response)).rejects.toThrow(
      'permits no available authentication method',
    );
  });

  it('ends a request that permits no available method instead of showing an empty choice', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const client = { name: 'Example App', skinVerificationEnabled: true };
    const service = new OAuthInteractionService(
      gateway,
      store,
      new RecordingLogger(),
      new SkinVerificationStub(),
      false,
      { findClient: (): Promise<typeof client> => Promise.resolve(client) },
    );
    const { request, response } = createTransport();
    gateway.context = { ...gateway.context, acrValues: 'urn:craftlogin:minecraft-profile-skin' };
    await expect(service.start(request, response)).resolves.toMatchObject({
      allowsOnlineVerification: false,
      allowsSkinVerification: true,
    });

    // The developer switches the only method off while a player is signing in.
    client.skinVerificationEnabled = false;
    store.allocations = [];
    for (const verified of [false, true]) {
      store.verified = verified;
      await expect(service.start(request, response)).rejects.toBeInstanceOf(
        OAuthInteractionStateError,
      );
    }
    expect(store.allocations).toEqual([]);
  });

  it('fails closed when the client lookup behind skin verification fails', async (): Promise<void> => {
    const service = new OAuthInteractionService(
      new RecordingGateway(),
      new FinalizationStore(),
      new RecordingLogger(),
      new SkinVerificationStub(),
      false,
      { findClient: (): Promise<undefined> => Promise.reject(new Error('directory down')) },
    );
    const { request, response } = createTransport();

    await expect(service.start(request, response)).resolves.toMatchObject({
      allowsSkinVerification: false,
    });
  });

  it('reports where the browser will land, including for native clients', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const service = new OAuthInteractionService(
      gateway,
      new FinalizationStore(),
      new RecordingLogger(),
    );
    for (const [redirectUri, redirectHost] of [
      ['https://client.example:8443/callback', 'client.example:8443'],
      ['com.example.app:/callback', 'com.example.app'],
    ] as const) {
      gateway.context = { ...gateway.context, redirectUri };
      const { request, response } = createTransport();
      await expect(service.start(request, response)).resolves.toMatchObject({ redirectHost });
    }
  });

  it('offers skin verification to an opted-in client unless acr_values requires online mode only', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const skin = new SkinVerificationStub();
    const store = new FinalizationStore();
    const service = new OAuthInteractionService(
      gateway,
      store,
      new RecordingLogger(),
      skin,
      false,
      {
        findClient: (): Promise<{ name: string; skinVerificationEnabled: boolean }> =>
          Promise.resolve({ name: 'Example App', skinVerificationEnabled: true }),
      },
    );
    const first = createTransport();

    await expect(service.start(first.request, first.response)).resolves.toMatchObject({
      allowsOnlineVerification: true,
      allowsSkinVerification: true,
      skinChallenge: { hasOriginalSkin: false, model: 'slim', username: 'VerifiedPlayer' },
    });
    const second = createTransport();
    await expect(
      service.startSkin(second.request, second.response, 'VerifiedPlayer'),
    ).resolves.toMatchObject({ username: 'VerifiedPlayer' });
    expect(skin.starts).toEqual([{ interactionId: 'interaction-id', username: 'VerifiedPlayer' }]);

    gateway.context = {
      ...gateway.context,
      acrValues: 'urn:craftlogin:minecraft-online-mode',
    };
    const restricted = createTransport();
    await expect(service.start(restricted.request, restricted.response)).resolves.toMatchObject({
      allowsOnlineVerification: true,
      allowsSkinVerification: false,
    });
    const denied = createTransport();
    await expect(
      service.startSkin(denied.request, denied.response, 'VerifiedPlayer'),
    ).rejects.toThrow('requires a different authentication method');
  });

  it('offers Microsoft verification only when enabled and permitted by acr_values', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const service = new OAuthInteractionService(
      gateway,
      store,
      new RecordingLogger(),
      undefined,
      true,
    );
    const offered = createTransport();

    await expect(service.start(offered.request, offered.response)).resolves.toMatchObject({
      allowsMicrosoftVerification: true,
    });
    const prepared = createTransport();
    await expect(
      service.prepareMicrosoft(prepared.request, prepared.response, 'interaction-id'),
    ).resolves.toEqual({ interactionId: 'interaction-id' });

    gateway.context = {
      ...gateway.context,
      acrValues: 'urn:craftlogin:minecraft-online-mode',
    };
    const restricted = createTransport();
    await expect(service.start(restricted.request, restricted.response)).resolves.toMatchObject({
      allowsMicrosoftVerification: false,
    });
    const denied = createTransport();
    await expect(service.prepareMicrosoft(denied.request, denied.response)).rejects.toThrow(
      'does not permit Microsoft OAuth verification',
    );
  });

  it('prepares the Microsoft callback without request cookies', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const service = new OAuthInteractionService(
      gateway,
      store,
      new RecordingLogger(),
      undefined,
      true,
    );

    await expect(service.prepareMicrosoftCallback('interaction-id')).resolves.toEqual({
      interactionId: 'interaction-id',
    });
    expect(store.allocations).toEqual(['interaction-id']);

    await expect(service.prepareMicrosoftCallback('unknown-id')).rejects.toThrow(
      'The OIDC interaction is no longer available',
    );

    gateway.context = { ...gateway.context, promptName: 'consent' };
    await expect(service.prepareMicrosoftCallback('interaction-id')).rejects.toThrow(
      'Verification requires a login interaction',
    );

    gateway.context = {
      clientId: 'test-client',
      interactionId: 'interaction-id',
      promptName: 'login',
      promptDetails: {},
      scope: 'openid profile',
      acrValues: 'urn:craftlogin:minecraft-profile-skin',
    };
    await expect(service.prepareMicrosoftCallback('interaction-id')).rejects.toThrow(
      'does not permit Microsoft OAuth verification',
    );
  });

  it('denies the pending request without persisting an OIDC login', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const service = new OAuthInteractionService(
      gateway,
      new FinalizationStore(),
      new RecordingLogger(),
    );
    const { request, response } = createTransport();

    await expect(service.abort(request, response)).resolves.toEqual({
      redirectTo: '/oauth2/authorize?error=access_denied',
    });
    expect(gateway.persisted).toBe(0);
  });

  it('rejects an abort URL that is not bound to the active signed session', async (): Promise<void> => {
    const service = new OAuthInteractionService(
      new RecordingGateway(),
      new FinalizationStore(),
      new RecordingLogger(),
    );
    const { request, response } = createTransport();

    await expect(service.abort(request, response, 'different-interaction')).rejects.toThrow(
      'does not match the active session',
    );
  });

  it('does not persist an OIDC login before Minecraft verification', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const service = new OAuthInteractionService(
      gateway,
      new FinalizationStore(),
      new RecordingLogger(),
    );
    const { request, response } = createTransport();

    await expect(service.complete(request, response)).resolves.toEqual({ status: 'expired' });
    expect(gateway.persisted).toBe(0);
  });

  it('allows one concurrent completion for a verified interaction', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.verified = true;
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const first = createTransport();
    const second = createTransport();

    const results = await Promise.all([
      service.complete(first.request, first.response),
      service.complete(second.request, second.response),
    ]);

    // One of them owns the claim. The other waits for it and continues to the same result.
    expect(results).toEqual([
      { status: 'complete', redirectTo: '/oauth2/resume' },
      { status: 'complete', redirectTo: '/oauth2/resume' },
    ]);
    expect(gateway.persisted).toBe(1);
    expect(store.completed).toBe(1);
    expect(store.released).toBe(0);
  });

  it('continues a repeated submit to the stored result without storing another one', async (): Promise<void> => {
    const { complete, gateway, service, store } = verifiedService();
    await complete();

    await expect(complete()).resolves.toEqual({
      status: 'complete',
      redirectTo: '/oauth2/resume',
    });
    const { request, response } = createTransport();
    await expect(service.start(request, response)).resolves.toEqual({
      kind: 'answered',
      redirectTo: '/oauth2/resume',
    });
    await expect(
      service.complete(request, response, 'someone-elses-interaction'),
    ).rejects.toBeInstanceOf(OAuthInteractionStateError);
    expect(gateway.persisted).toBe(1);
    expect(store.allocations).toEqual([]);
  });

  it('lets a waiting submit finish when the first one could not store its result', async (): Promise<void> => {
    const { complete, gateway, store } = verifiedService();
    gateway.fail = true;
    const first = complete().catch((error: unknown): unknown => {
      gateway.fail = false;
      return error;
    });

    await expect(complete()).resolves.toEqual({
      status: 'complete',
      redirectTo: '/oauth2/resume',
    });
    await expect(first).resolves.toBeInstanceOf(Error);
    expect(store.released).toBe(1);
    expect(store.completed).toBe(1);
  });

  it.each(['resetVerification', 'abort'] as const)(
    'never repeats a confirmed sign-in after %s',
    async (decision): Promise<void> => {
      const { complete, gateway, service, store } = verifiedService();
      await complete();
      const { request, response } = createTransport();

      await service[decision](request, response);

      expect(store.resets).toEqual(['interaction-id']);
      await expect(complete()).resolves.toEqual({ status: 'expired' });
      await expect(service.start(request, response)).resolves.toMatchObject({ kind: 'login' });
      expect(gateway.persisted).toBe(1);
    },
  );

  it('does not trust the marker of a finished sign-in without a stored result', async (): Promise<void> => {
    const { complete, gateway, service } = verifiedService();
    await complete();
    gateway.context = { ...gateway.context, answeredUrl: undefined };

    await expect(complete()).resolves.toEqual({ status: 'expired' });
    const { request, response } = createTransport();
    await expect(service.start(request, response)).resolves.toMatchObject({ kind: 'login' });
  });

  it('continues a repeated Allow to the stored consent', async (): Promise<void> => {
    const { complete, gateway, service } = verifiedService();
    gateway.context = {
      ...gateway.context,
      promptName: 'consent',
      sessionAccountId: player.uuid,
    };
    const answer = { status: 'complete', redirectTo: '/oauth2/resume' };

    await expect(complete()).resolves.toEqual(answer);
    await expect(complete()).resolves.toEqual(answer);
    expect(gateway.persisted).toBe(1);

    // A cancelled consent has to be given again.
    const { request, response } = createTransport();
    await service.abort(request, response);
    await expect(service.start(request, response)).resolves.toMatchObject({ kind: 'consent' });
    await complete();
    expect(gateway.persisted).toBe(2);
  });

  it('releases the finalization claim when OIDC persistence fails', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    gateway.fail = true;
    const store = new FinalizationStore();
    store.verified = true;
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    await expect(service.complete(request, response)).rejects.toThrow('OIDC persistence failed');
    expect(store.completed).toBe(0);
    expect(store.released).toBe(1);
  });

  it('drops an identity that can never be stored, so the player verifies again', async (): Promise<void> => {
    const { complete, gateway, service, store } = verifiedService();
    gateway.fail = true;
    gateway.failure = new OAuthInteractionIdentityError('The verified player is gone');

    // Both clicks of a double click get the same answer.
    await expect(Promise.all([complete(), complete()])).resolves.toEqual([
      { status: 'expired' },
      { status: 'expired' },
    ]);
    expect(gateway.persisted).toBe(1);
    expect(store.discarded).toBe(1);
    expect(store.released).toBe(0);

    const { request, response } = createTransport();
    await expect(service.start(request, response)).resolves.toMatchObject({
      code: 'ABCDEFGH',
      kind: 'login',
    });
    // A click that arrives after the page with the new code is told the same.
    await expect(complete()).resolves.toEqual({ status: 'expired' });
    // A join that is being checked right now is no reason to verify again.
    store.processing = true;
    await expect(complete()).resolves.toEqual({ status: 'pending' });
  });

  it('drops a skin identity only after the client withdrew its opt-in', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.method = 'minecraft_profile_skin';
    store.verified = true;
    type Lookup = InteractionClientNameLookup['findClient'];
    let lookup: Lookup = () => Promise.reject(new Error('Database unavailable'));
    const service = new OAuthInteractionService(
      gateway,
      store,
      new RecordingLogger(),
      new SkinVerificationStub(),
      false,
      { findClient: async (clientId): ReturnType<Lookup> => await lookup(clientId) },
    );
    const { request, response } = createTransport();

    // The database may answer the next time, so the player keeps the verified identity.
    await expect(service.complete(request, response)).rejects.toBeInstanceOf(
      OAuthInteractionStateError,
    );
    expect([store.released, store.discarded]).toEqual([1, 0]);

    lookup = (): ReturnType<Lookup> =>
      Promise.resolve({ name: 'Example App', skinVerificationEnabled: false });
    await expect(service.complete(request, response)).resolves.toEqual({ status: 'expired' });
    expect([store.released, store.discarded]).toEqual([1, 1]);
    expect(gateway.persisted).toBe(0);
  });

  it('does not reopen a completed provider result when Redis cleanup fails', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const logger = new RecordingLogger();
    store.verified = true;
    store.completeError = new Error('Redis unavailable');
    const service = new OAuthInteractionService(gateway, store, logger);
    const { request, response } = createTransport();

    await expect(service.complete(request, response)).resolves.toEqual({
      status: 'complete',
      redirectTo: '/oauth2/resume',
    });
    expect(store.completed).toBe(1);
    expect(store.released).toBe(0);
    expect(logger.errorKinds).toEqual(['Error']);
  });

  it('does not reopen a completed provider result when its cleanup claim was lost', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const logger = new RecordingLogger();
    store.verified = true;
    store.completeResult = false;
    const service = new OAuthInteractionService(gateway, store, logger);
    const { request, response } = createTransport();

    await expect(service.complete(request, response)).resolves.toEqual({
      status: 'complete',
      redirectTo: '/oauth2/resume',
    });
    expect(store.released).toBe(0);
    expect(logger.errorKinds).toEqual(['VerificationFinalizationClaimLost']);
  });

  it('requires the in-game confirmation code before finalizing an online-mode join', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.verified = true;
    store.confirmCode = 'K7X2QM';
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    // start() surfaces the requirement without exposing the code itself.
    await expect(service.start(request, response)).resolves.toMatchObject({
      requiresConfirmCode: true,
      verifiedPlayer: player,
    });

    await expect(service.complete(request, response)).resolves.toEqual({
      status: 'code_mismatch',
    });
    await expect(service.complete(request, response, 'interaction-id', 'ZZZZ99')).resolves.toEqual({
      status: 'code_mismatch',
    });
    expect(gateway.persisted).toBe(0);

    await expect(service.complete(request, response, 'interaction-id', 'K7X2QM')).resolves.toEqual({
      status: 'complete',
      redirectTo: '/oauth2/resume',
    });
    expect(gateway.persisted).toBe(1);
  });

  it('reports that the confirmation attempts ran out', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    store.verified = true;
    store.confirmCode = 'K7X2QM';
    const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
    const { request, response } = createTransport();

    for (let attempt = 0; attempt < 9; attempt += 1) {
      await expect(
        service.complete(request, response, 'interaction-id', 'ZZZZ99'),
      ).resolves.toEqual({ status: 'code_mismatch' });
    }
    await expect(service.complete(request, response, 'interaction-id', 'ZZZZ99')).resolves.toEqual({
      status: 'attempts_exhausted',
    });
    expect(gateway.persisted).toBe(0);
  });

  it('refuses a request whose destination cannot be shown', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const { request, response } = createTransport();
    for (const redirectUri of [undefined, 'not a url']) {
      gateway.context = { ...gateway.context, redirectUri };
      for (const promptName of ['login', 'consent']) {
        gateway.context = { ...gateway.context, promptName, sessionAccountId: player.uuid };
        const store = new FinalizationStore();
        const service = new OAuthInteractionService(gateway, store, new RecordingLogger());

        await expect(service.start(request, response)).rejects.toBeInstanceOf(
          OAuthInteractionStateError,
        );
        expect(store.allocations).toEqual([]);
      }
    }
  });

  it('gives a new skin challenge a verification record that lasts long enough', async (): Promise<void> => {
    const { service, skins, store } = skinService();
    const { request, response } = createTransport();

    await expect(
      service.startSkin(request, response, 'VerifiedPlayer', 'interaction-id'),
    ).resolves.toEqual({ hasOriginalSkin: false, model: 'slim', username: 'VerifiedPlayer' });
    expect(skins.starts).toEqual([{ interactionId: 'interaction-id', username: 'VerifiedPlayer' }]);
    expect(store.renewals).toEqual(['interaction-id']);
  });

  it('lets another username be entered without touching a resolved identity', async (): Promise<void> => {
    const { service, skins, store } = skinService();
    const { request, response } = createTransport();
    store.verified = true;

    await service.discardSkin(request, response, 'interaction-id');

    expect(skins.discards).toEqual(['interaction-id']);
    expect(store.resets).toEqual([]);
    expect(store.allocations).toEqual([]);
    await expect(service.start(request, response, 'interaction-id')).resolves.toMatchObject({
      verifiedPlayer: player,
    });
  });

  it('discards no challenge for an interaction that is not bound to this browser', async (): Promise<void> => {
    const { service, skins } = skinService();
    const { request, response } = createTransport();

    await expect(
      service.discardSkin(request, response, 'someone-elses-interaction'),
    ).rejects.toBeInstanceOf(OAuthInteractionStateError);
    expect(skins.discards).toEqual([]);
  });

  it('passes the client display name into the verification allocation', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const service = new OAuthInteractionService(
      gateway,
      store,
      new RecordingLogger(),
      undefined,
      false,
      {
        findClient: (clientId: string): Promise<{ name: string } | undefined> =>
          Promise.resolve(clientId === 'test-client' ? { name: 'Example App' } : undefined),
      },
    );
    const { request, response } = createTransport();

    await service.start(request, response);
    expect(store.allocatedClientNames).toEqual(['Example App']);
  });

  it('verifies without a client name when the lookup fails', async (): Promise<void> => {
    const gateway = new RecordingGateway();
    const store = new FinalizationStore();
    const logger = new RecordingLogger();
    const service = new OAuthInteractionService(gateway, store, logger, undefined, false, {
      findClient: (): Promise<never> => Promise.reject(new Error('directory down')),
    });
    const { request, response } = createTransport();

    await expect(service.start(request, response)).resolves.toMatchObject({ code: 'ABCDEFGH' });
    expect(store.allocatedClientNames).toEqual([undefined]);
    expect(logger.errorKinds).toEqual(['Error']);
  });
});

function verifiedService(): {
  complete: () => Promise<OAuthInteractionCompletion>;
  gateway: RecordingGateway;
  service: OAuthInteractionService;
  store: FinalizationStore;
} {
  const gateway = new RecordingGateway();
  const store = new FinalizationStore();
  store.verified = true;
  const service = new OAuthInteractionService(gateway, store, new RecordingLogger());
  return {
    complete: async (): Promise<OAuthInteractionCompletion> => {
      const { request, response } = createTransport();
      return await service.complete(request, response);
    },
    gateway,
    service,
    store,
  };
}

function skinService(): {
  service: OAuthInteractionService;
  skins: SkinVerificationStub;
  store: FinalizationStore;
} {
  const skins = new SkinVerificationStub();
  const store = new FinalizationStore();
  const service = new OAuthInteractionService(
    new RecordingGateway(),
    store,
    new RecordingLogger(),
    skins,
    false,
    {
      findClient: (): Promise<{ name: string; skinVerificationEnabled: boolean }> =>
        Promise.resolve({ name: 'Example App', skinVerificationEnabled: true }),
    },
  );
  return { service, skins, store };
}

function createTransport(): { request: IncomingMessage; response: ServerResponse } {
  const request = new IncomingMessage(new Socket());
  return { request, response: new ServerResponse(request) };
}
