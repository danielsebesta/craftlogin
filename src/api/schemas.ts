import type { FastifyInstance, FastifySchema } from 'fastify';

import { CONSOLE_CLIENT_ID } from '../developers/console-client.js';
import { english } from '../locales/en.js';

const operations = english.api.documentation.operations;
const appNameJsonSchema = {
  maxLength: 100,
  minLength: 1,
  pattern: '^(?!\\s)(?!.*\\s$)[^\\u0000-\\u001F\\u007F-\\u009F]+$',
  type: 'string',
};
const redirectUriJsonSchema = {
  format: 'uri',
  maxLength: 2_048,
  pattern: '^(?:https://|http://(?:localhost|127\\.0\\.0\\.1|\\[::1\\])(?::|/))',
  type: 'string',
};

export const ERROR_RESPONSE_SCHEMA_ID = 'craftlogin.error-response';
export const USER_RESPONSE_SCHEMA_ID = 'craftlogin.user-response';
export const APP_RESPONSE_SCHEMA_ID = 'craftlogin.app-response';
export const MANAGED_APP_RESPONSE_SCHEMA_ID = 'craftlogin.managed-app-response';
export const CAPES_RESPONSE_SCHEMA_ID = 'craftlogin.capes-response';

const errorResponseSchema = {
  $id: ERROR_RESPONSE_SCHEMA_ID,
  additionalProperties: false,
  properties: {
    error: {
      additionalProperties: false,
      properties: {
        code: { type: 'string' },
        message: { type: 'string' },
      },
      required: ['code', 'message'],
      type: 'object',
    },
  },
  required: ['error'],
  type: 'object',
};

const userResponseSchema = {
  $id: USER_RESPONSE_SCHEMA_ID,
  additionalProperties: false,
  properties: {
    username: { maxLength: 16, minLength: 1, type: 'string' },
    uuid: { format: 'uuid', type: 'string' },
  },
  required: ['uuid', 'username'],
  type: 'object',
};

// clientId lets a backend reject a token that was issued to a different application.
const currentUserResponseSchema = {
  additionalProperties: false,
  properties: {
    clientId: { minLength: 1, type: 'string' },
    username: { maxLength: 16, minLength: 1, type: 'string' },
    uuid: { format: 'uuid', type: 'string' },
  },
  required: ['clientId', 'uuid', 'username'],
  type: 'object',
};

const appResponseSchema = {
  $id: APP_RESPONSE_SCHEMA_ID,
  additionalProperties: false,
  properties: {
    clientId: { type: 'string' },
    clientSecret: { type: 'string' },
    clientType: { enum: ['public', 'confidential'], type: 'string' },
    createdAt: { format: 'date-time', type: 'string' },
    id: { format: 'uuid', type: 'string' },
    name: appNameJsonSchema,
    redirectUris: {
      items: redirectUriJsonSchema,
      minItems: 1,
      type: 'array',
      uniqueItems: true,
    },
  },
  required: ['id', 'clientId', 'clientType', 'name', 'redirectUris', 'createdAt'],
  type: 'object',
};

const managedAppResponseSchema = {
  $id: MANAGED_APP_RESPONSE_SCHEMA_ID,
  additionalProperties: false,
  properties: {
    clientId: { type: 'string' },
    clientType: { enum: ['public', 'confidential'], type: 'string' },
    createdAt: { format: 'date-time', type: 'string' },
    id: { format: 'uuid', type: 'string' },
    name: appNameJsonSchema,
    ownerUuid: { format: 'uuid', type: 'string' },
    redirectUris: {
      items: redirectUriJsonSchema,
      minItems: 1,
      type: 'array',
      uniqueItems: true,
    },
    verification: { enum: ['none', 'requested', 'verified'], type: 'string' },
    verificationNote: { maxLength: 500, minLength: 1, type: 'string' },
    verificationRequestedAt: { format: 'date-time', type: 'string' },
  },
  required: ['id', 'clientId', 'clientType', 'name', 'redirectUris', 'createdAt', 'verification'],
  type: 'object',
};

const interactionParamsSchema = {
  additionalProperties: false,
  properties: {
    uid: { maxLength: 512, minLength: 1, pattern: '^[A-Za-z0-9_-]+$', type: 'string' },
  },
  required: ['uid'],
  type: 'object',
};

