import { normalizeIP } from '@fastify/rate-limit';
import Provider, {
  errors,
  type AdapterFactory,
  type Configuration,
  type FindAccount,
  type JWKS,
} from 'oidc-provider';
import { z } from 'zod';

import { WorkBudgetExceededError } from '../infrastructure/work-budget.js';
import { english } from '../locales/en.js';
import { verifyClientSecret } from './client-secret.js';
import {
  INTERACTION_TTL_SECONDS,
  MICROSOFT_OAUTH_ACR,
  MINECRAFT_ONLINE_MODE_ACR,
  MINECRAFT_PROFILE_SKIN_ACR,
} from './constants.js';
import { createMinecraftInteractionPolicy, type SkinSessionPolicy } from './interaction-policy.js';
import { oidcSessionTtl } from './session-security.js';

const ISSUER_SCHEMA = z
  .url()
  .refine((value): boolean => URL.parse(value)?.origin === value, 'Issuer must be an origin URL');
const COOKIE_KEY_SCHEMA = z.string().min(32);
const COOKIE_KEYS_SCHEMA = z
  .array(COOKIE_KEY_SCHEMA)
  .min(2)
  .refine((keys): boolean => new Set(keys).size === keys.length, 'Cookie keys must be distinct');
const STATE_MAX_LENGTH = 1_024;
// Every parameter is stored with the interaction in the shared noeviction Redis.
// Redirect URIs are registered with at most 2,048 characters.
const PARAMETER_MAX_LENGTH = 2_048;
const PARAMETERS_MAX_TOTAL_LENGTH = 6_144;
const LOGOUT_PATH = '/oauth2/logout';
// Only checked, never stored. An ID token carries the client's nonce, so it can be long.
const LOGOUT_HINT_MAX_LENGTH = 8_192;

export interface CraftLoginProviderOptions {
  readonly adapter: AdapterFactory;
  readonly cookieKeys: readonly string[];
  readonly findAccount: FindAccount;
  readonly issuer: string;
  readonly jwks: JWKS;
  readonly logoutSource?: LogoutSourceRenderer;
  readonly postLogoutSuccessSource?: PostLogoutSuccessRenderer;
  readonly renderError: NonNullable<Configuration['renderError']>;
  readonly skinSessions: SkinSessionPolicy;
}

type ProviderContext = Parameters<NonNullable<Configuration['renderError']>>[0];

export type LogoutSourceRenderer = (context: ProviderContext, form: string) => void;
export type PostLogoutSuccessRenderer = (context: ProviderContext) => Promise<void>;

interface HashedSecretClient {
  readonly clientSecret?: string;
}

export function createCraftLoginProvider(options: CraftLoginProviderOptions): Provider {
  const issuer = ISSUER_SCHEMA.parse(options.issuer);
  const cookieKeys = COOKIE_KEYS_SCHEMA.parse(options.cookieKeys);
  if (options.jwks.keys.length === 0) {
    throw new TypeError('At least one private OIDC signing key is required');
  }

  const configuration: Configuration = {
    acrValues: [MINECRAFT_ONLINE_MODE_ACR, MINECRAFT_PROFILE_SKIN_ACR, MICROSOFT_OAUTH_ACR],
    adapter: options.adapter,
    allowOmittingSingleRegisteredRedirectUri: false,
    claims: {
      acr: null,
      // Listed explicitly so clients can check the verification method without
      // first having to request acr_values.
      openid: ['sub', 'acr', 'amr'],
      profile: ['preferred_username', 'picture'],
    },
    clientAuthMethods: ['none', 'client_secret_basic'],
    clientBasedCORS: (_context, origin, client): boolean =>
      origin !== 'null' &&
      (client.redirectUris ?? []).some((redirectUri): boolean => {
        const parsed = URL.parse(redirectUri);
        return parsed?.origin === origin;
      }),
    clientDefaults: {
      grant_types: ['authorization_code', 'refresh_token'],
      id_token_signed_response_alg: 'RS256',
      response_types: ['code'],
    },
    conformIdTokenClaims: true,
    cookies: {
      keys: cookieKeys,
      names: {
        interaction: '__Secure-craftlogin_interaction',
        resume: '__Secure-craftlogin_resume',
        session: '__Host-craftlogin_session',
      },
      long: {
        httpOnly: true,
        overwrite: true,
        path: '/',
        priority: 'high',
        sameSite: 'lax',
        secure: true,
        signed: true,
      },
      short: {
        httpOnly: true,
        overwrite: true,
        priority: 'high',
        sameSite: 'lax',
        secure: true,
        signed: true,
      },
    },
    extraParams: {
      // oidc-provider runs this for direct and pushed requests, before it stores anything.
      state: (context, value): void => {
        assertBoundedParameters(context.oidc.params);
        if (value === undefined || value.length === 0 || value.length > STATE_MAX_LENGTH) {
          throw new errors.InvalidRequest(english.api.oauthStateRequired);
        }
      },
    },
    features: {
      // Optional DPoP: clients that send a proof get sender-constrained tokens,
      // clients that do not keep plain bearer tokens (RFC 9449 is opt-in).
      dPoP: { enabled: true },
      devInteractions: { enabled: false },
      introspection: {
        allowedPolicy: (_context, client, token): boolean => client.clientId === token.clientId,
        enabled: true,
      },
      // PAR moves authorize parameters (state, PKCE challenge) out of browser
      // URLs into the backchannel; optional so existing clients keep working.
      pushedAuthorizationRequests: { enabled: true },
      registration: { enabled: false },
      revocation: { enabled: true },
      rpInitiatedLogout: {
        enabled: true,
        ...(options.logoutSource === undefined ? {} : { logoutSource: options.logoutSource }),
        ...(options.postLogoutSuccessSource === undefined
          ? {}
          : { postLogoutSuccessSource: options.postLogoutSuccessSource }),
      },
      userinfo: { enabled: true },
    },
    findAccount: options.findAccount,
    interactions: {
      policy: createMinecraftInteractionPolicy(options.skinSessions),
      url: (_context, interaction): string => `/interaction/${encodeURIComponent(interaction.uid)}`,
    },
    jwks: options.jwks,
    pkce: {
      required: (): boolean => true,
    },
    responseTypes: ['code'],
    renderError: options.renderError,
    rotateRefreshToken: true,
    routes: {
      authorization: '/oauth2/authorize',
      end_session: LOGOUT_PATH,
      introspection: '/oauth2/introspect',
      jwks: '/oauth2/jwks',
      pushed_authorization_request: '/oauth2/par',
      revocation: '/oauth2/revoke',
      token: '/oauth2/token',
      userinfo: '/oauth2/userinfo',
    },
    scopes: ['openid', 'offline_access', 'profile'],
    subjectTypes: ['public'],
    ttl: {
      AccessToken: 60 * 60,
      AuthorizationCode: 60,
      Grant: 30 * 24 * 60 * 60,
      IdToken: 60 * 60,
      Interaction: INTERACTION_TTL_SECONDS,
      RefreshToken: 30 * 24 * 60 * 60,
      Session: oidcSessionTtl,
    },
  };

  const provider = new Provider(issuer, configuration);
  installHashedClientSecretVerifier(provider);
  installLogoutParameterLimits(provider, options.renderError);
  installRepeatedSignOut(provider);
  return provider;
}

