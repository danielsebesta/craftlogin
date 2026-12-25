import { randomUUID } from 'node:crypto';

import cookie from '@fastify/cookie';
import formBody from '@fastify/formbody';
import Fastify, { type FastifyInstance, type InjectOptions } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { registerAccountRoutes } from '../../src/api/account-routes.js';
import {
  accountDeleteToken,
  OIDC_SESSION_COOKIE,
  OIDC_SESSION_SIGNATURE_COOKIE,
  signSessionCookieValue,
} from '../../src/api/account-session.js';
import { PrismaAppRegistrar } from '../../src/api/app-registration.js';
import { PrismaCurrentUserLookup } from '../../src/api/current-user.js';
import { registerErrorHandling } from '../../src/api/errors.js';
import { registerSharedSchemas } from '../../src/api/schemas.js';
import {
  ACCOUNT_CLIENT_ID,
  ACCOUNT_CLIENT_NAME,
  ensureAccountClient,
  FIRST_PARTY_CLIENT_IDS,
} from '../../src/developers/console-client.js';
import { PrismaDeveloperAccessRepository } from '../../src/developers/developer-repository.js';
import { createDatabaseClient } from '../../src/infrastructure/database.js';
import { english } from '../../src/locales/en.js';
import { MINECRAFT_ONLINE_MODE_ACR } from '../../src/oauth/constants.js';
import { PostgresClientAdapter } from '../../src/oauth/postgres-oidc-adapters.js';
import { RedisOidcAdapter } from '../../src/oauth/redis-oidc-adapter.js';
import { requireDisposableDatabaseUrl } from './disposable-database.js';

const databaseUrl = requireDisposableDatabaseUrl();
const cookieKeys = ['a'.repeat(32), 'b'.repeat(32)];
const signingKey = cookieKeys[0] ?? '';
const issuer = 'https://craftlogin.com';

/** Just enough Redis for session records: writes, reads and removals of single keys. */
class SessionRedis {
  private readonly entries = new Map<string, string>();

  public eval(script: unknown, _keyCount: unknown, ...args: unknown[]): Promise<number> {
    const [key, value] = args.map(String);
    if (key !== undefined) {
      if (value !== undefined && String(script).includes("redis.call('SET'")) {
        this.entries.set(key, value);
      } else {
        this.entries.delete(key);
      }
    }
    return Promise.resolve(1);
  }

  public get(key: unknown): Promise<string | null> {
    return Promise.resolve(this.entries.get(String(key)) ?? null);
  }
}

interface Browser {
  readonly cookies: Record<string, string>;
  readonly deleteToken: string;
}

function deleteForm({ cookies, deleteToken }: Browser): InjectOptions {
  return {
    cookies,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    method: 'POST',
    payload: `token=${deleteToken}`,
    url: '/account/delete',
  };
}

