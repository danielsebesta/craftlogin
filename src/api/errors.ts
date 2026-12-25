import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { english } from '../locales/en.js';
import { getErrorKind } from '../logging/error-kind.js';
import {
  OAuthInteractionExpiredError,
  OAuthInteractionStateError,
} from '../oauth/interaction-gateway.js';
import { VerificationStateError } from '../verification/redis-verification-store.js';
import { SkinVerificationStateError } from '../verification/redis-skin-verification-store.js';
import { renderErrorPage, type ErrorPageInput } from './error-page.js';
import { PAGE_CONTENT_SECURITY_POLICY } from './page-csp.js';
import { applyBaselineSecurityHeaders } from './security-headers.js';

export type ApiErrorCode =
  | 'app_limit_reached'
  | 'bad_request'
  | 'developer_unauthorized'
  | 'interaction_expired'
  | 'interaction_invalid'
  | 'insufficient_scope'
  | 'internal_error'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'service_unavailable'
  | 'unauthorized';

export class ApiError extends Error {
  public override readonly name = 'ApiError';

  public constructor(
    public readonly statusCode: number,
    public readonly code: ApiErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export function registerErrorHandling(server: FastifyInstance): void {
  server.setNotFoundHandler(async (request, reply): Promise<void> => {
    await sendError(request, reply, 404, 'not_found', english.api.errors.notFound);
  });

  server.setErrorHandler(
    async (error: Error, request: FastifyRequest, reply: FastifyReply): Promise<void> => {
      if (error instanceof ApiError) {
        await sendError(request, reply, error.statusCode, error.code, error.message);
        return;
      }

      if (isValidationError(error)) {
        await sendError(request, reply, 400, 'bad_request', english.api.errors.badRequest);
        return;
      }

      const clientErrorStatus = getClientErrorStatus(error);
      if (clientErrorStatus !== undefined) {
        await sendError(
          request,
          reply,
          clientErrorStatus,
          'bad_request',
          english.api.errors.badRequest,
        );
        return;
      }

      if (error instanceof OAuthInteractionExpiredError) {
        await sendError(
          request,
          reply,
          410,
          'interaction_expired',
          english.api.errors.interactionExpired,
        );
        return;
      }

      if (
        error instanceof OAuthInteractionStateError ||
        error instanceof VerificationStateError ||
        error instanceof SkinVerificationStateError
      ) {
        await sendError(
          request,
          reply,
          409,
          'interaction_invalid',
          english.api.errors.interactionInvalid,
        );
        return;
      }

      request.log.error(
        { errorKind: getErrorKind(error), requestId: request.id },
        'API request failed',
      );
      await sendError(request, reply, 500, 'internal_error', english.api.errors.internal);
    },
  );
}

/** Router failures happen before any hook runs, so the security headers are set here. */
export function sendFrameworkError(
  error: Error,
  _request: FastifyRequest,
  reply: FastifyReply,
): void {
  applyBaselineSecurityHeaders(reply.raw);
  const statusCode = getClientErrorStatus(error) ?? 500;
  void reply
    .status(statusCode)
    .headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    .send({
      error:
        statusCode === 500
          ? { code: 'internal_error', message: english.api.errors.internal }
          : { code: 'bad_request', message: english.api.errors.badRequest },
    });
}

function isValidationError(error: Error): boolean {
  return error instanceof z.ZodError || 'validation' in error;
}

function getClientErrorStatus(error: Error): number | undefined {
  if (!('statusCode' in error)) {
    return undefined;
  }
  const statusCode = error.statusCode;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500
    ? statusCode
    : undefined;
}

// Programs call these addresses, whatever they send as `Accept`.
const MACHINE_ROUTE = /^\/(?:\.well-known|api|health|oauth2)(?:[/?]|$)/u;
// The addresses below /oauth2 that a player's browser opens itself.
const BROWSER_OAUTH_ROUTE =
  /^\/oauth2\/(?:authorize(?:\/[^/?]+)?|logout(?:\/(?:confirm|success))?)(?:\?|$)/u;

/** A browser asks for a page. A script that can read the JSON error names that type as well. */
function expectsPage(request: FastifyRequest): boolean {
  const accepted = request.headers.accept?.toLowerCase() ?? '';
  // The route wins over the raw address, which may spell it with percent escapes.
  const route = request.routeOptions.url ?? request.url;
  return (
    accepted.includes('text/html') &&
    !accepted.includes('application/json') &&
    (BROWSER_OAUTH_ROUTE.test(route) || !MACHINE_ROUTE.test(route))
  );
}

export const ERROR_PAGE_HEADERS = {
  'content-security-policy': PAGE_CONTENT_SECURITY_POLICY,
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
} as const;

/** The page for a browser on a page address. Undefined means that the caller gets JSON. */
export function errorPageFor(
  request: FastifyRequest,
  error: Pick<ErrorPageInput, 'message' | 'retryAfterSeconds' | 'statusCode'>,
): string | undefined {
  const [path = '/'] = request.url.split('?');
  return expectsPage(request) ? renderErrorPage({ ...error, path }) : undefined;
}

async function sendError(
  request: FastifyRequest,
  reply: FastifyReply,
  statusCode: number,
  code: ApiErrorCode,
  message: string,
): Promise<void> {
  void reply.header('cache-control', 'no-store');
  const retryAfterSeconds = Number(reply.getHeader('retry-after'));
  const page = errorPageFor(request, {
    message,
    ...(Number.isNaN(retryAfterSeconds) ? {} : { retryAfterSeconds }),
    statusCode,
  });
  if (page !== undefined) {
    await reply
      .status(statusCode)
      .headers(ERROR_PAGE_HEADERS)
      .type('text/html; charset=utf-8')
      .send(page);
    return;
  }
  if (statusCode === 401 && code === 'unauthorized') {
    void reply.header('www-authenticate', 'Bearer');
  } else if (statusCode === 403 && code === 'insufficient_scope') {
    void reply.header('www-authenticate', 'Bearer error="insufficient_scope", scope="profile"');
  }
  await reply.status(statusCode).send({ error: { code, message } });
}
