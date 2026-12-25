import { SESSION_ABSOLUTE_TTL_SECONDS } from '../../src/oauth/session-security.js';
import { createHash, randomUUID } from 'node:crypto';

import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  MAX_SESSIONS_PER_PLAYER,
  RedisDeveloperSessionStore,
} from '../../src/developers/session-store.js';

const redisUrl = requireRedisUrl();

describe('RedisDeveloperSessionStore', (): void => {
  const keyPrefix = `craftlogin:test:developer-session:${randomUUID()}`;
  let redis: Redis | null = null;

  beforeAll(async (): Promise<void> => {
    redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
    await redis.ping();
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

  it('never shortens a shared index when an older session is touched or rotated', async (): Promise<void> => {
    const client = requireRedis(redis);
    const indexPrefix = `${keyPrefix}:index`;
    const store = new RedisDeveloperSessionStore(client, keyPrefix, indexPrefix);
    const input = {
      ipReference: 'ip_test',
      role: 'developer' as const,
      userAgent: 'Test',
      userUuid: randomUUID(),
    };
    const old = await store.create(input);
    const young = await store.create(input);
    const oldKey = `${keyPrefix}:${store.keyIdFor(old.sessionId)}`;
    const raw = await client.get(oldKey);
    if (raw === null) throw new Error('Expected stored session');
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) throw new Error('Expected session object');
    await client.set(
      oldKey,
      JSON.stringify({
        ...value,
        issuedAtMilliseconds: Date.now() - SESSION_ABSOLUTE_TTL_SECONDS * 1000 + 30_000,
      }),
      'PX',
      30_000,
    );
    await store.read(old.sessionId);
    await store.rotateRole(old.sessionId, 'admin');
    const keys = await client.keys(`${indexPrefix}*`);
    expect(keys).toHaveLength(1);
    expect(await client.pttl(keys[0] ?? '')).toBeGreaterThan(60_000);
    expect((await store.listForUser(input.userUuid)).map((entry) => entry.sessionKeyId)).toContain(
      store.keyIdFor(young.sessionId),
    );
  });

  it('touches, atomically rotates, and revokes opaque developer sessions', async (): Promise<void> => {
    const store = new RedisDeveloperSessionStore(
      requireRedis(redis),
      keyPrefix,
      `${keyPrefix}:index`,
    );
    const created = await store.create({
      ipReference: 'ip_integrationreference',
      role: 'developer',
      userAgent: 'Integration Browser',
      userUuid: '123e4567-e89b-42d3-a456-426614174000',
    });

    await expect(store.read(created.sessionId)).resolves.toMatchObject({
      role: 'developer',
      userUuid: created.userUuid,
    });

    // The per-user index tracks the live session for the console listing.
    const listed = await store.listForUser(created.userUuid);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.sessionKeyId).toBe(store.keyIdFor(created.sessionId));
    expect(listed[0]?.userAgent).toBe('Integration Browser');

    const rotations = await Promise.all(
      Array.from(
        { length: 8 },
        async (): Promise<Awaited<ReturnType<typeof store.rotateRole>>> =>
          await store.rotateRole(created.sessionId, 'admin'),
      ),
    );
    const winners = rotations.filter((session): boolean => session !== undefined);
    expect(winners).toHaveLength(1);
    await expect(store.read(created.sessionId)).resolves.toBeUndefined();

    const rotated = winners[0];
    if (rotated === undefined) {
      throw new Error('Expected one developer session rotation winner');
    }
    expect(rotated.role).toBe('admin');

    // Rotation moves the index entry from the old key to the rotated one.
    const relisted = await store.listForUser(created.userUuid);
    expect(relisted.map((session): string => session.sessionKeyId)).toEqual([
      store.keyIdFor(rotated.sessionId),
    ]);

    // Revocation by key ID removes the session and prunes its index entry.
    await store.revokeByKeyId(store.keyIdFor(rotated.sessionId));
    await expect(store.read(rotated.sessionId)).resolves.toBeUndefined();
    await expect(store.listForUser(created.userUuid)).resolves.toEqual([]);
  });

  describe('session limit per player', (): void => {
    // Each test has its own keys, so it can count every one of them.
    const prefixes = (): { readonly index: string; readonly session: string } => {
      const scope = `${keyPrefix}:${randomUUID()}`;
      return { index: `${scope}:index`, session: `${scope}:session` };
    };
    const newSession = (userUuid: string): Parameters<RedisDeveloperSessionStore['create']>[0] => ({
      ipReference: 'ip_test',
      role: 'developer',
      userAgent: 'Test',
      userUuid,
    });

    afterEach((): void => {
      vi.restoreAllMocks();
    });

    /** One second passes between two sessions, so their order is certain. */
    function advanceClock(): void {
      let now = Date.now() - 60_000;
      vi.spyOn(Date, 'now').mockImplementation((): number => (now += 1_000));
    }

    /** Writes sessions the way a version without the limit left them behind, oldest first. */
    async function seedUnlimited(
      client: Redis,
      keys: { readonly index: string; readonly session: string },
      userUuid: string,
      count: number,
    ): Promise<string[]> {
      const pipeline = client.pipeline();
      const keyIds = Array.from({ length: count }, (_value, index): string => {
        const keyId = createHash('sha256').update(`${userUuid}:${index.toString()}`).digest('hex');
        const issuedAtMilliseconds = Date.now() - (count - index) * 1_000;
        pipeline.set(
          `${keys.session}:${keyId}`,
          JSON.stringify({ ...newSession(userUuid), issuedAtMilliseconds }),
          'EX',
          300,
        );
        pipeline.sadd(`${keys.index}:${userUuid}`, keyId);
        return keyId;
      });
      await pipeline.exec();
      return keyIds;
    }

    /** Passes calls on and notes how many sessions each script removed. */
    function countRemovals(
      client: Redis,
      indexKey: string,
    ): { readonly redis: Redis; readonly removals: number[] } {
      const removals: number[] = [];
      const redis = new Proxy(client, {
        get: (target, property): unknown =>
          property === 'eval'
            ? async (script: string, keyCount: number, ...args: string[]): Promise<unknown> => {
                const before = await target.scard(indexKey);
                const result: unknown = await target.eval(script, keyCount, ...args);
                removals.push(before - (await target.scard(indexKey)));
                return result;
              }
            : Reflect.get(target, property),
      });
      return { redis, removals };
    }

    it('drops the oldest session for a new one', async (): Promise<void> => {
      const client = requireRedis(redis);
      const keys = prefixes();
      const store = new RedisDeveloperSessionStore(client, keys.session, keys.index);
      const userUuid = randomUUID();
      const other = await store.create(newSession(randomUUID()));
      advanceClock();

      const created: string[] = [];
      for (let index = 0; index < MAX_SESSIONS_PER_PLAYER + 3; index += 1) {
        created.push((await store.create(newSession(userUuid))).sessionId);
      }

      const alive = await Promise.all(
        created.map(async (sessionId) => (await store.read(sessionId)) !== undefined),
      );
      expect(alive).toEqual(created.map((_sessionId, index): boolean => index >= 3));
      const listed = await store.listForUser(userUuid);
      expect(listed.map((session) => session.sessionKeyId).sort()).toEqual(
        created
          .slice(3)
          .map((sessionId) => store.keyIdFor(sessionId))
          .sort(),
      );
      await expect(store.read(other.sessionId)).resolves.toBeDefined();
    });

    it('holds for sign-ins at the same moment', async (): Promise<void> => {
      const client = requireRedis(redis);
      const keys = prefixes();
      const store = new RedisDeveloperSessionStore(client, keys.session, keys.index);
      const userUuid = randomUUID();

      await Promise.all(
        Array.from({ length: 80 }, async () => await store.create(newSession(userUuid))),
      );

      expect(await client.keys(`${keys.session}:*`)).toHaveLength(MAX_SESSIONS_PER_PLAYER);
      expect(await client.scard(`${keys.index}:${userUuid}`)).toBe(MAX_SESSIONS_PER_PLAYER);
    });

    it('does not count sessions that already ended', async (): Promise<void> => {
      const client = requireRedis(redis);
      const keys = prefixes();
      const store = new RedisDeveloperSessionStore(client, keys.session, keys.index);
      const userUuid = randomUUID();
      const create = async (): Promise<string> =>
        (await store.create(newSession(userUuid))).sessionId;
      const kept = await create();
      const ended = await Promise.all(Array.from({ length: MAX_SESSIONS_PER_PLAYER - 1 }, create));
      await client.del(...ended.map((id) => `${keys.session}:${store.keyIdFor(id)}`));

      await Promise.all(Array.from({ length: MAX_SESSIONS_PER_PLAYER - 1 }, create));

      await expect(store.read(kept)).resolves.toBeDefined();
      await expect(store.listForUser(userUuid)).resolves.toHaveLength(MAX_SESSIONS_PER_PLAYER);
    });

    it('reduces an index from before the limit to the newest sessions, in small steps', async (): Promise<void> => {
      const client = requireRedis(redis);
      const keys = prefixes();
      const userUuid = randomUUID();
      const keyIds = await seedUnlimited(client, keys, userUuid, 1_500);
      const { redis: counted, removals } = countRemovals(client, `${keys.index}:${userUuid}`);
      const store = new RedisDeveloperSessionStore(counted, keys.session, keys.index);

      const listed = await store.listForUser(userUuid);

      expect(listed.map((session) => session.sessionKeyId).sort()).toEqual(
        keyIds.slice(-MAX_SESSIONS_PER_PLAYER).sort(),
      );
      expect(removals.length).toBeGreaterThan(10);
      expect(Math.max(...removals)).toBeLessThanOrEqual(100);
      expect(await client.keys(`${keys.session}:*`)).toHaveLength(MAX_SESSIONS_PER_PLAYER);
    });

    it('lists every live session of an index that holds mostly ended ones', async (): Promise<void> => {
      const client = requireRedis(redis);
      const keys = prefixes();
      const userUuid = randomUUID();
      const keyIds = await seedUnlimited(client, keys, userUuid, 130);
      const [live = '', ...ended] = keyIds;
      await client.del(...ended.map((keyId) => `${keys.session}:${keyId}`));
      const store = new RedisDeveloperSessionStore(client, keys.session, keys.index);

      const listed = await store.listForUser(userUuid);

      expect(listed.map((session) => session.sessionKeyId)).toEqual([live]);
    });

    it('ends every session of one player in small steps', async (): Promise<void> => {
      const client = requireRedis(redis);
      const keys = prefixes();
      const userUuid = randomUUID();
      const otherUuid = randomUUID();
      await seedUnlimited(client, keys, userUuid, 1_000);
      const [otherKeyId = ''] = await seedUnlimited(client, keys, otherUuid, 1);
      const { redis: counted, removals } = countRemovals(client, `${keys.index}:${userUuid}`);

      await new RedisDeveloperSessionStore(counted, keys.session, keys.index).revokeAllForUser(
        userUuid,
      );

      expect(await client.keys(`${keys.session}:*`)).toEqual([`${keys.session}:${otherKeyId}`]);
      expect(await client.exists(`${keys.index}:${userUuid}`)).toBe(0);
      expect(Math.max(...removals)).toBeLessThanOrEqual(100);
    });
  });
});

function requireRedis(redis: Redis | null): Redis {
  if (redis === null) {
    throw new Error('Redis integration client is not initialized');
  }
  return redis;
}

function requireRedisUrl(): string {
  const value = process.env['TEST_REDIS_URL'];
  if (value === undefined) {
    throw new Error('TEST_REDIS_URL is required for Redis developer-session integration tests');
  }
  return value;
}
