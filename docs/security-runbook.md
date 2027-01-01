# Security runbook

Operational procedures for secret rotation, incident signals, and recovery. All commands assume a
production deployment managed through environment variables; never commit rotated material to the
repository.

## Secret rotation

### OIDC cookie keys (`OIDC_COOKIE_KEYS`)

Format: comma-separated list, minimum two distinct values, each at least 32 characters. The first
key signs new cookies; every listed key verifies existing ones.

1. Generate a key: `openssl rand -base64 48` (or
   `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`).
2. **Prepend** the new key: `OIDC_COOKIE_KEYS=<new>,<old-a>,<old-b>`.
3. Rolling-restart all instances. Existing sessions stay valid.
4. After the longest session lifetime has passed (interaction cookies are temporary; the
   `__Host-craftlogin_session` developer cookie is bounded by its absolute lifetime), drop the old
   keys so the list returns to two entries.

An emergency rotation that invalidates everything is acceptable during a confirmed compromise:
replace all keys at once, which logs out every session.

### Token signing keys (`OIDC_JWKS`)

Format: JSON `{"keys":[<JWK>, ...]}` containing private RSA/EC keys.

1. Generate a new key with a unique `kid`, `use: "sig"`, and `alg: "RS256"`.
2. Add it to the array alongside the existing key(s) and rolling-restart. `oidc-provider` publishes
   every key in `/oauth2/jwks`, so verifiers pick up the new key automatically while old tokens
   still validate.
3. After the longest access-token/ID-token lifetime has passed, remove the old key and restart
   again.
4. On confirmed key compromise: replace the set entirely and restart. Outstanding tokens fail
   validation immediately; clients must re-authenticate.

### Microsoft OAuth secret (`MICROSOFT_OAUTH_CLIENT_SECRET`)

1. Create a second client secret in the Entra app registration.
2. Update `MICROSOFT_OAUTH_CLIENT_SECRET` to the new value and restart.
3. Delete the old secret in Entra only after all instances run the new value. Rotating while
   instances differ breaks the `microsoft-oauth` verification path but does not affect the Minecraft
   or skin-marker paths.

### Database and Redis credentials

- `DATABASE_URL` carries the Postgres password. Rotate in Postgres, update the secret,
  rolling-restart. Old-password overlap requires keeping both roles or accepting a brief window of
  failed connections.
- `REDIS_URL` embeds the optional Redis password (`redis://:<password>@host`). Compose runs Redis
  with persistence disabled; rotate the `requirepass` value and the URL together, then restart app
  and Redis.

## Incident signals

Structured log events worth alerting on (all emitted via pino):

| Event                                                  | Meaning                                                  | Response                                                            |
| ------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------- |
| `developer_session_signal_changed`                     | Session IP/UA changed mid-life                           | Investigate possible session theft; revoke via console session list |
| `developer_session_revoked`                            | Console session remotely revoked                         | Expected during incident response; confirm the actor                |
| `csp_violation`                                        | Browser reported a CSP violation via `/api/csp-report`   | Check for an escaping regression or injected markup                 |
| `developer_app_deleted`, `admin_*`, `developer_app_*`  | Audited console mutations (`audit: true`)                | Correlate with expected admin activity                              |
| `developer_self_registered`                            | A player became a developer at the first console sign-in | Normal. Look closer at a sudden burst                               |
| `admin_developer_blocked`, `admin_developer_unblocked` | An administrator blocked or unblocked a developer        | Confirm the actor and the reason                                    |
| 429 spikes                                             | Rate-limit pressure                                      | Check source IPs; consider edge rules before raising limits         |

## Incident response

Classification guides severity; timelines below are the regulatory ceilings, not targets.

| Class                | Examples                                                                   | Deadline                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Significant          | Confirmed credential/session compromise, durable-data loss, service outage | NIS2: early warning to the competent CSIRT/authority within **24 h**, full incident notification within **72 h**, final report within **1 month** |
| Personal-data breach | Exposure of Minecraft UUID/username pairs, token rows, or session records  | GDPR Art. 33: supervisory-authority notification within **72 h** of becoming aware; document the breach even when notification is not required    |
| Minor                | Anomaly signals that resolve as false positives                            | Log and close; no external deadline                                                                                                               |

Operational notes:

- Record the timeline of every significant incident: detection time drives both deadlines.
- A GDPR breach that likely risks individual rights also requires informing affected users (Art.
  34); the operator contact address handles both directions.
