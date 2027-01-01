export const CONSOLE_CLIENT_NAME = 'Developer Console';
export const CONSOLE_CALLBACK_PATH = '/developers/callback';
// A fixed public id makes seeding an atomic upsert, and a user-registered app
// can never be adopted as the console by reusing the name.
export const CONSOLE_CLIENT_ID = 'cl_developer_console';
export const ACCOUNT_CLIENT_NAME = 'CraftLogin account';
const ACCOUNT_CALLBACK_PATH = '/account/callback';
/** Signs a player in to the account page, through the standard flow like the console. */
export const ACCOUNT_CLIENT_ID = 'cl_account';
/** Sign-in depends on these, so they are never editable and a block on their owner never stops them. */
export const FIRST_PARTY_CLIENT_IDS: readonly string[] = [CONSOLE_CLIENT_ID, ACCOUNT_CLIENT_ID];

export interface ConsoleOAuthClient {
  readonly clientId: string;
  readonly redirectUri: string;
}

export interface FirstPartyClientStore {
  readonly app: {
    upsert(options: {
      create: {
        clientId: string;
        clientSecretHash: null;
        name: string;
        ownerUuid: string | null;
        redirectUris: string[];
        verifiedAt: Date;
      };
      select: { clientId: true; id: true };
      update: { name: string; redirectUris: string[] };
      where: { clientId: string };
    }): Promise<{ clientId: string; id: string }>;
    updateMany(options: {
      data: { ownerUuid?: string; verifiedAt?: Date };
      where: { id: string; ownerUuid?: null; verifiedAt?: null };
    }): Promise<{ count: number }>;
  };
}

export function consoleCallbackUrl(issuer: string): string {
  return `${issuer}${CONSOLE_CALLBACK_PATH}`;
}

export function accountCallbackUrl(issuer: string): string {
  return `${issuer}${ACCOUNT_CALLBACK_PATH}`;
}

export async function ensureConsoleClient(
  database: FirstPartyClientStore,
  issuer: string,
  ownerUuid?: string,
): Promise<ConsoleOAuthClient> {
  const redirectUri = consoleCallbackUrl(issuer);
  const app = await seedFirstPartyClient(database, {
    clientId: CONSOLE_CLIENT_ID,
    name: CONSOLE_CLIENT_NAME,
    ownerUuid: ownerUuid ?? null,
    redirectUri,
  });
  // The configured owner adopts an unowned console client; an existing owner is
  // a deliberate operator choice and is not overwritten.
  if (ownerUuid !== undefined) {
    await database.app.updateMany({
      data: { ownerUuid },
      where: { id: app.id, ownerUuid: null },
    });
  }
  return { clientId: app.clientId, redirectUri };
}

/** Without an owner, because nobody manages this client and no player publishes it. */
export async function ensureAccountClient(
  database: FirstPartyClientStore,
  issuer: string,
): Promise<void> {
  await seedFirstPartyClient(database, {
    clientId: ACCOUNT_CLIENT_ID,
    name: ACCOUNT_CLIENT_NAME,
    ownerUuid: null,
    redirectUri: accountCallbackUrl(issuer),
  });
}

// Seeded so first-party sign-in never depends on manual registration. Seeding only
// repairs the callback URL and the first-party label; ownership stays
// operator-assigned.
async function seedFirstPartyClient(
  database: FirstPartyClientStore,
  client: {
    readonly clientId: string;
    readonly name: string;
    readonly ownerUuid: string | null;
    readonly redirectUri: string;
  },
): Promise<{ readonly clientId: string; readonly id: string }> {
  const app = await database.app.upsert({
    create: {
      clientId: client.clientId,
      clientSecretHash: null,
      name: client.name,
      ownerUuid: client.ownerUuid,
      redirectUris: [client.redirectUri],
      verifiedAt: new Date(),
    },
    select: { clientId: true, id: true },
    update: { name: client.name, redirectUris: [client.redirectUri] },
    where: { clientId: client.clientId },
  });
  // First-party means the verified label; the condition avoids rewriting an
  // unchanged timestamp.
  await database.app.updateMany({
    data: { verifiedAt: new Date() },
    where: { id: app.id, verifiedAt: null },
  });
  return app;
}
