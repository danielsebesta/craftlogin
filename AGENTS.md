# CraftLogin Contributor Guide

## Purpose

CraftLogin is an MIT-licensed OAuth 2.0 and OpenID Connect provider for Minecraft Java Edition
identities. A user proves account ownership by joining a temporary subdomain on an online-mode
Minecraft ghost server, publishing a temporary signed skin marker, or completing one-shot Microsoft
OAuth verification. The resulting UUID and username become the user's OIDC identity. CraftLogin
stores no email address or password.

This file is authoritative for agents and contributors working in this repository. Preserve the
security properties below even when a change appears simpler without them.

## Delivery process

Build and review the system in these stages. Complete and validate one stage before proceeding to
the next when work is being performed incrementally:

1. Project scaffold and persistence schema.
2. Minecraft ghost server and Redis-backed verification.
3. `oidc-provider` configuration, interactions, and adapters.
4. Fastify API, interaction UI, OpenAPI generation, and development Swagger UI.
5. Security hardening and concurrency review.
6. Production containers, environment reference, and documentation.

Do not leave placeholder TODOs, commented-out code, dead code, or partially implemented branches at
the end of a stage.

## Architecture

Keep modules small and organized by responsibility:

- `src/mc-server/` owns Minecraft protocol handling, hostname code extraction, online-mode login,
  the void world presentation, the public chat lobby, success/error disconnect messages, and the
  Redis transition that resolves a verification.
- `src/oauth/` owns `oidc-provider` configuration, custom interactions, standards-compliant client
  metadata, and provider adapters. Never implement authorization or token protocols by hand.
- `src/api/` owns Fastify setup, schemas, HTTP routes, the verification page/status endpoint, API
  authentication, centralized errors, OpenAPI generation, and development-only Swagger UI. The
  Developer Console is split by page and route group in `src/api/console/`, with
  `registerDeveloperRoutes` as its only entry. Shared page parts live in `src/api/ui/`.
- `src/developers/` owns developer records and blocks, developer/admin roles, OAuth-client
  ownership, manual developer/application verification labels, the seeded first-party OAuth clients
  for the Developer Console and the account page, and opaque Redis-backed console sessions. Both
  clients authenticate through the standard authorization flow like any other client; parallel login
  routes or interaction hooks are forbidden.
- `src/verification/` owns the shared atomic interaction resolution and the one-shot Microsoft, Xbox
  Live, XSTS, and Minecraft Services verification client. Token-bearing HTTP modules must not import
  or receive Redis, Prisma, repositories, or caches.
- Shared infrastructure modules own PostgreSQL/Prisma and Redis clients and their lifecycle. Domain
  modules receive those dependencies rather than constructing extra clients.
- Translation resources own every user-facing string. English is the default and fallback locale.
- `src/generated/` contains generated artifacts and is never edited or committed.

PostgreSQL is durable storage for users, registered applications, hashed authorization grants,
refresh-token records, and any durable `oidc-provider` adapter state. Redis owns temporary
verification records and ephemeral provider state where atomic expiry and consumption are required.
Do not duplicate provider-managed authorization codes or access tokens in ad hoc application tables.

Verification records use a Redis state machine: `pending` → `processing` → `verified` → `finalizing`
→ `finalized`. The last state holds no identity, only the fact that the player confirmed one. Lua
claims give exactly one authenticated Minecraft connection and exactly one OIDC
interaction-completion request ownership of their respective transition. Persist the user only after
the Minecraft claim. Complete transitions conditionally with the same unguessable claim ID, or
restore the prior state only when downstream persistence definitively fails. A verified identity
that no attempt can store, because the client withdrew skin sign-in or the player deleted the
account, is dropped instead, and the player verifies again. Never replace these scripts with
read-then-write application logic.

## Required stack

- Use the active Node.js LTS release selected by `.nvmrc` and `.node-version`.
- Use strict TypeScript. `strict` and `noUncheckedIndexedAccess` must remain enabled. Do not use
  `any`, implicit `any`, or unchecked type assertions. A rare necessary assertion requires a nearby
  safety explanation and a narrowly scoped lint suppression with that justification.
- Use Fastify, never Express.
- Use `minecraft-protocol` for the ghost server and support the protocol-version range the library
  supports. Do not hardcode one Minecraft protocol version.
