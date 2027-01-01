import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import type { FastifyRequest } from 'fastify';

export const CONSOLE_SOURCE_HEADER = 'x-craftlogin-console-source';

// The console and the account page exchange their codes over loopback, inside this process,
// so a key that never leaves memory is enough to tell these requests from forged headers.
const processKey = randomBytes(32);

export function signConsoleSource(address: string): string {
  return `${address} ${signature(address)}`;
}

/**
 * The address to charge for a request. First-party exchanges arrive from 127.0.0.1;
 * charging that address would let one visitor use up everybody's sign-in budget.
 */
export function chargedAddress(request: Pick<FastifyRequest, 'headers' | 'ip'>): string {
  const header = request.headers[CONSOLE_SOURCE_HEADER];
  if (typeof header !== 'string') {
    return request.ip;
  }
  const [address, candidate, extra] = header.split(' ');
  if (address === undefined || candidate === undefined || extra !== undefined) {
    return request.ip;
  }
  const expected = Buffer.from(signature(address), 'utf8');
  const actual = Buffer.from(candidate, 'utf8');
  return expected.length === actual.length && timingSafeEqual(expected, actual)
    ? address
    : request.ip;
}

function signature(address: string): string {
  return createHmac('sha256', processKey).update(address, 'utf8').digest('base64url');
}
