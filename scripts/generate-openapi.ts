import { readFile, writeFile } from 'node:fs/promises';

import { createApiServer } from '../src/api/server.js';

const outputUrl = new URL('../openapi.yaml', import.meta.url);
const unavailable = (): never => {
  throw new Error('Documentation-only dependency was called');
};

async function generate(): Promise<void> {
  const server = await createApiServer({
    icons: { findIcon: unavailable },
    accessTokens: { authenticate: unavailable },
    appManager: {
      countOwned: unavailable,
      countPendingReview: unavailable,
      decideVerification: unavailable,
      find: unavailable,
      list: unavailable,
      listAll: unavailable,
      listPendingReview: unavailable,
      listSummaries: unavailable,
      remove: unavailable,
      removeIcon: unavailable,
      resetSecret: unavailable,
      setIcon: unavailable,
      setSkinVerification: unavailable,
      requestVerification: unavailable,
      updateRedirectUris: unavailable,
    },
    apps: { register: unavailable },
    clients: {
      findClient: unavailable,
      findClientOwnerUuid: unavailable,
      isAllowedOrigin: unavailable,
    },
    cookieKeys: [
      'documentation-cookie-key-a'.padEnd(48, 'a'),
      'documentation-cookie-key-b'.padEnd(48, 'b'),
    ],
    database: {
      oidcGrant: { updateMany: unavailable, findMany: unavailable },
    },
    developerAuthentication: {
      authenticate: unavailable,
      logout: unavailable,
      require: unavailable,
      requireAdministrator: unavailable,
      requireCsrf: unavailable,
    },
    consoleClient: { clientId: 'cl_openapi-test-console' },
    developerSessions: {
      create: unavailable,
      list: (): Promise<never[]> => Promise.resolve([]),
      revokeAll: (): Promise<void> => Promise.resolve(),
      revokeByKeyId: (): Promise<boolean> => Promise.resolve(false),
    },
    developers: {
      block: unavailable,
      deleteAccount: unavailable,
      ensure: unavailable,
      find: unavailable,
      grant: unavailable,
      list: unavailable,
      previewAccountDeletion: unavailable,
      setRole: unavailable,
      setVerified: unavailable,
      unblock: unavailable,
    },
    httpPort: 3000,
    interactions: {
      abort: unavailable,
      complete: unavailable,
      prepareMicrosoft: unavailable,
      resetVerification: unavailable,
      start: unavailable,
      status: unavailable,
    },
    issuer: 'https://craftlogin.com',
    minecraftBaseDomain: 'craftlogin.com',
    microsoftOAuth: {
      clientId: '7f143b3d-bf80-4896-86ee-bd902f90ca63',
    },
    microsoftVerification: { createAuthorizationUrl: unavailable, verify: unavailable },
    minecraft: {
      avatars: {
        findAvailableCapes: unavailable,
        findCape: unavailable,
        findProcessedSkin: unavailable,
        findRawSkin: unavailable,
        render: unavailable,
      },
      players: { findProfileById: unavailable, findProfileByName: unavailable },
      skins: { fetchSkin: unavailable },
    },
    nodeEnvironment: 'production',
    oidcHandler: unavailable,
    readiness: { check: unavailable },
    redis: { eval: unavailable, get: unavailable },
    users: { findCurrentUser: unavailable, findStoredUsernames: unavailable },
  });

  try {
    await server.ready();
    const generated = `${server.swagger({ yaml: true }).trimEnd()}\n`;
    if (process.argv.includes('--check')) {
      const committed = await readFile(outputUrl, 'utf8').catch((): string => '');
      if (committed !== generated) {
        throw new Error('openapi.yaml is out of date; run npm run openapi:generate');
      }
      return;
    }
    await writeFile(outputUrl, generated, 'utf8');
  } finally {
    await server.close();
  }
}

void generate().catch((error: unknown): void => {
  const kind = error instanceof Error ? error.message : typeof error;
  process.stderr.write(`OpenAPI generation failed: ${kind}\n`);
  process.exitCode = 1;
});