- Use `oidc-provider` for OAuth 2.0/OIDC authorization and token behavior.
- Use PostgreSQL through Prisma and Redis through the shared Redis client.
- Derive OpenAPI 3.1 from Fastify route schemas. Do not maintain a separate hand-written contract.

## Verification protocol

The verification flow is fixed:

1. A client sends a standard authorization request to `GET /oauth2/authorize`, including
   `response_type`, `client_id`, exact `redirect_uri`, `scope`, `state`, and S256 PKCE parameters.
2. A custom provider interaction generates a short, unique code without visually ambiguous
   characters (`0`, `O`, `1`, `I`, and lowercase `l` are forbidden). Store only the required
   verification record in Redis, keyed so it can be found from the interaction/session and from the
   code, with a five-minute TTL.
3. The interaction page tells the user to connect to `<code>.craftlogin.com`.
4. The ghost server reads `server_host` from the incoming handshake and extracts the leftmost code.
   Normalize and validate host input before lookup, including the optional Minecraft handshake port
   suffix. A missing or expired code receives a clear, non-technical disconnect message.
5. Continue the standard `minecraft-protocol` online-mode login sequence. Mojang/Microsoft session
   authentication is the identity security boundary; do not add custom anti-spoofing schemes.
6. After successful login, atomically consume the verification code, associate the authenticated
   UUID and username with its pending interaction, upsert the user, mark the interaction resolved,
   then present the void world and disconnect with a clear success message. The disconnect must be a
   play-state kick sent after the Join Game packet; a login- or configuration-state disconnect is
   dropped by the client and surfaces to the player as a generic connection error. Online-mode joins
   also deliver a short confirmation code and the name of the requesting application inside this
   encrypted disconnect message, and the verified record stores that code server-side: it binds the
   browser interaction to the physical player who joined, so a relaying proxy cannot harvest an
   identity it cannot read. The confirmation code must never appear in status polling, public APIs,
   page markup, or logs.
7. A connection to the bare base domain enters the public void lobby, which renders an empty world,
   answers chat, and accepts the verification code typed into chat as a bare code, a pasted
   `<code>.craftlogin.com` subdomain, or a `/verify <code>` command. Chat entry uses the same
   normalization, the same atomic claim, and the same identity source (the online-mode-
   authenticated connection) as the handshake path; chat is only a transport for the code, never a
   source of identity. Code attempts share the lobby chat cooldown, and a failed attempt keeps the
   player in the lobby so they can retry. Every lobby session is bounded by a lifetime timeout and a
   connection cap.
8. The accessible interaction page progressively enhances its initial server-rendered content with
   bounded polling, a short starting interval, and exponential backoff.
9. A resolved verification never completes silently: every method (online-mode join, skin marker,
   Microsoft OAuth) converges on the same server-rendered confirmation screen that shows the
   verified Minecraft username and avatar. The user must explicitly continue, which triggers the
   atomic `verified` → `finalizing` claim, or reject the identity ("not you"), which atomically
   discards the record, drops any pending skin challenge, and re-issues a fresh code. Records
   resolved by an online-mode join additionally carry a confirmation code shown only in the game,
   and continuing requires echoing it; wrong guesses are counted per record and exhaust the
   verification after a bounded number of attempts. Skin and Microsoft records carry no code and
   continue with a bare confirm. The decision is a server-side state transition, never client-side
   JavaScript alone; a finalization claim must always win over a concurrent reset.
10. A resolved interaction resumes `oidc-provider`, which completes the standard authorization code,
    token, and `/api/users/@me` flow.

Microsoft OAuth verification is a third convenience path with these fixed constraints:

- Request exactly `XboxLive.signin` from the personal-accounts endpoint with S256 PKCE and
  `prompt=select_account` so players with multiple Microsoft accounts always choose the account.
  Never request `offline_access`, Graph, profile, or email scopes, and never implement token
  renewal.
- Exchange the authorization code through Xbox Live and XSTS using relying party
  `rp://api.minecraftservices.com/`, then obtain a Minecraft access token.
- Require a `game_minecraft` or `product_minecraft` entitlement before requesting the Minecraft
  profile. A missing Java entitlement fails verification and never resolves the OIDC interaction.
