import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import {
  containsWebAddress,
  readsAsFirstPartyName,
  readsAsServiceName,
  usesPlainCharacters,
} from '../developers/app-name.js';
import { developerUuidSchema, type DeveloperRole } from '../developers/developer-repository.js';
import {
  DeveloperRole as PrismaDeveloperRole,
  Prisma,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { english } from '../locales/en.js';
import { generateClientSecret, hashClientSecret } from '../oauth/client-secret.js';
import { redirectUriListSchema } from '../oauth/redirect-uri.js';

const MAX_CLIENT_ID_ATTEMPTS = 4;
/** Administrators are exempt. */
export const MAX_APPS_PER_DEVELOPER = 25;

const administratorRegistrationSchema = z
  .object({
    clientType: z.enum(['public', 'confidential']),
    name: z
      .string()
      .min(1)
      .max(100)
      .refine((value): boolean => value === value.trim(), 'App names cannot have outer whitespace')
      .refine(
        (value): boolean => !containsWebAddress(value),
        english.developer.app.nameWebAddressError,
      )
      .refine(usesPlainCharacters, english.developer.app.nameCharactersError)
      // First-party names are reserved so a registered app can't impersonate those clients.
      .refine(
        (value): boolean => !readsAsFirstPartyName(value),
        english.developer.app.nameReservedError,
      ),
    redirectUris: redirectUriListSchema,
  })
  .strict();
// Anyone can register an application, so only an administrator may use the service's own name.
const developerRegistrationSchema = administratorRegistrationSchema.refine(
  ({ name }): boolean => !readsAsServiceName(name),
  { message: english.developer.app.nameReservedError, path: ['name'] },
);

export type AppRegistrationInput = z.infer<typeof administratorRegistrationSchema>;

export interface RegisteredApp {
  readonly clientId: string;
  readonly clientSecret?: string;
  readonly clientType: 'confidential' | 'public';
  readonly createdAt: string;
  readonly id: string;
  readonly name: string;
  readonly redirectUris: readonly string[];
  /** Set when the application existed already, see `repeatsSince`. */
  readonly repeated?: true;
}

export interface AppRegistrar {
  /**
   * Throws a ZodError for invalid input, AppLimitError at the application cap and
   * DeveloperAccessEndedError when the owner was blocked or removed.
   *
   * With `repeatsSince`, an equal application that the owner created after this time answers
   * the request, so a form sent twice registers one. The browser shows only the last answer,
   * so that answer gets a new secret.
   */
  register(
    input: AppRegistrationInput,
    ownerUuid: string,
    repeatsSince?: Date,
  ): Promise<RegisteredApp>;
}

export class AppLimitError extends Error {
  public override readonly name = 'AppLimitError';
}

/** The owner was blocked or removed after the request was authenticated. */
export class DeveloperAccessEndedError extends Error {
  public override readonly name = 'DeveloperAccessEndedError';
}

export function parseAppRegistrationInput(
  input: unknown,
  ownerRole: DeveloperRole,
): AppRegistrationInput {
  return ownerRole === 'admin'
    ? administratorRegistrationSchema.parse(input)
    : developerRegistrationSchema.parse(input);
}

interface StoredApp {
  readonly clientId: string;
  readonly createdAt: Date;
  readonly id: string;
}

export class PrismaAppRegistrar implements AppRegistrar {
  public constructor(private readonly database: PrismaClient) {}

  public async register(
    input: AppRegistrationInput,
    ownerUuid: string,
    repeatsSince?: Date,
  ): Promise<RegisteredApp> {
    const owner = developerUuidSchema.parse(ownerUuid);
    // Hashing a secret is expensive, so a request that cannot succeed stops before it.
    await admitRegistration(this.database, input, owner, repeatsSince);
    const clientSecret = input.clientType === 'confidential' ? generateClientSecret() : undefined;
    const clientSecretHash =
      clientSecret === undefined ? null : await hashClientSecret(clientSecret);

    for (let attempt = 0; attempt < MAX_CLIENT_ID_ATTEMPTS; attempt += 1) {
      const clientId = `cl_${randomBytes(24).toString('base64url')}`;
      try {
        const stored = await this.store(input, { clientId, clientSecretHash }, owner, repeatsSince);
        return {
          clientId: stored.clientId,
          ...(clientSecret === undefined ? {} : { clientSecret }),
          clientType: input.clientType,
          createdAt: stored.createdAt.toISOString(),
          id: stored.id,
          name: input.name,
          redirectUris: input.redirectUris,
          ...(stored.clientId === clientId ? {} : { repeated: true }),
        };
      } catch (error: unknown) {
        if (!isClientIdCollision(error)) {
          throw error;
        }
      }
    }

    throw new Error('A unique OAuth client id could not be allocated');
  }

  private async store(
    input: AppRegistrationInput,
    credentials: { readonly clientId: string; readonly clientSecretHash: string | null },
    owner: string,
    repeatsSince: Date | undefined,
  ): Promise<StoredApp> {
    return await this.database.$transaction(
      async (transaction): Promise<StoredApp> => {
        // The lock makes concurrent registrations and a block wait for each other. Read
        // committed isolation then lets the check below see what the winner wrote.
        await transaction.$queryRaw`
          SELECT "uuid" FROM "Developer" WHERE "uuid" = ${owner}::uuid FOR UPDATE
        `;
        const repeated = await admitRegistration(transaction, input, owner, repeatsSince);
        if (repeated === undefined) {
          return await transaction.app.create({
            data: {
              ...credentials,
              name: input.name,
              ownerUuid: owner,
              redirectUris: input.redirectUris,
            },
            select: { clientId: true, createdAt: true, id: true },
          });
        }
        if (credentials.clientSecretHash !== null) {
          await transaction.app.update({
            data: { clientSecretHash: credentials.clientSecretHash },
            where: { id: repeated.id },
          });
        }
        return repeated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}

/** Throws unless a new application is allowed or an earlier one, which is returned, answers. */
async function admitRegistration(
  database: Prisma.TransactionClient,
  input: AppRegistrationInput,
  owner: string,
  repeatsSince: Date | undefined,
): Promise<StoredApp | undefined> {
  const developer = await database.developer.findUnique({
    select: { blockedAt: true, role: true },
    where: { uuid: owner },
  });
  if (developer?.blockedAt !== null) {
    throw new DeveloperAccessEndedError('The developer was blocked or removed');
  }
  // Before the limit, because the first submit may have taken the last place.
  const repeated =
    repeatsSince === undefined
      ? undefined
      : await findRepeatedApp(database, input, owner, repeatsSince);
  if (repeated !== undefined) {
    return repeated;
  }
  const role = developer.role === PrismaDeveloperRole.ADMIN ? 'admin' : 'developer';
  if (
    role !== 'admin' &&
    (await database.app.count({ where: { ownerUuid: owner } })) >= MAX_APPS_PER_DEVELOPER
  ) {
    throw new AppLimitError('The developer has reached the application limit');
  }
  parseAppRegistrationInput(input, role);
  return undefined;
}

/** Compares outside the query, because the input is not validated yet. */
async function findRepeatedApp(
  database: Prisma.TransactionClient,
  input: AppRegistrationInput,
  owner: string,
  since: Date,
): Promise<StoredApp | undefined> {
  const recent = await database.app.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      clientId: true,
      clientSecretHash: true,
      createdAt: true,
      id: true,
      name: true,
      redirectUris: true,
    },
    where: { createdAt: { gt: since }, ownerUuid: owner },
  });
  return recent.find(
    (app): boolean =>
      app.name === input.name &&
      (app.clientSecretHash === null) === (input.clientType === 'public') &&
      isDeepStrictEqual(app.redirectUris, input.redirectUris),
  );
}

function isClientIdCollision(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
