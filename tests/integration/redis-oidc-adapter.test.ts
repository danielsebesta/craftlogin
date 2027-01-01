import { createHash, randomUUID } from 'node:crypto';

import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { RedisOidcAdapter } from '../../src/oauth/redis-oidc-adapter.js';

const redisUrl = process.env['TEST_REDIS_URL'];
if (redisUrl === undefined) {
  throw new Error('TEST_REDIS_URL is required for Redis integration tests');
}

describe('RedisOidcAdapter consumption', (): void => {
  const keyPrefix = `craftlogin:test:oidc:${randomUUID()}`;
  let redis: Redis;
  let codes: RedisOidcAdapter;

  beforeAll(async (): Promise<void> => {
    redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
    await redis.ping();
    codes = new RedisOidcAdapter('AuthorizationCode', redis, keyPrefix);
  });

  afterAll(async (): Promise<void> => {
    const keys = await redis.keys(`${keyPrefix}:*`);
    if (keys.length > 0) await redis.del(...keys);
    await redis.quit();
  });

  it('keeps a consumed code readable so a replay reaches the provider', async (): Promise<void> => {
    const id = randomUUID();
    await codes.upsert(id, { accountId: 'account', grantId: 'grant-a', scope: 'openid' }, 60);
    expect((await codes.find(id))?.consumed).toBeUndefined();

    await codes.consume(id);

    const consumed = await codes.find(id);
    expect(consumed?.accountId).toBe('account');
    expect(consumed?.jti).toBe(id);
    expect(typeof consumed?.consumed).toBe('number');
    await expect(codes.consume(id)).rejects.toThrow();
  });

  it('has exactly one winner under concurrent consumption', async (): Promise<void> => {
    const id = randomUUID();
    await codes.upsert(id, { grantId: 'grant-b' }, 60);

    const results = await Promise.allSettled(
      Array.from({ length: 16 }, (): Promise<void> => codes.consume(id)),
    );

    expect(results.filter((result): boolean => result.status === 'fulfilled')).toHaveLength(1);
  });

  it('leaves the stored payload byte-identical, empty arrays included', async (): Promise<void> => {
    const id = randomUUID();
    await codes.upsert(id, { amr: [], grantId: 'grant-c' }, 60);

    await codes.consume(id);

    expect((await codes.find(id))?.amr).toEqual([]);
  });

  it('expires the consumption marker with the artifact', async (): Promise<void> => {
    const id = randomUUID();
    await codes.upsert(id, { grantId: 'grant-d' }, 60);

    await codes.consume(id);

    const digest = createHash('sha256').update(id, 'utf8').digest('hex');
    const markerTtl = await redis.pttl(`${keyPrefix}:consumed:AuthorizationCode:${digest}`);
    const artifactTtl = await redis.pttl(`${keyPrefix}:artifact:AuthorizationCode:${digest}`);
    expect(markerTtl).toBeGreaterThan(0);
    expect(artifactTtl).toBeGreaterThan(0);
    // Set from the artifact's remaining lifetime, so neither outlives the other by more than the gap.
    expect(Math.abs(markerTtl - artifactTtl)).toBeLessThan(1_000);
  });

  it('refuses to consume a missing or revoked code', async (): Promise<void> => {
    await expect(codes.consume(randomUUID())).rejects.toThrow();

    const id = randomUUID();
    await codes.upsert(id, { grantId: 'grant-e' }, 60);
    await codes.revokeByGrantId('grant-e');

    await expect(codes.find(id)).resolves.toBeUndefined();
    await expect(codes.consume(id)).rejects.toThrow();
  });

  it('stores one use of a DPoP proof even under concurrent replay', async (): Promise<void> => {
    const proofs = new RedisOidcAdapter('ReplayDetection', redis, keyPrefix);
    const id = randomUUID();

    const results = await Promise.allSettled(
      Array.from({ length: 16 }, (): Promise<void> => proofs.upsert(id, { iss: 'client' }, 60)),
    );

    expect(results.filter((result): boolean => result.status === 'fulfilled')).toHaveLength(1);
    await expect(proofs.find(id)).resolves.toMatchObject({ iss: 'client' });
  });

  it('refuses oversized records that anonymous requests create', async (): Promise<void> => {
    const interactions = new RedisOidcAdapter('Interaction', redis, keyPrefix);
    const id = randomUUID();

    // Control characters grow sixfold in JSON, which a character limit would miss.
    await expect(
      interactions.upsert(id, { params: { login_hint: '\u0001'.repeat(2_048) } }, 60),
    ).rejects.toThrow();
    await expect(interactions.find(id)).resolves.toBeUndefined();
  });

  it('bounds a session only while it has no account', async (): Promise<void> => {
    const sessions = new RedisOidcAdapter('Session', redis, keyPrefix);
    const payload = { state: { state: 's'.repeat(13_000) }, uid: randomUUID() };
    const id = randomUUID();

    await expect(sessions.upsert(id, payload, 60)).rejects.toThrow();
    await expect(sessions.find(id)).resolves.toBeUndefined();

    // A signed-in session grows with the applications the player uses.
    await sessions.upsert(id, { ...payload, accountId: randomUUID() }, 60);
    await expect(sessions.find(id)).resolves.toMatchObject({ uid: payload.uid });
  });

  it('notes for minutes that a deletion ended a session, without naming anyone', async (): Promise<void> => {
    const sessions = new RedisOidcAdapter('Session', redis, keyPrefix);
    const id = randomUUID();
    const key = `${keyPrefix}:index:session-deleted:${createHash('sha256').update(id).digest('hex')}`;
    await expect(sessions.endedByAccountDeletion(id)).resolves.toBe(false);

    await sessions.rememberDeletedAccount(id);

    await expect(sessions.endedByAccountDeletion(id)).resolves.toBe(true);
    await expect(sessions.endedByAccountDeletion(randomUUID())).resolves.toBe(false);
    await expect(redis.get(key)).resolves.toBe('1');
    const lifetime = await redis.ttl(key);
    expect(lifetime).toBeGreaterThan(0);
    expect(lifetime).toBeLessThanOrEqual(5 * 60);
  });

  it('drops expired tokens from a grant that stays in use', async (): Promise<void> => {
    const tokens = new RedisOidcAdapter('AccessToken', redis, keyPrefix);
    const grantId = `grant-${randomUUID()}`;
    const indexKey = `${keyPrefix}:index:grant:${createHash('sha256').update(grantId).digest('hex')}`;
    await redis.sadd(indexKey, 'expired-a', 'expired-b', 'expired-c');
    await redis.expire(indexKey, 60);

    const id = randomUUID();
    await tokens.upsert(id, { grantId }, 60);

    await expect(redis.scard(indexKey)).resolves.toBe(1);
    await tokens.revokeByGrantId(grantId);
    await expect(tokens.find(id)).resolves.toBeUndefined();
  });
});