const appRegistrationBodySchema = {
  additionalProperties: false,
  properties: {
    clientType: { enum: ['public', 'confidential'], type: 'string' },
    name: appNameJsonSchema,
    redirectUris: {
      items: redirectUriJsonSchema,
      maxItems: 20,
      minItems: 1,
      type: 'array',
      uniqueItems: true,
    },
  },
  required: ['clientType', 'name', 'redirectUris'],
  type: 'object',
};

const csrfHeadersSchema = {
  additionalProperties: true,
  properties: {
    'x-csrf-token': { minLength: 1, type: 'string' },
  },
  required: ['x-csrf-token'],
  type: 'object',
};

const csrfFormProperty = { maxLength: 128, minLength: 1, type: 'string' };
const appVerificationNoteProperty = { maxLength: 500, type: 'string' };
const developerRoleProperty = { enum: ['developer', 'admin'], type: 'string' };
const minecraftUuidProperty = {
  format: 'uuid',
  pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  type: 'string',
};
const avatarIdentifierProperty = {
  pattern:
    '^(?:[A-Za-z0-9_]{3,16}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-fA-F]{32}|[0-9a-fA-F]{48,64})$',
  type: 'string',
};
const avatarParamsSchema = {
  additionalProperties: false,
  properties: { identifier: avatarIdentifierProperty },
  required: ['identifier'],
  type: 'object',
};
const playerIdentifierParamsSchema = {
  additionalProperties: false,
  properties: {
    identifier: {
      pattern:
        '^(?:[A-Za-z0-9_]{3,16}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-fA-F]{32})$',
      type: 'string',
    },
  },
  required: ['identifier'],
  type: 'object',
};
const avatarRenderQuerySchema = {
  additionalProperties: false,
  properties: {
    layers: { default: 'all', enum: ['base', 'all'], type: 'string' },
    model: {
      description:
        'Arm model for texture-hash subjects (player subjects always use their signed profile model).',
      enum: ['classic', 'slim'],
      type: 'string',
    },
    provider: {
      description: 'Cape provider for cape-bearing views (back, duo, wings); defaults to any.',
      enum: ['5zig', 'any', 'labymod', 'minecraftcapes', 'mojang', 'optifine', 'skinmc'],
      type: 'string',
    },
    size: { default: '128', enum: ['32', '64', '128', '256'], type: 'string' },
  },
  type: 'object',
};
const emptyQuerySchema = { additionalProperties: false, properties: {}, type: 'object' };
const pngResponseSchema = {
  content: { 'image/png': { schema: { format: 'binary', type: 'string' } } },
  headers: {
    'cache-control': { type: 'string' },
    etag: { type: 'string' },
  },
};
const appIdParamsSchema = {
  additionalProperties: false,
  properties: { id: { format: 'uuid', type: 'string' } },
  required: ['id'],
  type: 'object',
};
const developerUuidParamsSchema = {
  additionalProperties: false,
  properties: { uuid: minecraftUuidProperty },
  required: ['uuid'],
  type: 'object',
};
const htmlResponseSchema = {
  content: { 'text/html': { schema: { type: 'string' } } },
};

const bearerHeadersSchema = {
  additionalProperties: true,
  properties: {
    authorization: { minLength: 8, type: 'string' },
  },
  type: 'object',
};

const verificationStatusSchema = {
  additionalProperties: false,
  properties: {
    status: { enum: ['expired', 'pending', 'verified'], type: 'string' },
  },
  required: ['status'],
  type: 'object',
};

const skinVerificationLookupQuerySchema = {
  additionalProperties: false,
  properties: {
    username: { maxLength: 16, minLength: 3, pattern: '^[A-Za-z0-9_]+$', type: 'string' },
  },
  required: ['username'],
  type: 'object',
};

const microsoftOAuthCallbackQuerySchema = {
  additionalProperties: false,
  oneOf: [
    { not: { required: ['error'] }, required: ['code', 'state'] },
    { not: { required: ['code'] }, required: ['error', 'state'] },
  ],
  properties: {
    code: { maxLength: 2_048, minLength: 1, type: 'string' },
    error: { maxLength: 128, minLength: 1, type: 'string' },
    error_description: { maxLength: 1_024, type: 'string' },
    state: { pattern: '^[A-Za-z0-9_-]{43}$', type: 'string' },
  },
  type: 'object',
};

