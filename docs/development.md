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

OAuth client registration is never anonymous. Bootstrap the first administrator by Minecraft name or
canonical UUID:

```sh
npm run admin:grant -- Notch
```

Then open `/developers`. The console is a first-party OIDC client on the standard authorization flow
— there is no parallel login. Administrators manage developer roles and application verification
labels; developers create public or confidential clients with 64×64 PNG icons and opt them in to
skin sign-in. Changing a verified application's redirect URIs or icon clears its verified label for
every actor, including administrators, so the change goes through review.

## Quality gates

```sh
npm run check                  # format, lint, typecheck, schema validation, OpenAPI drift, unit tests
TEST_REDIS_URL='redis://localhost:6379' npm run test:integration:redis
TEST_DATABASE_URL='<isolated-test-db-url>' npm run test:integration:postgres
npm run openapi:generate       # regenerate openapi.yaml after schema changes
```

The PostgreSQL suite deletes rows globally; point `TEST_DATABASE_URL` at a disposable database.