// A test that times out keeps running and would change the rows the next one counts.
describe('PostgreSQL account management', { timeout: 60_000 }, (): void => {
  const database = createDatabaseClient(databaseUrl, 10);
  const access = new PrismaDeveloperAccessRepository(database);
  const clients = new PostgresClientAdapter(database);
  const redis = new SessionRedis();
  const sessions = new RedisOidcAdapter('Session', redis);
  const endedConsoleSessions: string[] = [];
  const players: string[] = [];
  const clientIds: string[] = [ACCOUNT_CLIENT_ID];
  let server: FastifyInstance;

  beforeAll(async (): Promise<void> => {
    await database.$connect();
    server = Fastify();
    await server.register(cookie, { secret: cookieKeys });
    await server.register(formBody);
    registerSharedSchemas(server);
    registerErrorHandling(server);
    registerAccountRoutes(server, {
      cookieKeys,
      database,
      developers: access,
      developerSessions: {
        revokeAll: (uuid): Promise<void> => {
          endedConsoleSessions.push(uuid);
          return Promise.resolve();
        },
      },
      httpPort: 3000,
      issuer,
      logger: server.log,
      redis,
      users: new PrismaCurrentUserLookup(database),
    });
    await server.ready();
  });

  afterAll(async (): Promise<void> => {
    await server.close();
    await database.app.deleteMany({ where: { clientId: { in: clientIds } } });
    await database.developer.deleteMany({ where: { uuid: { in: players } } });
    await database.user.deleteMany({ where: { uuid: { in: players } } });
    await database.$disconnect();
  });

  async function player(): Promise<string> {
    const uuid = randomUUID();
    players.push(uuid);
    await database.user.create({ data: { lastVerifiedAt: new Date(), username: 'Player', uuid } });
    return uuid;
  }

  async function application(ownerUuid: string, verifiedAt: Date | null): Promise<string> {
    const clientId = `account-test-${randomUUID()}`;
    clientIds.push(clientId);
    await database.app.create({
      data: {
        clientId,
        name: 'Owned app',
        ownerUuid,
        redirectUris: ['https://owned.example/callback'],
        verifiedAt,
      },
    });
    return clientId;
  }

  /** Stores a provider session as the account page finds it and returns what the browser sends. */
  async function signIn(accountId: string): Promise<Browser> {
    const jti = randomUUID();
    await sessions.upsert(
      jti,
      {
        accountId,
        acr: MINECRAFT_ONLINE_MODE_ACR,
        iat: Math.floor(Date.now() / 1_000) - 60,
        kind: 'Session',
      },
      3_600,
    );
    return {
      cookies: {
        [OIDC_SESSION_COOKIE]: jti,
        [OIDC_SESSION_SIGNATURE_COOKIE]: signSessionCookieValue(jti, signingKey),
      },
      deleteToken: accountDeleteToken(signingKey, jti),
    };
  }

  async function grant(userUuid: string, clientId: string): Promise<void> {
    await database.oidcGrant.create({
      data: {
        adapterPayload: { iat: 1_798_000_000, openid: { scope: 'openid' } },
        clientId,
        expiresAt: new Date(Date.now() + 3_600_000),
        grantIdHash: randomUUID(),
        userUuid,
      },
    });
  }

  it('seeds one account client for services that start together', async (): Promise<void> => {
    await database.app.deleteMany({ where: { clientId: ACCOUNT_CLIENT_ID } });

    await Promise.all(
      Array.from({ length: 4 }, async (): Promise<void> => {
        await ensureAccountClient(database, issuer);
      }),
    );
    // A later boot repairs what sign-in depends on.
    await database.app.update({
      data: { name: 'Changed', redirectUris: ['https://old.example/cb'], verifiedAt: null },
      where: { clientId: ACCOUNT_CLIENT_ID },
    });
    await ensureAccountClient(database, issuer);

    const stored = await database.app.findMany({ where: { clientId: ACCOUNT_CLIENT_ID } });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      clientSecretHash: null,
      name: ACCOUNT_CLIENT_NAME,
      ownerUuid: null,
      redirectUris: [`${issuer}/account/callback`],
      skinVerificationEnabled: false,
    });
    expect(stored[0]?.verifiedAt).toBeInstanceOf(Date);
    await expect(clients.find(ACCOUNT_CLIENT_ID)).resolves.toMatchObject({
      client_id: ACCOUNT_CLIENT_ID,
      token_endpoint_auth_method: 'none',
    });
  });

  it('never gives a registered application a first-party client ID', async (): Promise<void> => {
    const registeredId = /^cl_[A-Za-z0-9_-]{32}$/u;
    const uuid = await player();
    await access.ensure(uuid);

    const app = await new PrismaAppRegistrar(database).register(
      { clientType: 'public', name: 'Any app', redirectUris: ['https://any.example/callback'] },
      uuid,
    );

    clientIds.push(app.clientId);
    expect(app.clientId).toMatch(registeredId);
    for (const clientId of FIRST_PARTY_CLIENT_IDS) {
      expect(clientId).not.toMatch(registeredId);
    }
  });

  it('lists connected applications without its own sign-in client', async (): Promise<void> => {
    const uuid = await player();
    await ensureAccountClient(database, issuer);
    const clientId = `account-test-${randomUUID()}`;
    clientIds.push(clientId);
    await database.app.create({
      data: { clientId, name: 'Connected map', redirectUris: ['https://map.example/callback'] },
    });
    await Promise.all([grant(uuid, clientId), grant(uuid, ACCOUNT_CLIENT_ID)]);

    const page = await server.inject({
      cookies: (await signIn(uuid)).cookies,
      method: 'GET',
      url: '/account',
    });

    expect(page.body).toContain('Connected map');
    expect(page.body).not.toContain(ACCOUNT_CLIENT_NAME);
  });

  it('lets a blocked developer see and delete the account but keeps the block', async (): Promise<void> => {
    const uuid = await player();
    await access.ensure(uuid);
    await access.block(uuid);
    await ensureAccountClient(database, issuer);
    await grant(uuid, ACCOUNT_CLIENT_ID);
    const { cookies, deleteToken } = await signIn(uuid);

    const page = await server.inject({ cookies, method: 'GET', url: '/account' });
    const confirmation = await server.inject({ cookies, method: 'GET', url: '/account/delete' });
    expect(page.body).toContain(uuid);
    expect(confirmation.body).toContain(deleteToken);
    expect(await database.user.count({ where: { uuid } })).toBe(1);

    const deleted = await server.inject(deleteForm({ cookies, deleteToken }));

    expect(deleted.headers.location).toBe('/account?deleted=1');
    expect(await database.user.count({ where: { uuid } })).toBe(0);
    expect(await database.oidcGrant.count({ where: { userUuid: uuid } })).toBe(0);
    const developer = await database.developer.findUnique({ where: { uuid } });
    expect(developer?.blockedAt).toBeInstanceOf(Date);
    expect(confirmation.body).toContain(english.account.deletePage.consequences.retained.blocked);
    expect(endedConsoleSessions).toContain(uuid);
    // The cookie of the deleted account opens nothing any more.
    const after = await server.inject({ cookies, method: 'GET', url: '/account' });
    expect(after.body).toContain(english.account.signIn.heading);
  });

  it('deletes the applications nobody reviewed and says so before', async (): Promise<void> => {
    const uuid = await player();
    await access.ensure(uuid);
    const [plain, reviewed] = [
      await application(uuid, null),
      await application(uuid, new Date('2026-12-01T00:00:00Z')),
    ];
    const browser = await signIn(uuid);

    const page = await server.inject({
      cookies: browser.cookies,
      method: 'GET',
      url: '/account/delete',
    });
    expect(page.body).toContain(
      'Applications you created are deleted. Verified ones keep running without an owner. ' +
        '1 application will be deleted. 1 verified application will keep running.',
    );
    await server.inject(deleteForm(browser));

    await expect(clients.find(plain)).resolves.toBeUndefined();
    await expect(clients.find(reviewed)).resolves.toBeDefined();
    // The next account of the same player starts without them.
    await database.user.create({ data: { lastVerifiedAt: new Date(), username: 'Player', uuid } });
    await access.ensure(uuid);
    expect(await database.app.count({ where: { ownerUuid: uuid } })).toBe(0);
  });

  it('leaves everything as it was when the database fails, and works when repeated', async (): Promise<void> => {
    const uuid = await player();
    await access.ensure(uuid);
    const clientId = await application(uuid, null);
    await grant(uuid, clientId);
    const browser = await signIn(uuid);
    await database.$executeRaw`
      CREATE FUNCTION "refuse_app_deletion"() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'refused by postgres'; END $$
    `;
    try {
      await database.$executeRaw`
        CREATE TRIGGER "refuse_app_deletion" BEFORE DELETE ON "App"
        FOR EACH ROW EXECUTE FUNCTION "refuse_app_deletion"()
      `;
      const failed = await server.inject(deleteForm(browser));

      expect(failed.statusCode).toBe(500);
      expect(failed.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(failed.body).toContain(english.account.deletionFailed.heading);
      expect(failed.body).not.toContain('refused by postgres');
    } finally {
      await database.$executeRaw`DROP FUNCTION "refuse_app_deletion"() CASCADE`;
    }
    await expect(access.find(uuid)).resolves.toMatchObject({ role: 'developer' });
    expect(await database.oidcGrant.count({ where: { revokedAt: null, userUuid: uuid } })).toBe(1);
    const page = await server.inject({ cookies: browser.cookies, method: 'GET', url: '/account' });
    expect(page.body).toContain('Owned app');

    const repeated = await server.inject(deleteForm(browser));
    expect(repeated.headers.location).toBe('/account?deleted=1');
    expect(await database.user.count({ where: { uuid } })).toBe(0);
    await expect(clients.find(clientId)).resolves.toBeUndefined();
  });

  it('deletes once and answers calmly when the form is sent several times', async (): Promise<void> => {
    const uuid = await player();
    await access.ensure(uuid);
    const { cookies, deleteToken } = await signIn(uuid);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => server.inject(deleteForm({ cookies, deleteToken }))),
    );

    // The browser shows the last answer, so every one of them has to report the deletion.
    responses.push(await server.inject(deleteForm({ cookies, deleteToken })));
    for (const response of responses) {
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe('/account?deleted=1');
    }
    expect(await database.user.count({ where: { uuid } })).toBe(0);
    expect(await database.developer.count({ where: { uuid } })).toBe(0);
  });
});