const oauthErrorSchema = {
  additionalProperties: true,
  properties: {
    error: { type: 'string' },
    error_description: { type: 'string' },
  },
  required: ['error'],
  type: 'object',
};

const oauthTokenResponseSchema = {
  additionalProperties: true,
  properties: {
    access_token: { type: 'string' },
    expires_in: { minimum: 1, type: 'integer' },
    id_token: { type: 'string' },
    refresh_token: { type: 'string' },
    scope: { type: 'string' },
    token_type: { type: 'string' },
  },
  required: ['access_token', 'token_type'],
  type: 'object',
};

const capeProviderStatusSchema = {
  additionalProperties: false,
  properties: {
    available: { type: 'boolean' },
    url: { type: 'string' },
  },
  required: ['available'],
  type: 'object',
};

const capesResponseSchema = {
  $id: CAPES_RESPONSE_SCHEMA_ID,
  additionalProperties: false,
  properties: {
    capes: {
      additionalProperties: false,
      properties: {
        '5zig': capeProviderStatusSchema,
        labymod: capeProviderStatusSchema,
        minecraftcapes: capeProviderStatusSchema,
        mojang: capeProviderStatusSchema,
        optifine: capeProviderStatusSchema,
        skinmc: capeProviderStatusSchema,
      },
      required: ['5zig', 'labymod', 'minecraftcapes', 'mojang', 'optifine', 'skinmc'],
      type: 'object',
    },
    username: { maxLength: 16, minLength: 1, type: 'string' },
    uuid: { format: 'uuid', type: 'string' },
  },
  required: ['capes', 'username', 'uuid'],
  type: 'object',
};

export function registerSharedSchemas(server: FastifyInstance): void {
  server.addSchema(errorResponseSchema);
  server.addSchema(userResponseSchema);
  server.addSchema(appResponseSchema);
  server.addSchema(managedAppResponseSchema);
  server.addSchema(capesResponseSchema);
}

const interactionPageQuerySchema = {
  additionalProperties: false,
  properties: {
    confirm: { enum: ['incorrect'], type: 'string' },
  },
  type: 'object',
};

const interactionCompleteBodySchema = {
  additionalProperties: false,
  properties: {
    // Server-side normalization uppercases the echo of the in-game code.
    code: { maxLength: 16, pattern: '^[A-Za-z0-9]*$', type: 'string' },
  },
  type: 'object',
};