- Restore tests: verify a `pg_dump`/WAL restore into staging at least quarterly so recovery time is
  measured, not assumed.

### Phishing application

Anyone can register an application, so expect one that poses as another service. It can receive a
player's public identity (UUID, name and avatar), but never a password or a Microsoft token. The
usual harm is a page that looks trusted.

1. **Write down the evidence first.** Under `/developers/admin/apps`, find the application by name,
   client ID or owner UUID. Note its client ID, redirect URIs, owner UUID and creation date.
   Deleting the application removes all of this. The developer can also remove it by deleting the
   account; then only the log lines `developer_app_created` and `developer_app_deleted` still link
   the client ID to the UUID in `actorUuid`.
2. **Block the developer** under `/developers/admin/developers`. This stops every application they
   own and prevents new ones. A block can be undone, so you can use it while you still investigate.
   The applications of a blocked developer stay even if that player deletes the CraftLogin account.
3. **Delete the application** once you are sure. This cannot be undone. It is also the only way to
   stop an application that has no owner, because a block works through the owner. A verified
   application loses its owner when that player deletes the CraftLogin account. Applications without
   the badge are deleted together with the account.
4. **Look for more.** A person can come back with another Minecraft account, so search for similar
   names and repeat the steps for that account. The console searches names, client IDs and owner
   UUIDs, but not redirect hosts. For a host, ask the database:

   ```sql
   SELECT "clientId", "name", "ownerUuid", "createdAt" FROM "App"
   WHERE array_to_string("redirectUris", ' ') ILIKE '%phishing-host.example%';
   ```

5. **Report the site** to its host, registrar and browser block lists. CraftLogin cannot take it
   down.

What each step stops, and what stays active:

|                                                | After the block                                                  | After the deletion                      |
| ---------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------- |
| New sign-ins                                   | Refused at once, including sign-ins that are in progress         | Refused at once                         |
| Authorization codes and refresh tokens         | Refused at once, usable again after an unblock until they expire | Refused at once, for good               |
| Access tokens at UserInfo and `/api/users/@me` | Refused at once, usable again after an unblock until they expire | Refused at once, for good               |
| Owner's console sessions                       | Ended                                                            | Not affected                            |
| ID tokens already issued                       | Pass a signature check for up to 1 hour                          | Pass a signature check for up to 1 hour |
| The application's own login sessions           | Not under CraftLogin's control                                   | Not under CraftLogin's control          |
| Browser reads of the API from its origins      | Allowed until the next origin scan, usually up to 30 seconds     | Same as after a block                   |
| The application's icon                         | No longer served, except from browser and CDN caches             | Same as after a block                   |

Authorization codes live for 60 seconds, access tokens for 1 hour, and grants and refresh tokens for
30 days. Players see a blocked application on `/account` until its grant expires, and can disconnect
it there. A block leaves the verified badge of the applications in place, so remove that badge
yourself if you unblock the developer later but no longer trust the application.

A block removes an administrator role and the developer's own verified mark. An unblock does not
restore them. The configured `DEVELOPER_OWNER` and the final administrator cannot be blocked: change
the configuration or appoint another administrator first.

## Data recovery

- PostgreSQL is the only durable store (users, developers and blocks, apps, grants, refresh-token
  records). Schedule `pg_dump` snapshots (for example daily via cron/WAL-G) and test restore into a
  staging database.
- Redis is ephemeral (verification state, rate limits, sessions, OIDC grant cache). Losing it logs
  users out and drops in-flight verifications; it must never contain durable data, so
  `appendonly`/`save` stay disabled.
- Production volumes should live on encrypted storage (LUKS, cloud encrypted disks, or managed-DB
  encryption at rest).

## Supply chain

- CI runs `npm audit --audit-level=high`, Gitleaks secret scanning, SBOM generation
  (`npm sbom --sbom-format=cyclonedx`), and a Trivy image scan.
- `.trivyignore` lists the image findings that are accepted because Debian has no fix. Each entry
  names one CVE, gives the reason and expires, so the scan fails again and someone looks at it.
- Root `overrides` pin patched transitive releases; re-run `npm audit` and the affected tests before
  changing them.
- `npm ci --ignore-scripts` plus an explicit `npx prisma generate` keeps dependency install scripts
  out of CI.