- Microsoft access/refresh tokens, Xbox Live tokens, XSTS tokens, Minecraft access tokens, Xbox user
  hashes, and Microsoft account identifiers may exist only in request memory. Never write them to
  Redis, PostgreSQL, logs, files, caches, cookies, or error details.
- The Microsoft module passes `{ uuid, username, verifiedVia: "microsoft-oauth" }` to shared
  resolution. Storage receives only the canonical UUID and username; the temporary interaction may
  additionally carry `microsoft_oauth` solely to produce OIDC `acr=urn:craftlogin:microsoft-oauth`
  and `amr=microsoft_oauth`; never persist a provider linkage, edition field, method-specific
  timestamp, or verification history on `User`.
- Keep the Microsoft client ID and optional confidential-client secret in the existing environment
  configuration. A secret is server-only and must never enter browser code.
- Show Java ownership only in the immediate no-store callback result. Do not add a persisted edition
  column without explicit approval.

Never log verification codes, authorization codes, access/refresh tokens, client secrets, cookie
values, or password-equivalent material.

## OAuth and session security

- Require PKCE with `code_challenge_method=S256` for every confidential and public client.
- Require and validate `state` on every client callback flow. CraftLogin validates protocol inputs;
  integrating clients remain responsible for binding callback state to their initiating session.
- Redirect URIs are exact matches and may not contain wildcards.
- Authorization codes are single-use, expire after approximately 60 seconds, and are consumed with
  an atomic Redis operation or database transaction—never read and then deleted separately.
- Treat verification codes and refresh tokens with the same race-safety requirement. Concurrent
  redemption must have exactly one winner.
- Hash confidential-client secrets with Argon2 before persistence. A `null` `clientSecretHash`
  identifies a public client, which cannot safely possess a secret and must use PKCE.
- Persist only refresh-token hashes, never plaintext refresh tokens. Revocation and rotation must be
  transactional.
- Rate-limit `/oauth2/token`, `/api/apps`, and verification-status requests.
- OAuth client registration is open to every player but never anonymous. The first Developer Console
  sign-in with an online-mode or Microsoft session creates the developer record. `/api/apps` and the
  console require a current session of a developer who is not blocked, plus CSRF protection for
  state-changing requests. The administrator role is never self-service. Verification is a manual
  administrator decision and a trust label only: it never authorizes a request, never grants a
  scope, and must stay enforced by conditional writes so concurrent requests and decisions have
  exactly one winner.
- The final administrator cannot be removed, blocked or demoted. Preserve this invariant with a
  serializable database transaction; a read followed by a separate write is insufficient.
- The optional `DEVELOPER_OWNER` environment variable (a UUID in production, because names can
  change hands; a Minecraft name or UUID elsewhere) designates the operator account: it is
  re-granted as a verified administrator on every boot, which also lifts a block, cannot be demoted,
  blocked or revoked while configured, owns the seeded Developer Console client, and drives the
  landing-page avatar showcase. Removing the variable stops protection but does not strip a
  previously granted role.
- Session cookies are signed, `HttpOnly`, `Secure`, and `SameSite=Lax`. Rotate session identifiers
  after authentication or another privilege change. Enforce sliding expiry and a separate absolute
  lifetime.
- Record session IP address and user agent only as anomaly signals. An IP change alone never
  invalidates a session.
- Production deployments require TLS at the public edge and trusted-proxy configuration that matches
  the actual proxy topology.
- Accepted risk: third-party cape lookups fetch bounded, PNG-validated images, but the OptiFine
  provider is cleartext HTTP because `s.optifine.net` serves no TLS. Image-content substitution is
  the only exposure; cleartext fetching must never extend to credential-bearing traffic.
- Cape and texture PNGs are additionally IHDR-dimension bounded (2048 px per side) at the provider
  boundary and before canvas decode, so a crafted small file cannot force a huge allocation.

## Data and validation

The core Prisma models are:

- `User`: Minecraft UUID primary key, current username, first verification time, and last
  verification time. Do not add email, password, or unrelated PII.
- `App`: internal ID, public client ID, nullable secret hash for public-client support, display
  name, exact-match redirect URI array, creation time, nullable developer ownership for legacy or
  deliberately unassigned clients, the skin verification opt-in, and the optional verification
  request note/timestamp plus the verification timestamp.
