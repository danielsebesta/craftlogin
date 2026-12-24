# Self-hosting CraftLogin

## Requirements

- Docker with the Compose plugin, or Node.js 24 with PostgreSQL 18 and Redis 8
- A public HTTPS origin, wildcard DNS for `MC_BASE_DOMAIN`, and TCP port 25565 reachable by
  Minecraft clients
- A Microsoft Entra application approved for the Minecraft: Java Edition Game Service APIs (required
  only for the `microsoft-oauth` method; the other two work without it)

## Container deployment

```sh
cp .env.example .env   # fill every required blank; POSTGRES_PASSWORD must match DATABASE_URL
docker compose up --build -d
```

Every variable is documented in [`.env.example`](../.env.example). Generate the two required secrets
and treat them as production secrets:

```sh
# OIDC_COOKIE_KEYS — two distinct keys, comma-separated
node --input-type=module -e "import { randomBytes } from 'node:crypto'; console.log([randomBytes(32).toString('hex'), randomBytes(32).toString('hex')].join(','))"

# OIDC_JWKS — private RSA key set
node --input-type=module -e "import { generateKeyPairSync, randomUUID } from 'node:crypto'; const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); console.log(JSON.stringify({ keys: [{ ...privateKey.export({ format: 'jwk' }), alg: 'RS256', kid: randomUUID(), use: 'sig' }] }))"
```

The runtime image is distroless (no shell or package manager) and runs as a non-root user. Its
entrypoint applies committed migrations via `prisma migrate deploy`, the healthcheck calls `/health`
(live PostgreSQL + Redis), and PostgreSQL/Redis stay loopback-bound.

### Microsoft OAuth

Register `${OIDC_ISSUER}/interaction/microsoft/callback` as the Microsoft app's exact redirect URI.
Minecraft Services returns `403` until the app ID passes Microsoft's AppID review
(`/.well-known/microsoft-identity-association.json` is served automatically).

### TLS and proxies

Terminate TLS at a trusted reverse proxy, forward `OIDC_ISSUER` to the HTTP port and Minecraft TCP
untouched, and set `HTTP_TRUSTED_PROXIES` to the proxy IP addresses or CIDRs (comma separated). The
HTTP port is loopback-bound by default (`HTTP_BIND_ADDRESS=127.0.0.1`). Keep
`HTTP_TRUST_PROXY=false` when using the explicit list; the legacy `true` option is only safe behind
a controlled proxy with no untrusted direct path. The proxy must overwrite forwarded headers. The
OIDC bridge uses Fastify's validated client address and scheme.

Let the proxy buffer request bodies, or give them a read timeout, and limit connections per client.
The application closes a request that is not fully received within 60 seconds and accepts at most
128 KiB per body and 4,096 connections, but the proxy is the better place to stop slow clients.

### Redis and PostgreSQL

Authentication Redis has a 320 MiB `noeviction` budget in a 512 MiB container. A separate
`redis-cache` service uses a 320 MiB `allkeys-lru` budget for images and profiles. Production
requires `CACHE_REDIS_URL` to reference a separate Redis server, not another database on the auth
server. For local host processes use `CACHE_REDIS_URL=redis://localhost:6380`.

`DATABASE_POOL_MAX` defaults to 10 connections **per process**; budget the sum across replicas and
leave capacity for migrations and operations.

### Operator account

`DEVELOPER_OWNER` optionally pins an operator account that cannot be demoted and is re-granted
administrator on every boot. Production requires it, when set, to be a UUID: a name can change
hands. A name stops production startup, and outside production an unresolved name does too.

## Capacity and overload

Token/PAR/introspection/revocation share 6,000 admitted requests/minute across replicas and a
1,200/minute source-address limit; rejected source traffic does not drain the shared allowance.
Authorization and public OIDC routes have independent 2,400/minute source limits. Polling is limited
per interaction and source address, with a coarse 30,000/minute source ceiling, so users behind one
NAT do not share a 120/minute bucket. Argon2 runs at most four jobs with 32 waiting per process, and
one address may hold at most 16 of those places; overload answers `503 temporarily_unavailable`.
Avatar rendering runs two jobs with 32 waiting; at most 256 distinct avatar requests are in flight.
Public upstream requests are deduplicated, bounded to eight active and 32 waiting per
provider/client, size limited, and use short backoff on failure. Redirects are rejected, including
for the intentionally HTTP-only OptiFine provider. These are admission limits, not measured
production throughput guarantees.

Before sizing for 500–800 simultaneous users, run a staging test with warm and cold image caches,
shared-NAT polling, login bursts, refresh rotation, revocation and unavailable upstreams. Record
p50/p95/p99 latency, 429/503 rates, event-loop delay, RSS, Redis memory/evictions and database pool
waits. Include sustained traffic for at least 15 minutes and verify recovery after overload. Local
regressions cover 800 simultaneous polling interactions and bounded work admission; they do not
measure end-to-end production capacity or Microsoft/Mojang quotas.

Avatar, skin and profile routes share 300 requests/minute per source address, besides their own
limits. Anonymous lookups send Mojang at most 300 requests/minute per process and origin. Skin
verification uses a separate client, so that traffic cannot put it into a cooldown. Mojang still
sees one source address for both.

## Upgrade notes

### Security migration (2026-12-24)

Apply `20261224160000_app_revision` (additive). Things that change for users and clients:

- `/account` needs a join or Microsoft sign-in. A skin sign-in no longer opens it.
- Authorization parameters are limited to 2,048 characters each and 6,144 in total.
- A client whose secret cannot be checked because of overload gets `503` instead of `401`.
- The seeded Developer Console client can no longer be edited or deleted.
- `NODE_ENV=development` with a public `OIDC_ISSUER` refuses to start without `OIDC_COOKIE_KEYS`.

### Security migration (2026-10-30)

Before deploying: replace a `DEVELOPER_OWNER` name with the account's UUID, and apply
`20261030120000_app_skin_verification_opt_in`. Skin sign-in becomes off for every existing client
until its developer opts in again from the console. `/api/users/@me` gains `clientId`, the client
the token was issued to. Console sessions created through a skin sign-in before this release stay
valid until they expire; revoke them from the console or flush them if that matters to the
deployment. Stop all old replicas before starting the new version: an old replica ignores the new
consumption marker, so it could redeem an authorization code a new replica already consumed.

### Security migration (2026-10-07)

Stop all old application replicas before applying `20261007160000_durable_grants` and starting the
new version. Existing Redis grants are intentionally not imported. Existing authorizations and
refresh tokens require fresh authorization; identities, clients and developer roles remain intact. A
rolling deployment mixing old and new adapters is unsupported. `/account` now includes grants
without `offline_access`, and revocation invalidates tokens even when refresh rotation is racing.
The custom `/api/users/@me` accepts ordinary Bearer tokens only. Sender-constrained DPoP tokens must
use the provider's `/oauth2/userinfo` endpoint with a valid DPoP proof.

See also the [security runbook](security-runbook.md) for key rotation and incident handling.
