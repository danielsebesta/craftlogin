# Integrate CraftLogin with your website

CraftLogin is an OpenID Connect (OIDC) provider for Minecraft Java Edition identities. Use a
maintained OIDC client library rather than implementing OAuth or token validation yourself.

## Before you start

Sign in to the [Developer Console](https://craftlogin.com/developers) with your Minecraft account
and create an application. Any player can do this: you join the server or sign in with Microsoft,
and no approval is needed. Record:

- the client ID;
- the client secret, shown once, for a confidential server-side client;
- every exact callback URI.

You can own up to 25 applications. A name uses letters, digits, spaces and simple punctuation, with
one alphabet in each word. It cannot contain "CraftLogin", a web address or emoji. An application
can have up to 20 redirect URIs with at most 8 KB in total. You can ask for a review of your
application at any time. An approved application shows a verified badge on the sign-in page. The
badge is a trust signal only: applications without it work the same way.

An administrator can block a developer who breaks the terms. That developer's applications then stop
signing players in, and their access and refresh tokens are refused.

Choose a **confidential client** when a trusted backend can protect a secret. Browser-only, mobile,
desktop, and other clients that cannot protect a secret must be **public clients**. Never put a
client secret in browser code, a mobile binary, source control, logs, or an AI prompt.

## Discovery

Configure your OIDC library with the issuer and let it discover endpoint URLs:

```text
Issuer: https://craftlogin.com
Discovery: https://craftlogin.com/.well-known/openid-configuration
```

Do not infer endpoint paths in application code. Discovery is the authoritative protocol contract.

## Required authorization flow

Use Authorization Code Flow with all of the following:

- `response_type=code`;
- an exact registered `redirect_uri`;
- scope `openid profile`;
- a fresh, cryptographically random `state` bound to the initiating browser session;
- a fresh PKCE verifier and `code_challenge_method=S256`;
- a `nonce` when your OIDC library supports or requires one.

CraftLogin requires PKCE S256 for public **and** confidential clients. Validate and consume the
stored state exactly once on callback. Keep state, nonce, and the PKCE verifier server-side or in
appropriately protected, temporary cookies.

Request `offline_access` only when the application genuinely needs a refresh token, and send
`prompt=consent` with it. Without that prompt the scope is dropped without an error and no refresh
token is issued. Refresh tokens are sensitive credentials and require protected storage and rotation
handling.

## Callback and local session

Give the authorization response to the OIDC library. The library must validate the issuer,
signature, audience, expiry, nonce where applicable, and protocol response before your application
creates a session.

Use these claims as follows:

| Claim                | Meaning                         | Application use             |
| -------------------- | ------------------------------- | --------------------------- |
| `sub`                | Stable canonical Minecraft UUID | Persistent account key      |
| `preferred_username` | Current Minecraft username      | Display only; it can change |
| `picture`            | Current Minecraft avatar URL    | Profile image               |
| `acr`                | Verification context            | Check it; see below         |
| `amr`                | Verification method             | Check it; see below         |

`acr` and `amr` are always in the ID token. A sign-in reaches your application only through a method
your client allows: skin marker sign-in is off until you opt in from the Developer Console. To
require a method for a request, send `acr_values`. CraftLogin verifies the player again when the
current session does not satisfy them, but the browser carries that parameter and can remove it, so
an application that depends on a method must also check `amr` in the ID token it receives.
Applications with high-value accounts should accept only `minecraft_online_mode` or
`microsoft_oauth`, which reach the player directly.

Never key accounts, permissions, purchases, or bans by `preferred_username`. Rotate the
application's local session identifier after successful login and prevent open redirects in
return-to parameters.

The standard UserInfo endpoint can return the claims granted by the requested scopes. CraftLogin
also exposes `GET /api/users/@me` for a bearer access token, but a normal OIDC integration should
prefer the OIDC library and UserInfo support. Its `clientId` names the client the token was issued
to. A backend that accepts a token from a browser or app must reject any other `clientId`; otherwise
a token issued to another application could sign a player in to yours.

## Logout

Use the `end_session_endpoint` advertised by discovery when RP-initiated logout is needed. End the
local application session even if remote logout fails. Only allow preconfigured post-logout
destinations; never forward an arbitrary query parameter as a redirect.

## Secret and logging rules

Do not log or expose:

- client secrets;
- authorization codes;
- access or refresh tokens;
- state or nonce values;
- PKCE verifiers;
- session cookies;
- complete callback URLs containing protocol parameters.

Use environment variables or the project's established secret manager. Return generic user-facing
callback errors and keep sanitized diagnostics server-side.

## Suggested environment variables

```dotenv
CRAFTLOGIN_ISSUER=https://craftlogin.com
CRAFTLOGIN_CLIENT_ID=cl_replace_me
CRAFTLOGIN_CLIENT_SECRET=
CRAFTLOGIN_REDIRECT_URI=https://example.com/auth/craftlogin/callback
CRAFTLOGIN_POST_LOGOUT_REDIRECT_URI=https://example.com/
```

`CRAFTLOGIN_CLIENT_SECRET` is server-only and is omitted for public clients.

## Verification checklist

- Login succeeds and creates or finds a user by `sub`.
- A modified, missing, expired, or replayed state is rejected.
- PKCE uses S256 and a fresh verifier for every attempt.
- The callback URI exactly matches the Console registration.
- Callback errors do not disclose sensitive parameters.
- The local session rotates after login and is invalidated on logout.
- Username changes update display data without creating another account.
- Secrets and tokens are absent from browser bundles and logs.
- Automated tests cover success, callback denial, invalid state, and missing configuration.

## AI-assisted implementation

The CraftLogin landing page contains one copyable prompt for Claude Code, Codex, Cursor, Copilot,
and similar coding agents. The prompt directs the agent to the complete machine-readable contract at
`https://craftlogin.com/llms-full.txt`, so it can inspect the target project and choose the correct
maintained OIDC library itself.

Do not paste a client secret into an AI tool. Give the agent only the environment-variable name.