export const interactionPageRouteSchema: FastifySchema = {
  description: operations.interactionPage.description,
  params: interactionParamsSchema,
  querystring: interactionPageQuerySchema,
  response: {
    200: {
      content: {
        'text/html': {
          schema: { type: 'string' },
        },
      },
      description: operations.interactionPage.response,
    },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: htmlResponseSchema,
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    410: htmlResponseSchema,
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.interactionPage.summary,
  tags: ['Interactions'],
};

export const interactionStatusRouteSchema: FastifySchema = {
  description: operations.interactionStatus.description,
  params: interactionParamsSchema,
  response: {
    200: verificationStatusSchema,
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.interactionStatus.summary,
  tags: ['Interactions'],
};

const skinVerificationBodySchema = {
  additionalProperties: false,
  properties: {
    username: {
      maxLength: 16,
      minLength: 3,
      pattern: '^[A-Za-z0-9_]+$',
      type: 'string',
    },
  },
  required: ['username'],
  type: 'object',
};

export const skinVerificationStartRouteSchema: FastifySchema = {
  body: skinVerificationBodySchema,
  description: operations.skinVerificationStart.description,
  params: interactionParamsSchema,
  response: {
    303: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.skinVerificationStart.summary,
  tags: ['Interactions'],
};

export const skinVerificationLookupRouteSchema: FastifySchema = {
  hide: true,
  params: interactionParamsSchema,
  querystring: skinVerificationLookupQuerySchema,
  response: {
    200: {
      oneOf: [
        {
          additionalProperties: false,
          properties: { found: { const: false, type: 'boolean' } },
          required: ['found'],
          type: 'object',
        },
        {
          additionalProperties: false,
          properties: {
            found: { const: true, type: 'boolean' },
            hasSkin: { type: 'boolean' },
            model: { enum: ['classic', 'slim'], type: 'string' },
            username: { maxLength: 16, minLength: 3, type: 'string' },
            uuid: { format: 'uuid', type: 'string' },
          },
          required: ['found', 'hasSkin', 'model', 'username', 'uuid'],
          type: 'object',
        },
      ],
    },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const microsoftOAuthStartRouteSchema: FastifySchema = {
  description: operations.microsoftOAuthStart.description,
  params: interactionParamsSchema,
  response: {
    303: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.microsoftOAuthStart.summary,
  tags: ['Interactions'],
};

export const microsoftOAuthCallbackRouteSchema: FastifySchema = {
  description: operations.microsoftOAuthCallback.description,
  querystring: microsoftOAuthCallbackQuerySchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    400: htmlResponseSchema,
    403: htmlResponseSchema,
    409: htmlResponseSchema,
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: htmlResponseSchema,
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.microsoftOAuthCallback.summary,
  tags: ['Interactions'],
};

export const skinVerificationStatusRouteSchema: FastifySchema = {
  description: operations.skinVerificationStatus.description,
  params: interactionParamsSchema,
  response: {
    200: verificationStatusSchema,
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.skinVerificationStatus.summary,
  tags: ['Interactions'],
};

export const skinVerificationDownloadRouteSchema: FastifySchema = {
  params: interactionParamsSchema,
  response: {
    200: {
      content: { 'image/png': { schema: { format: 'binary', type: 'string' } } },
      description: operations.skinVerificationDownload.summary,
    },
    303: { type: 'null' },
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.skinVerificationDownload.summary,
  tags: ['Interactions'],
};

export const interactionNotYouRouteSchema: FastifySchema = {
  description: operations.rejectVerifiedIdentity.description,
  params: interactionParamsSchema,
  response: {
    303: { type: 'null' },
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.rejectVerifiedIdentity.summary,
  tags: ['Interactions'],
};

export const interactionCompleteRouteSchema: FastifySchema = {
  body: interactionCompleteBodySchema,
  description: operations.completeInteraction.description,
  params: interactionParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.completeInteraction.summary,
  tags: ['Interactions'],
};

export const interactionAbortRouteSchema: FastifySchema = {
  description: operations.abortInteraction.description,
  params: interactionParamsSchema,
  response: {
    200: htmlResponseSchema,
    409: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.abortInteraction.summary,
  tags: ['Interactions'],
};

export const interactionAssetRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
  },
};

export const landingPageRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: {
      content: {
        'text/html': {
          schema: { type: 'string' },
        },
      },
      description: english.landing.hero.lead,
    },
  },
};

export const landingAssetRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
  },
};

export const accountPageRouteSchema: FastifySchema = {
  hide: true,
  querystring: {
    additionalProperties: false,
    properties: {
      revoked: { enum: ['1'], type: 'string' },
    },
    type: 'object',
  },
  response: {
    200: htmlResponseSchema,
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const accountDeleteRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      token: { pattern: '^[0-9a-f]{64}$', type: 'string' },
    },
    required: ['token'],
    type: 'object',
  },
  hide: true,
  response: {
    303: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const accountRevokeRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      client: {
        pattern: `^(?:${CONSOLE_CLIENT_ID}|cl_[A-Za-z0-9_-]{32})$`,
        type: 'string',
      },
      token: { pattern: '^[0-9a-f]{64}$', type: 'string' },
    },
    required: ['client', 'token'],
    type: 'object',
  },
  hide: true,
  response: {
    303: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const cspReportRouteSchema: FastifySchema = {
  hide: true,
  response: {
    204: { type: 'null' },
  },
};

export const securityTxtRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
  },
};

export const agentGuidanceTextRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
  },
};

