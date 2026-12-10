# api starter example

This runnable AdonisJS `api` app is maintained in [Starter Examples](../../README.md).

See the [PostgreSQL setup](../../README.md#postgresql-16) to configure this app or run its test suite on PostgreSQL.

Base: [`adonisjs/starter-kits@46d235932e3eb6472a16b740fa0b47b5f69fc6fc`](https://github.com/adonisjs/starter-kits/tree/46d235932e3eb6472a16b740fa0b47b5f69fc6fc/api)

The [package manifest](package.json) records the released archives used by this app.
See the cookbook for [public origin validation](../../docs/cookbook/public-origin.md),
[replay-safe notes](../../docs/cookbook/duplicate-request-guard.md) and
[checked reading-list labels](../../docs/cookbook/checked-columns.md). Use an Account Kit bearer token for the note and reading-list requests.

The guarded-note example requires the default SQLite connection. Request Deduplication 0.10.0 supports better-sqlite3 only; the API's PostgreSQL option does not support this example.

See [Recover a row from an API starter backup](../../docs/cookbook/sqlite-backup.md) to verify a SQLite backup and read a seeded account from a staged restore.

## Run it

```sh
pnpm install
cp .env.example .env
node ace generate:key
node ace codegen
node ace migration:run
pnpm dev
```

## Try it

After running the migrations, seed the demo data from the app directory (use another terminal
if the development server is running):

```sh
node ace db:seed
```

Seeded demo accounts use the password `DemoPassword123!` and have verified emails. Running the
seeder again skips accounts that exist. The seeder does not grant deleted-account administration.

| Account             | Email                                                                           |
| ------------------- | ------------------------------------------------------------------------------- |
| Masquerade operator | First address in `MASQUERADE_OPERATOR_EMAILS` (default: `operator@example.com`) |
| Alice, team owner   | `alice@example.com`                                                             |
| Bob, team viewer    | `bob@example.com`                                                               |

Alice owns **Demo team**, with Bob as a viewer.

### Browser kits

For `hypermedia`, `inertia-react` and `inertia-vue`, open `/login` on the local server. The `api`
kit has no pages; use the [API section](#api) instead.

1. Sign in as Alice, open `/teams`, and select **Demo team** to see Alice and Bob's roles.
2. Sign out, sign in as the operator, and open `/masquerade/accounts`. Choose **Can edit** and
   start masquerading as Alice. Open the team's URL from step 1 directly; team listing is
   blocked during masquerade. Try renaming the team, then stop masquerading before switching accounts.
3. Sign in as Bob, open `/account/delete`, and confirm deletion. His account can no longer sign in.
4. Grant a separate existing verified account deleted-account administration through a trusted database operation by setting its `is_soft_delete_admin` field to true. Sign in as that account, open `/admin/deleted-users`, and restore Bob. Sign in as Bob again.

### API

Use the default access-token configuration. Send `POST /api/v1/auth/login` with JSON
`{"email":"alice@example.com","password":"DemoPassword123!"}`. The response's `data.token`
is the bearer token for subsequent requests. Log in separately for each account below.

Use the IDs returned by the app for Alice, Bob and **Demo team**; they depend on existing data.

1. With Alice's bearer token, read `GET /api/v1/teams/<team-id>` for **Demo team**.
2. With the operator's bearer token, read `GET /masquerade`. Send its `contextToken` as
   `X-Masquerade-Context` on `POST /masquerade/start`, with JSON
   `{"targetId":"<alice-id>","access":"edit"}`. Read the team as Alice, then refresh the
   context with `GET /masquerade` and use it on `POST /masquerade/stop`.
3. With Bob's own bearer token, send `DELETE /api/v1/account` to soft-delete his account.
4. Grant a separate existing verified account deleted-account administration through a trusted database operation by setting its `is_soft_delete_admin` field to true. With that account's bearer token, read `GET /api/v1/admin/deleted-users`, then send
   `POST /api/v1/admin/deleted-users/<bob-id>/restore`. Bob can sign in again.

### Session reference

The session reference requires `SESSION_DRIVER=database` so live admission checks can lock the
stored session. Cookie and memory stores are refused at boot for session authentication.
Bearer authentication keeps its existing session-store options. The reference test command uses
Shield CSRF protection. From the
prepared API app, run `ACCOUNT_KIT_AUTH_STRATEGY=session SESSION_DRIVER=database pnpm test:session`.
Account and team routes authenticate with the raw `web` guard in this mode. Masquerade controls
and sample endpoints belong to the default bearer configuration.

### Account admission

See the [Account Admission recipe](../../docs/cookbook/account-admission.md) for the route and hook
wiring and the request-to-approval journey.

The standalone Account Admission package provides the configured admission service. The
[admissions controller](app/controllers/admissions_controller.ts) and
[admitted-account middleware](app/middleware/admitted_account_middleware.ts) use the
service exported by `@kevinjohn/adonisjs-account-admission/services/main`.

Account holders use `GET /api/v1/account/admission` and
`POST /api/v1/account/admission/request` while their approval is pending. The owner
routes under `/api/v1/account/admissions` require an admitted account. The controller
takes the actor ID from the raw guard, validates the list filters or target ID and
composes the HTTP response. The service applies the
[owner policy](app/services/account_kit_authorization.ts) from the admission configuration.

The [account inspection helper](app/services/account_access_inspection.ts) uses Account Admission
and Account Kit. It checks the caller's
admission and owner role before inspecting an account or comparing a captured revision.

## Combined interactions

See the [API team request instructions](../../README.md#api-team-requests)
for the bearer-token ability and context header required by the combined API app.

## Proof links and access logs

The API owns its `GET` and `POST /api/v1/auth/.../:token` routes and action URL callbacks. Application logging tests verify that these request targets stay out of serialized logs, and the development notification adapter logs delivery metadata. Proof links remain available in the private notification capture for tests. Configure a mailer callback for manual delivery.

Reverse proxies, CDNs, hosting access logs and telemetry must omit the full request target and Referer for these routes or redact the trailing proof segment before export. Apply the rule to successful requests, refusals and missing routes.

For the host-owned URL callbacks, run `node ace account-kit:doctor --app-url "$APP_URL"` after exporting the public origin from the configured environment. The command checks the same migrated database as the application. Browser apps use `createActionUrls`, which supplies their configured origin to the doctor.