- `Developer`: Minecraft UUID, developer/admin role, creation time, an optional verification
  timestamp, and an optional block time. It is an access record, not a second identity profile, and
  must not gain email, password, or unrelated PII. A blocked row outlives account deletion.
- `RefreshToken`: token hash, client ID, user UUID, expiry, optional revocation time, and the
  minimum provider-managed payload/index data required to implement the `oidc-provider` adapter
  contract. The raw token identifier must never be persisted.

Validate all untrusted input at its boundary with Fastify JSON Schema and, where domain parsing is
needed, Zod. Reject invalid input without coercion. Every route must declare request and response
schemas. Use one shared error envelope: `{ "error": { "code": string, "message": string } }`.
Implement typed application errors and one centralized Fastify error handler. Let the centralized
handler process awaited route failures; never create floating promises or unhandled rejections.

Use transactions, unique constraints, conditional writes, or atomic Redis commands whenever two
requests can mutate or consume the same state. Application-process locks are insufficient because
production may run multiple instances.

## Interaction UI and API documentation

The verification page must use semantic HTML, a correct heading hierarchy, visible keyboard focus,
sufficient contrast, and useful initial content without JavaScript. Polling is progressive
enhancement and must stop after a bounded number of attempts.

Extract all visible strings, including Minecraft disconnect reasons and API-safe public messages,
into translation resources from the start. Ship English as the fallback even if no other locale is
available.

Generate OpenAPI 3.1 from the same Fastify schemas that validate requests. Commit the generated
`openapi.yaml` as a reference artifact. Expose Swagger UI at `/docs` only outside production.

## Code conventions

- One module has one clear responsibility; avoid catch-all utility and service files.
- Prefer explicit dependency injection and narrow interfaces at process boundaries.
- Keep async failures observable. Await promises and route errors through typed/centralized
  handling.
- Comments explain non-obvious invariants, concurrency choices, protocol quirks, or safety. Do not
  narrate obvious operations.
- Use structured logs. Redact sensitive fields at the logger boundary before an object can be
  serialized.
- Do not disable lint rules globally. A local suppression requires a safety or compatibility reason
  on the suppression line.
- The root dependency overrides select patched transitive releases for Prisma CLI and
  `minecraft-protocol` dependencies. Re-test their consumers and run `npm audit` before changing or
  removing an override.
- Tests must be deterministic. Use unit tests for parsing and domain transitions, integration tests
  for Redis/PostgreSQL atomicity and adapters, and protocol/API tests for external behavior.
- Preserve unrelated working-tree changes. Never discard contributor work to make a task easier.

## Local development

Install Node.js 24, then install dependencies:

```sh
nvm use
npm install
```

Start the PostgreSQL and Redis services with an explicit development-only database password:

```sh
POSTGRES_PASSWORD=craftlogin-dev-only docker compose up -d postgres redis redis-cache
```

Export matching local connection values, apply migrations, and start both public listeners through
the shared composition root:

```sh
export DATABASE_URL='postgresql://craftlogin:craftlogin-dev-only@localhost:5432/craftlogin?schema=public'
export REDIS_URL='redis://localhost:6379'
npm run db:migrate:deploy
npm start
```

The listeners can still be isolated during focused development:

```sh
npm run start:api
npm run start:mc
```

Bootstrap the first Developer Console administrator only from a trusted shell after migrations:

```sh
npm run admin:grant -- <canonical-minecraft-uuid>
```

The Developer Console and OIDC interactions require HTTPS because their cookies are always `Secure`.
Do not weaken this for local development; use a trusted local TLS reverse proxy and set
`HTTP_TRUST_PROXY=true` only while the HTTP listener is bound behind that controlled proxy.

The local development connection values in `prisma.config.ts` match the command above. They are
development-only credentials, not production secrets. Native PostgreSQL installations may use a
different password as long as `DATABASE_URL` matches. Create and apply a development migration once
a stage intentionally introduces migrations:

```sh
npm run db:generate
npx prisma migrate dev --name descriptive_name
```

Run the complete local quality gate:

```sh
npm run check
```

Individual checks are available as `npm run format:check`, `npm run lint`, `npm run typecheck`,
`npm run db:validate`, and `npm test`. Use `npm run format` to format supported source files and the
Prisma schema. `npm run openapi:generate` regenerates the committed OpenAPI 3.1 document directly
from Fastify route schemas; the complete gate rejects drift. Run the atomic Redis and PostgreSQL
adapter suites against isolated local services:

```sh
TEST_REDIS_URL=redis://localhost:6379 npm run test:integration:redis
TEST_DATABASE_URL='postgresql://craftlogin:craftlogin-dev-only@localhost:5432/craftlogin_test?schema=public' npm run test:integration:postgres
```

The PostgreSQL suite empties whole tables. Create and migrate a separate database for it, and never
point it at the development database; suites that wipe refuse a name without `test`.

## Deployment rules

The Compose topology contains the combined HTTP/Minecraft application, PostgreSQL, and Redis with
health checks and a named PostgreSQL data volume. The application image uses a multi-stage
Dockerfile, a distroless final image with no shell or package manager, and a non-root runtime user;
container commands therefore invoke `/nodejs/bin/node` directly. Its direct PID 1 composition root
shares one Prisma client and one Redis client between the listeners. Container startup applies
committed Prisma migrations with `prisma migrate deploy`, which is safe and idempotent; it never
uses `migrate dev` or `db push` in production. `/health` is a readiness endpoint and must continue
to check both PostgreSQL and Redis rather than reporting process liveness alone.

Document every environment variable in `.env.example`, commit no secrets, and keep production
defaults fail-closed. Maintain the root `README.md`, MIT `LICENSE`, generated `openapi.yaml`, and
this guide as required repository artifacts. The README must clearly state that CraftLogin is not
affiliated with Mojang or Microsoft.

## UI fixture verification

Every page renderer and stylesheet is a pure string export with no environment dependencies, so an
isolated fixture server can serve all page families plus the `public/` assets (fonts, brand images,
the pictures of the void) without `.env`, PostgreSQL, Redis, or real authentication. Browser checks
can run through `@playwright/test` installed outside the repository driving an installed Edge or
Chrome via `executablePath` (`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`); keep fixture servers and such
tooling out of the work tree.

## Audit hardening invariants (2026-10-07)

- `OidcGrant` is the durable revocation authority, including authorization without offline access.
  Refresh-token issuance locks the active grant row; Redis token reads also check the grant. Revoked
  grant rows remain tombstones until expiry. Never resurrect them on adapter upsert.
- Reject sender-constrained tokens at the custom Bearer-only user API; use provider userinfo for
  DPoP.
- Enforce the absolute session lifetime on adapter reads and writes independently of clock
  tolerance.
- Skin resolution atomically checks ownership of both the skin challenge and primary verification.
- Shared session index expiry may extend but never shrink when touching an older session.
- Image/profile Redis is a separate evictable instance; authentication Redis uses noeviction.
- Reject upstream redirects. Bound expensive work, queued work, response bytes and database pools.
- Normalize source addresses, keep limiter keys distinct, and apply per-source admission before
  global admission.
- Forwarded proxy headers reaching the raw OIDC bridge must come from Fastify's trusted topology
  resolution.
- CI must run isolated PostgreSQL and Redis integration suites and fail on high/critical image
  findings.

## Identity and crash hardening invariants (2026-10-30)

- Skin verification is a per-client, server-side opt-in that fails closed and never applies to the
  Developer Console. `acr_values` can only narrow the methods offered; the browser carries it, so it
  can never enable a method.
- A session that does not satisfy `acr_values` must verify again. `acr` and `amr` stay in every ID
  token, and the console checks `sub` and `amr` from the token response itself.
- Consuming an authorization code keeps the artifact readable with `consumed` set, so a replay
  reaches `oidc-provider` and revokes the grant.
- Changing a verified application's redirect URIs or icon clears the verified label for every actor.
- The sign-in page names the redirect host, and the in-game success message names the sign-in host.
- Forward only the issuer host to `oidc-provider`; discovery and resume URLs are built from it.
- Every Minecraft connection runs under `installConnectionGuard`: a throwing packet listener or an
  invalid frame ends that connection only. Inbound frames are bounded, compression stays off because
  the library inflates without an output limit, and connections must reach the world within a
  timeout.
- Do not add an `uncaughtException` handler to hide a failure; fail fast and let the restart policy
  act.

## Assurance and capacity invariants (2026-12-24)

- First-party surfaces that act on the whole account (`/account`, the Developer Console) require an
  online-mode or Microsoft session. Any new consumer of the provider session must check `acr`.
