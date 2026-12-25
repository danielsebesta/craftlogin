import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

export const CONSOLE_OAUTH_COOKIE = '__Secure-craftlogin_console_oauth';
export const ACCOUNT_OAUTH_COOKIE = '__Secure-craftlogin_account_oauth';
export const DEVELOPER_SESSION_COOKIE = '__Host-craftlogin_developer_session';

export interface OAuthTransaction {
  readonly state: string;
  readonly verifier: string;
}

const BASE_COOKIE_OPTIONS: CookieSerializeOptions = {
  httpOnly: true,
  priority: 'high',
  sameSite: 'lax',
  secure: true,
  signed: true,
};

export function readSignedCookie(request: FastifyRequest, name: string): string | undefined {
  const cookie = request.cookies[name];
  if (cookie === undefined) {
    return undefined;
  }
  const result = request.unsignCookie(cookie);
  return result.valid ? result.value : undefined;
}

// A sign-in page stays open for 10 minutes, so the transaction has to live a little longer.
const TRANSACTION_MAX_AGE_SECONDS = 15 * 60;

const transactionSchema = z.object({ state: z.string(), verifier: z.string() });

interface TransactionCookie {
  readonly name: string;
  readonly path: string;
}

// Each first-party client has its own cookie on its own path, so two sign-ins that run at
// the same time cannot overwrite each other or answer the other one's callback.
const CONSOLE_TRANSACTION: TransactionCookie = { name: CONSOLE_OAUTH_COOKIE, path: '/developers' };
const ACCOUNT_TRANSACTION: TransactionCookie = { name: ACCOUNT_OAUTH_COOKIE, path: '/account' };

export function setConsoleOAuthCookie(reply: FastifyReply, transaction: OAuthTransaction): void {
  setTransactionCookie(reply, CONSOLE_TRANSACTION, transaction);
}

export function readConsoleOAuthCookie(request: FastifyRequest): OAuthTransaction | undefined {
  return readTransactionCookie(request, CONSOLE_TRANSACTION);
}

export function clearConsoleOAuthCookie(reply: FastifyReply): void {
  clearTransactionCookie(reply, CONSOLE_TRANSACTION);
}

export function setAccountOAuthCookie(reply: FastifyReply, transaction: OAuthTransaction): void {
  setTransactionCookie(reply, ACCOUNT_TRANSACTION, transaction);
}

export function readAccountOAuthCookie(request: FastifyRequest): OAuthTransaction | undefined {
  return readTransactionCookie(request, ACCOUNT_TRANSACTION);
}

export function clearAccountOAuthCookie(reply: FastifyReply): void {
  clearTransactionCookie(reply, ACCOUNT_TRANSACTION);
}

function setTransactionCookie(
  reply: FastifyReply,
  cookie: TransactionCookie,
  transaction: OAuthTransaction,
): void {
  void reply.setCookie(cookie.name, JSON.stringify(transaction), {
    ...BASE_COOKIE_OPTIONS,
    maxAge: TRANSACTION_MAX_AGE_SECONDS,
    path: cookie.path,
  });
}

function readTransactionCookie(
  request: FastifyRequest,
  cookie: TransactionCookie,
): OAuthTransaction | undefined {
  const raw = readSignedCookie(request, cookie.name);
  if (raw === undefined) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const result = transactionSchema.safeParse(parsed);
  return result.success ? result.data : undefined;
}

function clearTransactionCookie(reply: FastifyReply, cookie: TransactionCookie): void {
  void reply.clearCookie(cookie.name, {
    httpOnly: true,
    path: cookie.path,
    sameSite: 'lax',
    secure: true,
  });
}

export function setDeveloperSessionCookie(
  reply: FastifyReply,
  sessionId: string,
  maxAge: number,
): void {
  void reply.setCookie(DEVELOPER_SESSION_COOKIE, sessionId, {
    ...BASE_COOKIE_OPTIONS,
    maxAge,
    path: '/',
  });
}

export function clearDeveloperSessionCookie(reply: FastifyReply): void {
  void reply.clearCookie(DEVELOPER_SESSION_COOKIE, {
    httpOnly: true,
    path: '/',
    sameSite: 'lax',
    secure: true,
  });
}