function assertBoundedParameters(parameters: Readonly<Record<string, unknown>> | undefined): void {
  let total = 0;
  for (const value of Object.values(parameters ?? {})) {
    const length = typeof value === 'string' ? value.length : 0;
    total += length;
    if (length > PARAMETER_MAX_LENGTH || total > PARAMETERS_MAX_TOTAL_LENGTH) {
      throw new errors.InvalidRequest(english.api.oauthRequestTooLarge);
    }
  }
}

// The provider copies `state` into a session record before it knows whether anyone is signed
// in, and has no hook for these parameters, so they are checked before it sees the request.
function installLogoutParameterLimits(
  provider: Provider,
  renderError: CraftLoginProviderOptions['renderError'],
): void {
  provider.use(async (context: ProviderContext, next): Promise<void> => {
    if (context.path !== LOGOUT_PATH || logoutParametersAreBounded(context.query)) {
      await next();
      return;
    }
    const error = new errors.InvalidRequest(english.api.oauthRequestTooLarge);
    const output = { error: error.error, error_description: error.error_description };
    context.status = error.statusCode;
    if (context.accepts('json', 'html') === 'html') {
      await renderError(context, output, error);
    } else {
      context.set('cache-control', 'no-store');
      context.body = output;
    }
  });
}

function logoutParametersAreBounded(query: Readonly<Record<string, unknown>>): boolean {
  return Object.entries(query).every(([name, value]): boolean => {
    const limit =
      name === 'state'
        ? STATE_MAX_LENGTH
        : name === 'id_token_hint'
          ? LOGOUT_HINT_MAX_LENGTH
          : PARAMETER_MAX_LENGTH;
    // A repeated parameter arrives as a list, which the provider refuses by itself.
    return typeof value !== 'string' || value.length <= limit;
  });
}

// The second click of a double click finds its session ended, which the provider reports as a
// broken request. The result page reads the live session and says what is true.
function installRepeatedSignOut(provider: Provider): void {
  provider.use(async (context: ProviderContext, next): Promise<void> => {
    if (context.method !== 'POST' || context.path !== `${LOGOUT_PATH}/confirm`) {
      await next();
      return;
    }
    if (await hasSignOutToConfirm(provider, context)) {
      await next();
      // When both clicks arrive together, the first one ends the session while this one runs.
      if (context.status !== 400 || (await hasSignOutToConfirm(provider, context))) {
        return;
      }
    }
    context.set('cache-control', 'no-store');
    context.status = 303;
    context.redirect(`${LOGOUT_PATH}/success`);
  });
}

/** A signed-out visitor only has a sign-out to confirm after the provider has just started one. */
async function hasSignOutToConfirm(provider: Provider, context: ProviderContext): Promise<boolean> {
  try {
    const session = await provider.Session.get(context);
    return session.accountId !== undefined || session.state !== undefined;
  } catch {
    // The provider reads the same session next and reports the failure.
    return true;
  }
}

function installHashedClientSecretVerifier(provider: Provider): void {
  // oidc-provider has no hook for password-hash verification; overriding this
  // keeps auth inside oidc-provider while never returning a plaintext secret.
  Object.defineProperty(provider.Client.prototype, 'compareClientSecret', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: async function compareHashedClientSecret(
      this: HashedSecretClient,
      actual: string,
    ): Promise<boolean> {
      if (this.clientSecret === undefined) {
        return false;
      }
      const context = Provider.ctx;
      try {
        return await verifyClientSecret(
          this.clientSecret,
          actual,
          context === undefined ? 'unknown' : normalizeIP(context.ip),
        );
      } catch (error: unknown) {
        if (!(error instanceof WorkBudgetExceededError)) {
          throw error;
        }
        const unavailable = new errors.OIDCProviderError(503, 'temporarily_unavailable');
        // The provider reports a 5xx as server_error unless the error is exposed.
        unavailable.expose = true;
        context?.set('retry-after', '1');
        throw unavailable;
      }
    },
  });
}
