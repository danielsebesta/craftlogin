# Developing CraftLogin

Contributor rules, architecture and security invariants live in [AGENTS.md](../AGENTS.md). Read it
before changing verification, OAuth or session code.

## Local setup

```sh
nvm use
npm install
POSTGRES_PASSWORD='craftlogin-dev-only' docker compose up -d postgres redis redis-cache
export DATABASE_URL='postgresql://craftlogin:craftlogin-dev-only@localhost:5432/craftlogin?schema=public'
export REDIS_URL='redis://localhost:6379'
export MICROSOFT_OAUTH_CLIENT_ID='your-personal-accounts-application-id'
npm run db:migrate:deploy
npm start
```

`npm start` runs the HTTP/OIDC service and the Minecraft ghost server in one process
(`npm run start:api` / `npm run start:mc` run them separately). The landing page is at
<http://localhost:3000/>, the integration guide at `/docs/`, Swagger UI at `/docs/swagger/` outside
production.

## Local HTTPS

Interactions and the Developer Console use `Secure` cookies and need HTTPS even locally. Terminate a
trusted certificate at a loopback proxy and use a wildcard-friendly dev domain:

```sh
export OIDC_ISSUER='https://localhost:3443'
export HTTP_HOST='127.0.0.1'
export HTTP_TRUST_PROXY='true'
export MC_BASE_DOMAIN='127.0.0.1.nip.io'
npm start

# After trusting Caddy's local CA:
caddy reverse-proxy --from https://localhost:3443 --to http://127.0.0.1:3000
```

## Developer Console

Registration is open but never anonymous. Any player who signs in to `/developers` by joining the
server or with Microsoft becomes a developer and can own up to 25 applications. The administrator
role is granted only by another administrator, by `DEVELOPER_OWNER`, or from a trusted shell with a
Minecraft name or canonical UUID:

```sh
npm run admin:grant -- Notch
```

The command also lifts a block on that account. A container deployment needs a
[different command](self-hosting.md#operator-account).

The console and the sign-in on `/account` are first-party OIDC clients on the standard authorization
flow. There is no parallel login. Developers create public or confidential clients with 64×64 PNG
icons and opt them in to skin sign-in. Administrators change roles, decide about verified badges and
block or unblock developers. A block ends the developer's console sessions and stops their
applications until an administrator lifts it.

Changing a verified application's redirect URIs or icon clears its verified badge for every actor,
including administrators, so the change goes through review. The badge is never a permission.

## Quality gates

```sh
npm run check                  # format, lint, typecheck, schema validation, OpenAPI drift, unit tests
TEST_REDIS_URL='redis://localhost:6379' npm run test:integration:redis
TEST_DATABASE_URL='<url-of-a-test-database>' npm run test:integration:postgres
npm run openapi:generate       # regenerate openapi.yaml after schema changes
```

The PostgreSQL suite empties whole tables. Point `TEST_DATABASE_URL` at a separate, disposable
database. The suites that wipe tables refuse a database whose name does not contain `test`.