- Every authorization parameter is length-bounded before storage, and `RedisOidcAdapter` refuses
  oversized records of the models anonymous requests create. Bound bytes, not only request counts.
- Overload is never reported as a wrong credential, and one source may hold only part of the Argon2
  queue. Do not cap by client id alone: the id is public.
- Console token exchanges are charged to the visitor's address, never to loopback.
- An approval names the application revision the administrator saw. Every write that changes
  redirect URIs or the icon, including its removal, increments the revision.
- The seeded first-party clients (`FIRST_PARTY_CLIENT_IDS`) are not editable or removable through
  the console or the API.
- Verification uses its own Mojang client; anonymous lookups have a per-minute upstream allowance.
- Blocking a developer or deleting an account revokes all of that user's console sessions.
- Request targets are reduced to origin form before routing, so only the issuer names the host.

## Open registration and sign-in invariants (2026-12-25)

- `DeveloperAccessRepository.find` returns nothing for a blocked developer, so every check fails
  closed. `ensure` may only insert: it never changes a role, a label or a block. Only `grant` and
  `unblock` lift a block; account deletion does not. `grant` is for `DEVELOPER_OWNER` and the
  command line. The console uses `setRole`, which refuses a blocked developer inside its
  transaction.
- Account deletion is one serializable transaction, `deleteAccount`: the user, the developer record
  and the applications that are not verified go together or not at all. Verified applications lose
  their owner. The records of a blocked developer, the configured owner and the final administrator
  stay with their applications. Console sessions end before and after it, and the provider session
  ends last, so a player can repeat a deletion that failed. A failure after the commit says that the
  account is gone and only the sign-out is open. The button on that page ends sessions and never
  deletes, because the player may have a new account by then.
- Serializable transactions that conflict wait a random, growing time before they start again. Only
  `RETRY_WINDOW_MS` ends the attempts, not their number.
- A player has at most `MAX_SESSIONS_PER_PLAYER` console sessions; the script that adds one drops
  the oldest. No session script may read or remove more than one batch of an index, because every
  other visitor waits for it.
- All console routes and `/api/apps` share `consoleRateLimit` per address, besides their own limits.
- A block stops the developer's applications at one place, `PostgresClientAdapter.find`, and the
  Bearer API rejects tokens whose client no longer resolves. The public icon and the CORS allowlist
  apply the same rule, and pages show a monogram instead of a stopped icon (`servesIcon`).
  First-party clients are exempt.
- A developer may own at most `MAX_APPS_PER_DEVELOPER` applications; administrators are exempt. The
  creating transaction locks the Developer row and checks the limit and the block again. Lock order
  is User, Developer, App.
- Names that read as CraftLogin are reserved for administrators, names of first-party clients for
  nobody. Compare with `lookAlikeKey`, never with plain equality. Every new name passes the allowed
  set in `app-name.ts`: one living alphabet in each word, digits, spaces and simple punctuation, and
  no web address. The reserved-name check reads the whole name. Extend the allowed set only with
  letters whose Latin look-alikes `lookAlikeKey` knows, and with signs that it ignores. The
  exclamation mark is the exception: the name checks read it as a sign and as the letter l.
  Invisible joiners pass only where the domain-name rule (CONTEXTJ) allows them. Stored names and
  redirect lists from before these rules keep working.
- The Join Game packet has to serialize with the values of production for every version the library
  accepts, also for releases between the ones it lists. A packet that throws leaves the player
  without the confirmation code while the browser waits for it. The same happens with a character of
  four UTF-8 bytes in NBT text, so `createNbtTextComponentValue` replaces them.
- Application names are untrusted text in the game. The disconnect message starts with the
  confirmation code and the host; the name follows on its own line, shortened and in quotes.
- The redirect URIs of one application have at most `REDIRECT_URIS_MAX_BYTES` together, and pages
  that do not show them do not load them. The CORS allowlist reads distinct origins, not lists. A
  slow or failed scan never fails a request: known origins are served from the last result.
- An equal form sent again to the console within 10 seconds answers with the application of the
  first one, inside the transaction that holds the Developer row, and stores a new secret. Creations
  of one session wait for each other in the order of arrival. `/api/apps` always creates.
- Overlapping secret resets have one winner through a condition on the old hash, and the console
  answers them in the order of arrival. Never hold a transaction or a row lock while hashing.
