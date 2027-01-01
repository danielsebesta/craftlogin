import { SESSION_ABSOLUTE_TTL_SECONDS } from '../../src/oauth/session-security.js';
import { RedisSkinVerificationStore } from '../../src/verification/redis-skin-verification-store.js';
import { createHash, randomUUID } from 'node:crypto';

import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { RedisOidcAdapter } from '../../src/oauth/redis-oidc-adapter.js';
import {
  RedisVerificationStore,
  VerificationStateError,
  type VerificationClaim,
} from '../../src/verification/redis-verification-store.js';

const redisUrl = requireRedisUrl();

const playerOne = { uuid: '123e4567-e89b-42d3-a456-426614174000', username: 'PlayerOne' };

describe('RedisVerificationStore', (): void => {
  const keyPrefix = `craftlogin:test:${randomUUID()}`;
  const interactionKeyOf = (id: string): string =>
    `${keyPrefix}:interaction:${createHash('sha256').update(id, 'utf8').digest('hex')}`;
  let redis: Redis | null = null;
  let store: RedisVerificationStore | null = null;

  beforeAll(async (): Promise<void> => {
    redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
    await redis.ping();
    store = new RedisVerificationStore(redis, keyPrefix);
  });

  afterAll(async (): Promise<void> => {
    if (redis === null) {
      return;
    }

    const keys = await redis.keys(`${keyPrefix}:*`);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    await redis.quit();
  });

  it('rejects a skin check whose challenge was discarded during a reset', async (): Promise<void> => {
    const client = requireRedis(redis);
    const verification = requireStore(store);
    const skins = new RedisSkinVerificationStore(client, `${keyPrefix}:skins`);
    const id = randomUUID();
    await verification.allocate(id);
    await skins.create(id, {
      body: Buffer.from('skin'),
      height: 64,
      model: 'classic',
      markerHash: 'a'.repeat(64),
      userUuid: '123e4567-e89b-42d3-a456-426614174000',
      username: 'PlayerOne',
    });
    const skinClaim = await skins.claimCheck(id);
    if (skinClaim === null) throw new Error('Expected skin claim');
    const winner = await verification.claimInteraction(id);
    if (winner === null) throw new Error('Expected competing verification');
    await verification.complete(
      winner,
      { uuid: '123e4567-e89b-42d3-a456-426614174000', username: 'OtherPlayer' },
      new Date(),
    );
    await skins.discard(id);
    expect(await verification.reset(id)).toBe(true);
    const fresh = await verification.allocate(id);
    expect(await verification.claimInteraction(id, skinClaim)).toBeNull();
    expect(await verification.hasPendingCode(fresh)).toBe(true);
  });

  it('expires OIDC sessions at the absolute boundary despite clock tolerance and repeated writes', async (): Promise<void> => {
    const sessions = new RedisOidcAdapter('Session', requireRedis(redis), keyPrefix);
    const issued = Math.floor(Date.now() / 1000);
    const payload = { kind: 'Session', iat: issued, uid: randomUUID() };
    const id = randomUUID();
    await sessions.upsert(id, payload, SESSION_ABSOLUTE_TTL_SECONDS);
    const clock = vi.spyOn(Date, 'now');
    try {
      clock.mockReturnValue((issued + SESSION_ABSOLUTE_TTL_SECONDS) * 1000);
      expect(await sessions.find(id)).toBeUndefined();
      await sessions.upsert(id, payload, 1);
      expect(await sessions.find(id)).toBeUndefined();
      expect(await sessions.findByUid(payload.uid)).toBeUndefined();
    } finally {
      clock.mockRestore();
    }
  });

  it('rejects revoked-grant access tokens and late writes across replicas', async (): Promise<void> => {
    let active = true;
    const first = new RedisOidcAdapter('AccessToken', requireRedis(redis), keyPrefix, () =>
      Promise.resolve(active),
    );
    const second = new RedisOidcAdapter('AccessToken', requireRedis(redis), keyPrefix, () =>
      Promise.resolve(active),
    );
    const payload = { grantId: randomUUID(), accountId: randomUUID(), clientId: 'test-client' };
    await first.upsert('revoked-access', payload, 3600);
    expect(await second.find('revoked-access')).toBeDefined();
    active = false;
    expect(await second.find('revoked-access')).toBeUndefined();
    await expect(first.upsert('late-access', payload, 3600)).rejects.toThrow();
  });

  it('invalidates every old browser session after account deletion', async (): Promise<void> => {
    const sessions = new RedisOidcAdapter('Session', requireRedis(redis), keyPrefix);
    const accountId = randomUUID();
    const payload = { kind: 'Session', iat: Math.floor(Date.now() / 1000) - 60, accountId };
    await sessions.upsert('browser-one', payload, 3600);
    await sessions.upsert('browser-two', payload, 3600);
    await sessions.invalidateAccountSessions(accountId);
    expect(await sessions.find('browser-one')).toBeUndefined();
    expect(await sessions.find('browser-two')).toBeUndefined();
    await sessions.upsert('browser-two', payload, 3600);
    expect(await sessions.find('browser-two')).toBeUndefined();
  });

  it('allocates idempotently and gives a code to one concurrent claimant', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);

    expect(await verificationStore.allocate(interactionId)).toBe(code);
    expect(await verificationStore.hasPendingCode(code)).toBe(true);

    const claims = await Promise.all(
      Array.from(
        { length: 8 },
        async (): Promise<VerificationClaim | null> => await verificationStore.claim(code),
      ),
    );
    const winners = claims.filter((claim): claim is VerificationClaim => claim !== null);

    expect(winners).toHaveLength(1);
    expect(await verificationStore.hasPendingCode(code)).toBe(false);

    const winner = winners[0];
    if (winner === undefined) {
      throw new Error('Expected one verification claim winner');
    }

    const player = {
      uuid: '123e4567-e89b-42d3-a456-426614174000',
      username: 'VerifiedPlayer',
    };
    const resolvedAt = new Date('2026-09-06T12:00:00.000Z');

    expect(await verificationStore.complete(winner, player, resolvedAt)).toBe(true);
    expect(await verificationStore.getStatus(interactionId)).toEqual({
      status: 'verified',
      player,
      resolvedAt: resolvedAt.toISOString(),
    });

    const finalizationClaims = await Promise.all(
      Array.from({ length: 8 }, async () => await verificationStore.claimVerified(interactionId)),
    );
    const finalizationWinners = finalizationClaims.filter((result) => result.status === 'claimed');
    expect(finalizationWinners).toHaveLength(1);

    const finalizationWinner = finalizationWinners[0];
    if (finalizationWinner === undefined) {
      throw new Error('Expected one interaction finalization winner');
    }

    expect(await verificationStore.releaseFinalization(finalizationWinner.claim)).toBe(true);
    expect(await verificationStore.getStatus(interactionId)).toEqual({
      status: 'verified',
      player,
      resolvedAt: resolvedAt.toISOString(),
    });

    const reclaimed = await verificationStore.claimVerified(interactionId);
    if (reclaimed.status !== 'claimed') {
      throw new Error('Expected the released finalization claim to be reclaimable');
    }
    expect(await verificationStore.completeFinalization(reclaimed.claim)).toBe(true);
    expect(await verificationStore.getStatus(interactionId)).toEqual({
      finalized: true,
      status: 'expired',
    });
  });

  it('restores an unexpired code when persistence fails', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claim(code);

    if (claim === null) {
      throw new Error('Expected the verification code to be claimable');
    }

    expect(await verificationStore.release(claim)).toBe(true);
    expect(await verificationStore.hasPendingCode(code)).toBe(true);
    expect(await verificationStore.getStatus(interactionId)).toEqual({ status: 'pending', code });
  });

  it('allows exactly one winner between server-join and skin verification', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);

    const claims = await Promise.all([
      verificationStore.claim(code),
      verificationStore.claimInteraction(interactionId),
    ]);
    const winners = claims.filter((claim): claim is VerificationClaim => claim !== null);
    expect(winners).toHaveLength(1);
    expect(await verificationStore.hasPendingCode(code)).toBe(false);
  });

  it('carries the skin authentication method into OIDC finalization', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claimInteraction(interactionId);
    if (claim === null) throw new Error('Expected an interaction verification claim');
    const verifiedAt = new Date('2026-09-12T12:00:00.000Z');
    await expect(
      verificationStore.complete(
        claim,
        {
          uuid: '123e4567-e89b-42d3-a456-426614174000',
          username: 'SkinPlayer',
        },
        verifiedAt,
        'minecraft_profile_skin',
      ),
    ).resolves.toBe(true);

    await expect(verificationStore.claimVerified(interactionId)).resolves.toMatchObject({
      status: 'claimed',
      claim: { method: 'minecraft_profile_skin' },
    });
  });

  it('carries the Microsoft authentication method into OIDC finalization', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claimInteraction(interactionId);
    if (claim === null) throw new Error('Expected an interaction verification claim');

    await expect(
      verificationStore.complete(
        claim,
        {
          uuid: '123e4567-e89b-42d3-a456-426614174000',
          username: 'MicrosoftPlayer',
        },
        new Date('2026-09-13T12:00:00.000Z'),
        'microsoft_oauth',
      ),
    ).resolves.toBe(true);
    await expect(verificationStore.claimVerified(interactionId)).resolves.toMatchObject({
      status: 'claimed',
      claim: { method: 'microsoft_oauth' },
    });
  });

  it('discards a verified identity on reset and re-issues a fresh code', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claim(code);
    if (claim === null) {
      throw new Error('Expected the verification code to be claimable');
    }
    const player = {
      uuid: '123e4567-e89b-42d3-a456-426614174000',
      username: 'VerifiedPlayer',
    };
    const resolvedAt = new Date('2026-09-06T12:00:00.000Z');
    expect(await verificationStore.complete(claim, player, resolvedAt)).toBe(true);

    // The claim already consumed the code key, so a reset cannot resurrect it.
    expect(await verificationStore.reset(interactionId)).toBe(true);
    expect(await verificationStore.hasPendingCode(code)).toBe(false);

    const freshCode = await verificationStore.allocate(interactionId);
    expect(freshCode).not.toBe(code);
    expect(await verificationStore.getStatus(interactionId)).toEqual({
      status: 'pending',
      code: freshCode,
    });

    // A second rejection with no verified identity is a no-op.
    expect(await verificationStore.reset(interactionId)).toBe(false);
  });

  it('lets the finalization claim win over a concurrent reset', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claim(code);
    if (claim === null) {
      throw new Error('Expected the verification code to be claimable');
    }
    expect(
      await verificationStore.complete(
        claim,
        { uuid: '123e4567-e89b-42d3-a456-426614174000', username: 'VerifiedPlayer' },
        new Date('2026-09-06T12:00:00.000Z'),
      ),
    ).toBe(true);

    const finalization = await verificationStore.claimVerified(interactionId);
    if (finalization.status !== 'claimed') {
      throw new Error('Expected a finalization claim');
    }
    expect(await verificationStore.reset(interactionId)).toBe(false);
    expect(await verificationStore.completeFinalization(finalization.claim)).toBe(true);
    expect(await verificationStore.getStatus(interactionId)).toEqual({ status: 'expired' });
  });

  it('keeps the code and the resolved record to five minutes each', async (): Promise<void> => {
    const client = requireRedis(redis);
    const verification = requireStore(store);
    const id = randomUUID();
    const key = interactionKeyOf(id);
    const fiveMinutes = 5 * 60 * 1_000;

    const code = await verification.allocate(id);
    // A reload hands out the same code and gives it no extra time.
    await client.pexpire(key, 1_000);
    await expect(verification.allocate(id)).resolves.toBe(code);
    expect(await client.pttl(key)).toBeLessThanOrEqual(1_000);
    expect(await client.pttl(`${keyPrefix}:code:${code}`)).toBeLessThanOrEqual(fiveMinutes);

    const claim = await verification.claim(code);
    if (claim === null) throw new Error('Expected the code to be claimable');
    await verification.complete(claim, playerOne, new Date(), 'minecraft_online_mode', 'K7X2QM');
    expect(await client.pttl(key)).toBeLessThanOrEqual(fiveMinutes);
    // Reading the page, a wrong code and a rejected renewal never prolong a resolved record.
    await client.pexpire(key, 1_000);
    await verification.getStatus(id);
    await expect(verification.claimVerified(id, 'ZZZZ99')).resolves.toEqual({
      status: 'code_mismatch',
    });
    await expect(verification.renew(id)).rejects.toBeInstanceOf(VerificationStateError);
    expect(await client.pttl(key)).toBeLessThanOrEqual(1_000);
  });

  it('issues a new code once the old one ran out, and the old one stays dead', async (): Promise<void> => {
    const client = requireRedis(redis);
    const verification = requireStore(store);
    const id = randomUUID();
    const code = await verification.allocate(id);
    await client.del(interactionKeyOf(id), `${keyPrefix}:code:${code}`);
    await expect(verification.getStatus(id)).resolves.toEqual({ status: 'expired' });

    const next = await verification.allocate(id);

    expect(next).not.toBe(code);
    await expect(verification.claim(code)).resolves.toBeNull();
    await expect(verification.hasPendingCode(next)).resolves.toBe(true);
  });

  it('replaces only a code that nobody has used', async (): Promise<void> => {
    const client = requireRedis(redis);
    const verification = requireStore(store);
    const id = randomUUID();
    const first = await verification.allocate(id);
    await client.pexpire(interactionKeyOf(id), 1_000);

    const second = await verification.renew(id, 'Example App');

    expect(second).not.toBe(first);
    expect(await client.pttl(interactionKeyOf(id))).toBeGreaterThan(290_000);
    await expect(verification.claim(first)).resolves.toBeNull();
    const claim = await verification.claim(second);
    expect(claim).toMatchObject({ clientName: 'Example App' });
    if (claim === null) throw new Error('Expected the new code to be claimable');

    // From the first join on, neither a new code nor a new page can take the record away.
    await expect(verification.renew(id)).rejects.toBeInstanceOf(VerificationStateError);
    await expect(verification.complete(claim, playerOne, new Date())).resolves.toBe(true);
  });

  it('cannot reset a finalizing record with a new code or another skin username', async (): Promise<void> => {
    const client = requireRedis(redis);
    const verification = requireStore(store);
    const skins = new RedisSkinVerificationStore(client, `${keyPrefix}:skins`);
    const id = randomUUID();
    await verification.allocate(id);
    const claim = await verification.claimInteraction(id);
    if (claim === null) throw new Error('Expected the interaction claim');
    await verification.complete(claim, playerOne, new Date(), 'minecraft_profile_skin');
    const finalization = await verification.claimVerified(id);
    if (finalization.status !== 'claimed') throw new Error('Expected the finalization claim');

    await expect(verification.allocate(id)).rejects.toBeInstanceOf(VerificationStateError);
    await expect(verification.renew(id)).rejects.toBeInstanceOf(VerificationStateError);
    await skins.discard(id);
    await expect(verification.reset(id)).resolves.toBe(false);

    await expect(verification.getStatus(id)).resolves.toMatchObject({
      player: playerOne,
      status: 'verified',
    });
    await expect(verification.completeFinalization(finalization.claim)).resolves.toBe(true);
  });

  it('requires the in-game confirmation code for online-mode finalization', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claim(code);
    if (claim === null) {
      throw new Error('Expected the verification code to be claimable');
    }
    const player = {
      uuid: '123e4567-e89b-42d3-a456-426614174000',
      username: 'VerifiedPlayer',
    };
    const resolvedAt = new Date('2026-09-06T12:00:00.000Z');
    expect(
      await verificationStore.complete(
        claim,
        player,
        resolvedAt,
        'minecraft_online_mode',
        'K7X2QM',
      ),
    ).toBe(true);

    // The confirmation flag surfaces, but the code itself must never leak
    // through status polling.
    expect(await verificationStore.getStatus(interactionId)).toEqual({
      status: 'verified',
      player,
      resolvedAt: resolvedAt.toISOString(),
      requiresConfirmCode: true,
    });

    await expect(verificationStore.claimVerified(interactionId)).resolves.toEqual({
      status: 'code_mismatch',
    });
    await expect(verificationStore.claimVerified(interactionId, 'ZZZZ99')).resolves.toEqual({
      status: 'code_mismatch',
    });
    await expect(verificationStore.claimVerified(interactionId, 'k7x2qm')).resolves.toMatchObject({
      status: 'claimed',
      claim: { method: 'minecraft_online_mode' },
    });
  });

  it('exhausts the verification after bounded wrong confirmation attempts', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claim(code);
    if (claim === null) {
      throw new Error('Expected the verification code to be claimable');
    }
    expect(
      await verificationStore.complete(
        claim,
        { uuid: '123e4567-e89b-42d3-a456-426614174000', username: 'VerifiedPlayer' },
        new Date('2026-09-06T12:00:00.000Z'),
        'minecraft_online_mode',
        'K7X2QM',
      ),
    ).toBe(true);

    for (let attempt = 0; attempt < 9; attempt += 1) {
      await expect(verificationStore.claimVerified(interactionId, 'ZZZZ99')).resolves.toEqual({
        status: 'code_mismatch',
      });
    }
    await expect(verificationStore.claimVerified(interactionId, 'ZZZZ99')).resolves.toEqual({
      status: 'attempts_exhausted',
    });
    await expect(verificationStore.getStatus(interactionId)).resolves.toEqual({
      status: 'expired',
    });
  });

  it('keeps a single finalization winner when the correct code races', async (): Promise<void> => {
    const verificationStore = requireStore(store);
    const interactionId = `interaction-${randomUUID()}`;
    const code = await verificationStore.allocate(interactionId);
    const claim = await verificationStore.claim(code);
    if (claim === null) {
      throw new Error('Expected the verification code to be claimable');
    }
    expect(
      await verificationStore.complete(
        claim,
        { uuid: '123e4567-e89b-42d3-a456-426614174000', username: 'VerifiedPlayer' },
        new Date('2026-09-06T12:00:00.000Z'),
        'minecraft_online_mode',
        'K7X2QM',
      ),
    ).toBe(true);

    const outcomes = await Promise.all(
      Array.from(
        { length: 8 },
        async () => await verificationStore.claimVerified(interactionId, 'K7X2QM'),
      ),
    );
    expect(outcomes.filter((result) => result.status === 'claimed')).toHaveLength(1);
    expect(outcomes.filter((result) => result.status === 'finalizing')).toHaveLength(7);
  });

  it('remembers a confirmed sign-in without its identity until the player rejects it', async (): Promise<void> => {
    const client = requireRedis(redis);
    const verification = requireStore(store);
    const id = randomUUID();
    const finalize = async (): Promise<void> => {
      const claim = await verification.claim(await verification.allocate(id));
      if (claim === null) throw new Error('Expected the code to be claimable');
      await verification.complete(claim, playerOne, new Date(), 'minecraft_online_mode', 'K7X2QM');
      const finalization = await verification.claimVerified(id, 'K7X2QM');
      if (finalization.status !== 'claimed') throw new Error('Expected the finalization claim');
      await expect(verification.completeFinalization(finalization.claim)).resolves.toBe(true);
    };

    await finalize();
    await expect(client.hgetall(interactionKeyOf(id))).resolves.toEqual({ status: 'finalized' });
    const lifetime = await client.pttl(interactionKeyOf(id));
    expect(lifetime).toBeGreaterThan(0);
    expect(lifetime).toBeLessThanOrEqual(5 * 60 * 1_000);
    await expect(verification.claimVerified(id, 'K7X2QM')).resolves.toEqual({
      status: 'finalized',
    });

    // "Not you" and starting over both end it for good.
    await expect(verification.reset(id)).resolves.toBe(true);
    await expect(verification.claimVerified(id, 'K7X2QM')).resolves.toEqual({
      status: 'unavailable',
    });
    await finalize();
    const next = await verification.allocate(id);
    await expect(verification.hasPendingCode(next)).resolves.toBe(true);
    await expect(verification.claimVerified(id, 'K7X2QM')).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('drops an identity that cannot be stored, but only for the running claim', async (): Promise<void> => {
    const verification = requireStore(store);
    const id = randomUUID();
    const claim = await verification.claim(await verification.allocate(id));
    if (claim === null) throw new Error('Expected the code to be claimable');
    await verification.complete(claim, playerOne, new Date());
    const finalization = await verification.claimVerified(id);
    if (finalization.status !== 'claimed') throw new Error('Expected the finalization claim');

    await expect(
      verification.discardFinalization({ ...finalization.claim, claimId: randomUUID() }),
    ).resolves.toBe(false);
    await expect(verification.claimVerified(id)).resolves.toEqual({ status: 'finalizing' });

    await expect(verification.discardFinalization(finalization.claim)).resolves.toBe(true);
    await expect(verification.getStatus(id)).resolves.toEqual({ status: 'expired' });
    await expect(verification.claimVerified(id)).resolves.toEqual({ status: 'unavailable' });
    // The same sign-in request goes on with a new code.
    await expect(verification.hasPendingCode(await verification.allocate(id))).resolves.toBe(true);
  });

  it('leaves nothing to repeat when the player rejects the identity during the claim', async (): Promise<void> => {
    const verification = requireStore(store);
    for (const outcome of [
      'completeFinalization',
      'discardFinalization',
      'releaseFinalization',
    ] as const) {
      const id = randomUUID();
      const claim = await verification.claim(await verification.allocate(id));
      if (claim === null) throw new Error('Expected the code to be claimable');
      await verification.complete(claim, playerOne, new Date());
      const finalization = await verification.claimVerified(id);
      if (finalization.status !== 'claimed') throw new Error('Expected the finalization claim');

      // The running claim still wins, whatever becomes of it.
      await expect(verification.reset(id)).resolves.toBe(false);
      await expect(verification[outcome](finalization.claim)).resolves.toBe(true);

      await expect(verification.getStatus(id)).resolves.toEqual({ status: 'expired' });
      await expect(verification.claimVerified(id)).resolves.toEqual({ status: 'unavailable' });
    }
  });

  it('keeps an unused code that still lives long enough for the skin method', async (): Promise<void> => {
    const client = requireRedis(redis);
    const verification = requireStore(store);
    const id = randomUUID();
    const code = await verification.allocate(id);

    await client.pexpire(interactionKeyOf(id), 125_000);
    await expect(verification.renew(id)).resolves.toBe(code);
    // Keeping it never extends it.
    expect(await client.pttl(interactionKeyOf(id))).toBeLessThanOrEqual(125_000);
    await expect(verification.hasPendingCode(code)).resolves.toBe(true);

    await client.pexpire(interactionKeyOf(id), 119_000);
    await expect(verification.renew(id)).resolves.not.toBe(code);
    await expect(verification.hasPendingCode(code)).resolves.toBe(false);
  });

  it('atomically consumes an authorization code once and stores no plaintext code', async (): Promise<void> => {
    const redisClient = requireRedis(redis);
    const adapter = new RedisOidcAdapter('AuthorizationCode', redisClient, keyPrefix);
    const authorizationCode = `authorization-code-${randomUUID()}`;

    await adapter.upsert(
      authorizationCode,
      {
        accountId: '123e4567-e89b-42d3-a456-426614174000',
        clientId: 'integration-client',
        grantId: `grant-${randomUUID()}`,
      },
      60,
    );

    const keys = await redisClient.keys(`${keyPrefix}:*`);
    const values = keys.length === 0 ? [] : await redisClient.mget(...keys);
    expect([...keys, ...values.filter((value) => value !== null)].join('\n')).not.toContain(
      authorizationCode,
    );

    const attempts = await Promise.allSettled(
      Array.from({ length: 8 }, async (): Promise<void> => {
        await adapter.consume(authorizationCode);
      }),
    );
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(7);
    // The code stays readable as consumed so that a replay revokes the grant.
    const consumed = await adapter.find(authorizationCode);
    expect(typeof consumed?.consumed).toBe('number');
    const storedKeys = await redisClient.keys(`${keyPrefix}:*`);
    expect(storedKeys.join('\n')).not.toContain(authorizationCode);
  });

  it('rejects a legacy authorization code already marked as consumed', async (): Promise<void> => {
    const redisClient = requireRedis(redis);
    const adapter = new RedisOidcAdapter('AuthorizationCode', redisClient, keyPrefix);
    const authorizationCode = `legacy-authorization-code-${randomUUID()}`;
    const artifactKey = `${keyPrefix}:artifact:AuthorizationCode:${createHash('sha256')
      .update(authorizationCode, 'utf8')
      .digest('hex')}`;
    await redisClient.set(
      artifactKey,
      JSON.stringify({
        grantKey: null,
        indexValue: null,
        payload: { consumed: 1_000, exp: 2_000, iat: 1_000 },
        uidKey: null,
        userCodeKey: null,
      }),
      'PX',
      60_000,
    );

    await expect(adapter.consume(authorizationCode)).rejects.toThrow();
    // Left in place so a later replay still reaches the provider as consumed.
    await expect(redisClient.exists(artifactKey)).resolves.toBe(1);
  });

  it('maintains and removes the session uid index atomically', async (): Promise<void> => {
    const redisClient = requireRedis(redis);
    const adapter = new RedisOidcAdapter('Session', redisClient, keyPrefix);
    const sessionId = `session-${randomUUID()}`;
    const uid = `interaction-${randomUUID()}`;

    await adapter.upsert(sessionId, { accountId: 'account', uid }, 300);
    await expect(adapter.findByUid(uid)).resolves.toMatchObject({
      accountId: 'account',
      jti: sessionId,
      uid,
    });

    await adapter.destroy(sessionId);
    await expect(adapter.findByUid(uid)).resolves.toBeUndefined();
  });
});

function requireStore(store: RedisVerificationStore | null): RedisVerificationStore {
  if (store === null) {
    throw new Error('Redis integration test store is not initialized');
  }

  return store;
}

function requireRedis(redis: Redis | null): Redis {
  if (redis === null) {
    throw new Error('Redis integration test client is not initialized');
  }
  return redis;
}

function requireRedisUrl(): string {
  const value = process.env['TEST_REDIS_URL'];
  if (value === undefined) {
    throw new Error('TEST_REDIS_URL is required for Redis integration tests');
  }

  return value;
}