export const currentUserRouteSchema: FastifySchema = {
  description: operations.currentUser.description,
  headers: bearerHeadersSchema,
  response: {
    200: currentUserResponseSchema,
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  security: [{ bearerAuth: [] }],
  summary: operations.currentUser.summary,
  tags: ['Identity'],
};

export const playerProfileRouteSchema: FastifySchema = {
  description: operations.playerProfile.description,
  params: playerIdentifierParamsSchema,
  querystring: emptyQuerySchema,
  response: {
    200: {
      $ref: `${USER_RESPONSE_SCHEMA_ID}#`,
      headers: { 'cache-control': { type: 'string' } },
    },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.playerProfile.summary,
  tags: ['Identity'],
};

export const playerProfilePreflightRouteSchema: FastifySchema = {
  hide: true,
  params: playerIdentifierParamsSchema,
  response: {
    204: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const appRegistrationRouteSchema: FastifySchema = {
  body: appRegistrationBodySchema,
  description: operations.appRegistration.description,
  headers: csrfHeadersSchema,
  response: {
    201: { $ref: `${APP_RESPONSE_SCHEMA_ID}#` },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.appRegistration.summary,
  security: [{ developerSession: [] }],
  tags: ['Applications'],
};

export const appListRouteSchema: FastifySchema = {
  response: {
    200: { items: { $ref: `${MANAGED_APP_RESPONSE_SCHEMA_ID}#` }, type: 'array' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  security: [{ developerSession: [] }],
  summary: operations.appList.summary,
  tags: ['Applications'],
};

export const appDeleteRouteSchema: FastifySchema = {
  headers: csrfHeadersSchema,
  params: appIdParamsSchema,
  response: {
    204: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  security: [{ developerSession: [] }],
  summary: operations.appDelete.summary,
  tags: ['Applications'],
};

// Registered client ids are `cl_` plus 32 base64url characters; the seeded
// Developer Console keeps a fixed public id instead.
const appClientIdParamsSchema = {
  additionalProperties: false,
  properties: {
    clientId: {
      pattern: `^(?:${CONSOLE_CLIENT_ID}|cl_[A-Za-z0-9_-]{32})$`,
      type: 'string',
    },
  },
  required: ['clientId'],
  type: 'object',
};

export const appIconRouteSchema: FastifySchema = {
  description: operations.appIcon.description,
  params: appClientIdParamsSchema,
  querystring: {
    additionalProperties: false,
    properties: { v: { pattern: '^[0-9a-f]{64}$', type: 'string' } },
    type: 'object',
  },
  response: {
    200: pngResponseSchema,
    304: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.appIcon.summary,
  tags: ['Applications'],
};

export const developerLoginPageRouteSchema: FastifySchema = {
  hide: true,
  response: {
    303: { type: 'null' },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerCallbackRouteSchema: FastifySchema = {
  hide: true,
  querystring: {
    additionalProperties: false,
    properties: {
      code: { type: 'string' },
      error: { type: 'string' },
      error_description: { type: 'string' },
      iss: { format: 'uri', maxLength: 2_048, type: 'string' },
      state: { type: 'string' },
    },
    type: 'object',
  },
  response: {
    303: { type: 'null' },
    403: htmlResponseSchema,
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerDashboardRouteSchema: FastifySchema = {
  hide: true,
  querystring: {
    additionalProperties: false,
    properties: {
      notice: {
        enum: [
          'developer-unverified',
          'developer-verified',
          'invalid-form',
          'last-admin',
          'not-found',
          'owner-protected',
          'secret-unavailable',
          'session-revoked',
          'skin-verification-disabled',
          'skin-verification-enabled',
          'verification-approved',
          'verification-rejected',
          'verification-requested',
          'verification-revoked',
          'verification-unavailable',
        ],
        type: 'string',
      },
    },
    type: 'object',
  },
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerSessionRevokeRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      csrfToken: csrfFormProperty,
      sessionKey: { pattern: '^[0-9a-f]{64}$', type: 'string' },
    },
    required: ['csrfToken', 'sessionKey'],
    type: 'object',
  },
  hide: true,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppCreateRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      clientType: { enum: ['public', 'confidential'], type: 'string' },
      csrfToken: csrfFormProperty,
      name: appNameJsonSchema,
      redirectUris: { maxLength: 41_000, minLength: 1, type: 'string' },
    },
    required: ['clientType', 'csrfToken', 'name', 'redirectUris'],
    type: 'object',
  },
  hide: true,
  response: {
    201: htmlResponseSchema,
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppDeleteRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: { csrfToken: csrfFormProperty },
    required: ['csrfToken'],
    type: 'object',
  },
  hide: true,
  params: appIdParamsSchema,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppDeleteConfirmRouteSchema: FastifySchema = {
  hide: true,
  params: appIdParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppIconRouteSchema: FastifySchema = {
  hide: true,
  params: appIdParamsSchema,
  querystring: {
    additionalProperties: false,
    properties: {
      notice: {
        enum: ['icon-removed', 'icon-saved'],
        type: 'string',
      },
    },
    type: 'object',
  },
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

// The body is parsed by @fastify/multipart, so only params and responses are declared.
export const developerAppIconUploadRouteSchema: FastifySchema = {
  hide: true,
  params: appIdParamsSchema,
  response: {
    303: { type: 'null' },
    400: htmlResponseSchema,
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    413: htmlResponseSchema,
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppIconDeleteRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: { csrfToken: csrfFormProperty },
    required: ['csrfToken'],
    type: 'object',
  },
  hide: true,
  params: appIdParamsSchema,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppRedirectsRouteSchema: FastifySchema = {
  hide: true,
  params: appIdParamsSchema,
  querystring: {
    additionalProperties: false,
    properties: {
      notice: {
        enum: ['redirects-saved'],
        type: 'string',
      },
    },
    type: 'object',
  },
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppRedirectsUpdateRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      csrfToken: csrfFormProperty,
      redirectUris: { maxLength: 41_000, minLength: 1, type: 'string' },
    },
    required: ['csrfToken', 'redirectUris'],
    type: 'object',
  },
  hide: true,
  params: appIdParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    400: htmlResponseSchema,
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppSecretRouteSchema: FastifySchema = {
  hide: true,
  params: appIdParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppSecretResetRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: { csrfToken: csrfFormProperty },
    required: ['csrfToken'],
    type: 'object',
  },
  hide: true,
  params: appIdParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppSkinVerificationRouteSchema: FastifySchema = {
  hide: true,
  params: appIdParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppSkinVerificationUpdateRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      csrfToken: csrfFormProperty,
      enabled: { enum: ['false', 'true'], type: 'string' },
    },
    required: ['csrfToken', 'enabled'],
    type: 'object',
  },
  hide: true,
  params: appIdParamsSchema,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppVerificationRouteSchema: FastifySchema = {
  hide: true,
  params: appIdParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppVerificationRequestRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      csrfToken: csrfFormProperty,
      note: appVerificationNoteProperty,
    },
    required: ['csrfToken'],
    type: 'object',
  },
  hide: true,
  params: appIdParamsSchema,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAppVerificationDecisionRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      csrfToken: csrfFormProperty,
      decision: { enum: ['approve', 'reject', 'revoke'], type: 'string' },
      revision: { pattern: '^\\d{1,9}$', type: 'string' },
    },
    required: ['csrfToken', 'decision', 'revision'],
    type: 'object',
  },
  hide: true,
  params: appIdParamsSchema,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerVerificationDecisionRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      csrfToken: csrfFormProperty,
      decision: { enum: ['verify', 'revoke'], type: 'string' },
    },
    required: ['csrfToken', 'decision'],
    type: 'object',
  },
  hide: true,
  params: developerUuidParamsSchema,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerLogoutRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: { csrfToken: csrfFormProperty },
    required: ['csrfToken'],
    type: 'object',
  },
  hide: true,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerGrantRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      csrfToken: csrfFormProperty,
      role: developerRoleProperty,
      uuid: { maxLength: 64, minLength: 1, type: 'string' },
    },
    required: ['csrfToken', 'role', 'uuid'],
    type: 'object',
  },
  hide: true,
  response: {
    303: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerRevokeRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: { csrfToken: csrfFormProperty },
    required: ['csrfToken'],
    type: 'object',
  },
  hide: true,
  params: developerUuidParamsSchema,
  response: {
    303: { type: 'null' },
    401: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    403: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerRevokeConfirmRouteSchema: FastifySchema = {
  hide: true,
  params: developerUuidParamsSchema,
  response: {
    200: htmlResponseSchema,
    303: { type: 'null' },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const developerAssetRouteSchema: FastifySchema = {
  hide: true,
  response: { 200: { type: 'string' } },
};

export const fontAssetRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const faviconAssetRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const backgroundAssetRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const brandAssetRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const avatarRouteSchema: FastifySchema = {
  hide: true,
  params: avatarParamsSchema,
  response: {
    200: pngResponseSchema,
    304: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const avatarPreflightRouteSchema: FastifySchema = {
  hide: true,
  params: avatarParamsSchema,
  response: {
    204: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const skinRouteSchema: FastifySchema = {
  hide: true,
  params: {
    additionalProperties: false,
    properties: { hash: { pattern: '^[0-9a-f]{1,64}$', type: 'string' } },
    required: ['hash'],
    type: 'object',
  },
  response: {
    200: pngResponseSchema,
    304: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const rawAvatarRouteSchema: FastifySchema = {
  description: operations.avatarSkin.description,
  params: avatarParamsSchema,
  querystring: emptyQuerySchema,
  response: {
    200: pngResponseSchema,
    304: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.avatarSkin.summary,
  tags: ['Avatars'],
};

const capeQuerySchema = {
  additionalProperties: false,
  properties: {
    provider: {
      description:
        'Cape provider to query (mojang, optifine, labymod, minecraftcapes, 5zig, skinmc, or any).',
      enum: ['5zig', 'any', 'labymod', 'minecraftcapes', 'mojang', 'optifine', 'skinmc'],
      type: 'string',
    },
  },
  type: 'object',
};

export function capeAvatarRouteSchema(operation: 'avatarCape' | 'avatarElytra'): FastifySchema {
  return {
    description: operations[operation].description,
    params: avatarParamsSchema,
    querystring: capeQuerySchema,
    response: {
      200: pngResponseSchema,
      304: { type: 'null' },
      400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    },
    summary: operations[operation].summary,
    tags: ['Avatars'],
  };
}

export const capesOverviewRouteSchema: FastifySchema = {
  description: operations.avatarCapes.description,
  params: avatarParamsSchema,
  querystring: emptyQuerySchema,
  response: {
    200: { $ref: `${CAPES_RESPONSE_SCHEMA_ID}#` },
    304: { type: 'null' },
    400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.avatarCapes.summary,
  tags: ['Avatars'],
};

export function textureAvatarRouteSchema(
  operation: 'avatarCape' | 'avatarElytra' | 'avatarProcessedSkin' | 'avatarSkin',
): FastifySchema {
  return {
    description: operations[operation].description,
    params: avatarParamsSchema,
    querystring: emptyQuerySchema,
    response: {
      200: pngResponseSchema,
      304: { type: 'null' },
      400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    },
    summary: operations[operation].summary,
    tags: ['Avatars'],
  };
}

export function renderedAvatarRouteSchema(
  operation:
    | 'avatarBack'
    | 'avatarBody'
    | 'avatarBust'
    | 'avatarDuo'
    | 'avatarFace'
    | 'avatarSide'
    | 'avatarWings',
): FastifySchema {
  return {
    description: operations[operation].description,
    params: avatarParamsSchema,
    querystring: avatarRenderQuerySchema,
    response: {
      200: pngResponseSchema,
      304: { type: 'null' },
      400: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      404: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      503: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
      default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    },
    summary: operations[operation].summary,
    tags: ['Avatars'],
  };
}

export const oauthAuthorizationRouteSchema: FastifySchema = {
  description: operations.authorize.description,
  querystring: {
    additionalProperties: false,
    properties: {
      client_id: { type: 'string' },
      code_challenge: { type: 'string' },
      code_challenge_method: { enum: ['S256'], type: 'string' },
      prompt: { type: 'string' },
      redirect_uri: { format: 'uri', type: 'string' },
      response_type: { enum: ['code'], type: 'string' },
      scope: { type: 'string' },
      state: { maxLength: 1_024, minLength: 1, type: 'string' },
    },
    required: [
      'response_type',
      'client_id',
      'redirect_uri',
      'scope',
      'state',
      'code_challenge',
      'code_challenge_method',
    ],
    type: 'object',
  },
  response: {
    302: { type: 'null' },
    303: { type: 'null' },
    400: oauthErrorSchema,
  },
  summary: operations.authorize.summary,
  tags: ['OAuth'],
};

export const oauthResumeRouteSchema: FastifySchema = {
  hide: true,
  params: interactionParamsSchema,
  response: {
    302: { type: 'null' },
    303: { type: 'null' },
    400: oauthErrorSchema,
  },
};

export const oauthTokenRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      client_id: { type: 'string' },
      client_secret: { type: 'string' },
      code: { type: 'string' },
      code_verifier: { type: 'string' },
      grant_type: { enum: ['authorization_code', 'refresh_token'], type: 'string' },
      redirect_uri: { format: 'uri', type: 'string' },
      refresh_token: { type: 'string' },
    },
    required: ['grant_type'],
    type: 'object',
  },
  consumes: ['application/x-www-form-urlencoded'],
  description: operations.token.description,
  response: {
    200: oauthTokenResponseSchema,
    400: oauthErrorSchema,
    401: oauthErrorSchema,
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.token.summary,
  tags: ['OAuth'],
};

export const oauthIntrospectionRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      token: { type: 'string' },
      token_type_hint: { enum: ['access_token', 'refresh_token'], type: 'string' },
    },
    required: ['token'],
    type: 'object',
  },
  consumes: ['application/x-www-form-urlencoded'],
  description: operations.introspection.description,
  response: {
    200: { additionalProperties: true, type: 'object' },
    401: oauthErrorSchema,
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.introspection.summary,
  tags: ['OAuth'],
};

export const oauthParRouteSchema: FastifySchema = {
  // PAR forwards authorization parameters verbatim; oidc-provider performs the
  // authoritative validation, so unknown extension parameters must pass through.
  body: {
    additionalProperties: true,
    properties: {
      client_id: { type: 'string' },
      code_challenge: { type: 'string' },
      code_challenge_method: { enum: ['S256'], type: 'string' },
      redirect_uri: { type: 'string' },
      response_type: { enum: ['code'], type: 'string' },
      scope: { type: 'string' },
      state: { type: 'string' },
    },
    type: 'object',
  },
  consumes: ['application/x-www-form-urlencoded'],
  description: operations.par.description,
  response: {
    201: {
      additionalProperties: false,
      properties: {
        expires_in: { type: 'integer' },
        request_uri: { type: 'string' },
      },
      required: ['request_uri', 'expires_in'],
      type: 'object',
    },
    400: oauthErrorSchema,
    401: oauthErrorSchema,
    429: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.par.summary,
  tags: ['OAuth'],
};

export const oauthEndSessionRouteSchema: FastifySchema = {
  description: operations.logout.description,
  response: {
    200: { type: 'string' },
    303: { type: 'null' },
    400: oauthErrorSchema,
    500: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
  summary: operations.logout.summary,
  tags: ['OAuth'],
};

export const oauthEndSessionConfirmRouteSchema: FastifySchema = {
  body: {
    additionalProperties: true,
    properties: { logout: { type: 'string' }, xsrf: { type: 'string' } },
    type: 'object',
  },
  hide: true,
  response: {
    303: { type: 'null' },
    400: oauthErrorSchema,
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const oauthEndSessionSuccessRouteSchema: FastifySchema = {
  hide: true,
  response: {
    200: { type: 'string' },
    default: { $ref: `${ERROR_RESPONSE_SCHEMA_ID}#` },
  },
};

export const oauthRevocationRouteSchema: FastifySchema = {
  body: {
    additionalProperties: false,
    properties: {
      client_id: { type: 'string' },
      client_secret: { type: 'string' },
      token: { type: 'string' },
      token_type_hint: { enum: ['access_token', 'refresh_token'], type: 'string' },
    },
    required: ['token'],
    type: 'object',
  },
  consumes: ['application/x-www-form-urlencoded'],
  response: {
    200: { type: 'null' },
    400: oauthErrorSchema,
    401: oauthErrorSchema,
  },
  summary: operations.revoke.summary,
  tags: ['OAuth'],
};

export const oauthUserInfoRouteSchema: FastifySchema = {
  description: operations.userInfo.description,
  response: {
    200: { additionalProperties: true, type: 'object' },
    400: oauthErrorSchema,
    401: oauthErrorSchema,
    403: oauthErrorSchema,
  },
  security: [{ bearerAuth: [] }],
  summary: operations.userInfo.summary,
  tags: ['OAuth'],
};

export const oauthJwksRouteSchema: FastifySchema = {
  response: {
    200: {
      additionalProperties: false,
      properties: {
        keys: { items: { additionalProperties: true, type: 'object' }, type: 'array' },
      },
      required: ['keys'],
      type: 'object',
    },
  },
  summary: operations.jwks.summary,
  tags: ['OAuth'],
};

export const oauthDiscoveryRouteSchema: FastifySchema = {
  response: {
    200: { additionalProperties: true, type: 'object' },
  },
  summary: operations.discovery.summary,
  tags: ['OAuth'],
};

export const oauthWebfingerRouteSchema: FastifySchema = {
  querystring: {
    additionalProperties: false,
    properties: {
      rel: { type: 'string' },
      resource: { type: 'string' },
    },
    required: ['resource'],
    type: 'object',
  },
  response: {
    200: { additionalProperties: true, type: 'object' },
    400: oauthErrorSchema,
  },
  summary: operations.webfinger.summary,
  tags: ['OAuth'],
};