- Saving the stored redirect list again changes nothing, so it keeps the verified badge.
- Creating and deleting an application leaves an audit entry with `actorUuid`, `appId` and
  `clientId`, from the console and from `/api/apps`.
- Every rule about the console client covers `FIRST_PARTY_CLIENT_IDS`: no edits, no secret, no skin
  sign-in, no verification changes, and never stopped by a block.
- Each first-party client has its own transaction cookie and callback. The account sign-in creates
  no developer record and no console session and keeps no token. A failed or cancelled first-party
  sign-in stops at a page; it never restarts itself.
- A sign-in request lives 10 minutes. The verification code, the resolved record and the skin
  challenge live 5 minutes each and are never extended by it. Raising the request lifetime raises
  the Redis memory one address can hold, so `authorizeRateLimit` has to shrink with it. Starting the
  skin method replaces the code only when it is about to run out. A marked skin that is worn after
  the code ran out keeps its challenge, which then resolves the next code.
- A session record without an account belongs to nobody: it lives 5 minutes, obeys the size limit of
  the other anonymous records, and has its own `logoutRateLimit`. Sign-out parameters are bounded
  before `oidc-provider` sees them, because it stores `state` for everyone.
- `ProviderInteractionGateway` resolves the client and its redirect URI again on every step. Without
  them the page, its status and every form end at the page that says the request is no longer
  active.
- A repeated submit continues to the stored result only through the `finalized` state and the
  interaction cookie. "Not you" and Cancel remove that state, also when they arrive during a claim,
  so nothing repeats a rejected identity. The running claim itself still wins.
- A browser shows the answer to the last click, so a form that was sent twice must not report
  something else the second time. A sign-out without a session ends at its result page, never at a
  sign-in. A repeated account switch finds the interaction by its signed cookie alone, but only
  while it has no answer, its session is gone and the browser has not signed in again. A repeated
  account deletion is recognised by a note that Redis keeps for five minutes under the hash of the
  ended session's ID, so the session cookie goes away only with the page that reports the deletion.
- A request that permits no available method ends at the page that says it cannot continue.
- Only the confirm and consent steps have a control that grants access. What the application
  receives stands before that control in the markup. The return host and whether CraftLogin verified
  the application are plain, visible lines on every step.
- A failed skin start returns to the sign-in page and never reveals whether another interaction
  exists.
- Errors on page addresses are pages for browsers, also on the authorization, resume and sign-out
  routes below `/oauth2`. The other `/oauth2` routes, `/api`, `/.well-known`, `/health` and every
  client that does not ask for HTML get the JSON envelope. A page shows only the public message, one
  way back and, for a limit, how long it still lasts.
- Pages that report an outcome or ask one question use `renderMessageCard`. A real next step is the
  filled button. A way back is outlined, and the link home is always `HOME_ACTION`.
- Declining a provider sign-out is a link. Submitting the provider's form, even without a
  confirmation, disconnects the application that asked.
- Administrator lists are paged and searchable, and take names from one batched query. Never load
  all applications or developers, and never ask Mojang once per row. The limit for small faces and
  the avatar queues hold full pages (`ADMIN_PAGE_SIZE`), also when no face is cached.
- Names and notes typed by developers are rendered inside `<bdi>`, so a reviewer sees them in the
  same order as a player does.
- Headings, controls, navigation and labels are set in the pixel fonts CraftLogin Sans and
  CraftLogin Mono, at 18px or more so that their cells stay whole. Longer text, small text and code
  are set in Geist and Geist Mono. The pixel fonts are modified versions of Pixeloid with their own
  names, because the licence reserves the original one. Font, picture and preview-card file names
  carry a content hash.
- Nothing is round. Frames use `pixelFrame` with `--edge` from `src/api/ui/pixel.ts`, and a rule
  with a frame sets `background-color`, never the `background` shorthand. Motion runs in steps and
  only when the visitor allows it.
- The island is a world of voxels in `scripts/void-scene/`, where a voxel is one pixel of a skin.
  The script lights it with traced rays and leaves a hole for the portal, which turns behind the
  picture. `scripts/pixel-scene.ts` draws the stars and the hover mask. Change the code and run
  `npm run assets:generate`, never the pictures. Do not use AI-generated illustrations.
