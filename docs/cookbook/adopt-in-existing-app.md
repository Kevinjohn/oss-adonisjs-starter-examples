# Adopt the account packages in an existing app

Use this guide to add Account Kit and its companions (Access Control, Masquerade, Confirm Action
with Password and Account Admission) to an AdonisJS 7 application you already have. Every snippet
comes from the apps in this repository and the [Inertia React starter](../../starters/inertia-react/README.md); open
the file named above each one for the surrounding code. To start a new application instead, create
it from the starter:

```sh
pnpm create adonisjs@latest my-app -K=github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#vX.Y.Z
```

## Install the packages

Install the release archives the starter pins, then run each package's configure command. Each
package's README explains its options and what the command writes.

```sh
node ace add @adonisjs/limiter
node ace add @adonisjs/bouncer
pnpm add \
  https://github.com/Kevinjohn/oss-adonisjs-account-kit/releases/download/v0.19.1/kevinjohn-adonisjs-account-kit-0.19.1.tgz \
  https://github.com/Kevinjohn/oss-adonisjs-access-control/releases/download/v0.12.1/kevinjohn-adonisjs-access-control-0.12.1.tgz \
  https://github.com/Kevinjohn/oss-adonisjs-masquerade/releases/download/v0.15.4/kevinjohn-adonisjs-masquerade-0.15.4.tgz \
  https://github.com/Kevinjohn/oss-adonisjs-confirm-action-with-password/releases/download/v0.14.1/kevinjohn-adonisjs-confirm-action-with-password-0.14.1.tgz \
  https://github.com/Kevinjohn/oss-adonisjs-lucid-soft-delete/releases/download/v0.9.10/kevinjohn-adonisjs-lucid-soft-delete-0.9.10.tgz \
  https://github.com/Kevinjohn/oss-adonisjs-origin-guard/releases/download/v0.10.1/kevinjohn-adonisjs-origin-guard-0.10.1.tgz
node ace configure @kevinjohn/adonisjs-account-kit
node ace configure @kevinjohn/adonisjs-access-control --scope-table=teams
node ace configure @kevinjohn/adonisjs-masquerade --namespace=my_app --guard=web
node ace configure @kevinjohn/adonisjs-confirm-action-with-password
node ace configure @kevinjohn/adonisjs-lucid-soft-delete
node ace configure @kevinjohn/adonisjs-origin-guard
```

Package READMEs:
[Account Kit](https://github.com/Kevinjohn/oss-adonisjs-account-kit),
[Access Control](https://github.com/Kevinjohn/oss-adonisjs-access-control),
[Masquerade](https://github.com/Kevinjohn/oss-adonisjs-masquerade),
[Confirm Action with Password](https://github.com/Kevinjohn/oss-adonisjs-confirm-action-with-password),
[Lucid Soft Delete](https://github.com/Kevinjohn/oss-adonisjs-lucid-soft-delete) and
[Origin Guard](https://github.com/Kevinjohn/oss-adonisjs-origin-guard). The rest of this guide
then wires them together the way the starter does.

`node ace configure @kevinjohn/adonisjs-origin-guard` registers Origin Guard's server middleware,
which refuses every write whose `Origin` is `null`. Native proof forms send `Origin: null`, so the
starter removes that entry from `server.use` and checks writes with its own `browserWriteOrigin`
named middleware instead. See [Validate the public origin](public-origin.md).

## Guided setup or application-owned wiring

Account Kit offers two ways in:

- **Guided setup.** `node ace account-kit:setup` previews a plan; `--apply` writes
  `config/account_kit.ts`, its migrations and, in managed mode, the account routes, and records
  your choices in `config/account_kit_setup.json`. `node ace account-kit:setup --check` then checks
  the application against those choices. Setup owns the files it writes.
- **Application-owned wiring.** You write `config/account_kit.ts`, the controllers and the routes,
  and call Account Kit's services. All four apps here and the starter work this way, because they
  combine Account Kit with other packages in their own routes.

The two do not mix on one file: setup reports an existing, application-owned
`config/account_kit.ts` as a conflict and does not overwrite it. Choose one per application.

Since Account Kit 0.17.3, setup reads more `config/auth.ts` shapes: an `accountKitSessionGuard`,
a guard bound to a top-level `const`, and a user provider declared at the top level, such as the
one Masquerade shares. It reads the provider's model only from an inline
`model: () => import('#models/user')`.

The preview's `pillars` repeat your choices, so they look the same whether or not setup read your
guard. Its `diagnostics` say what it found: no `authentication.guard` entry means it read the
guard and its user model from `config/auth.ts`. A provider imported from another file gets an
`authentication.guard` action asking you to check its model yourself.

## Browser sessions and API bearer tokens

|                                  | Browser apps (Hypermedia, Inertia React, Inertia Vue) | API app                                                   |
| -------------------------------- | ----------------------------------------------------- | --------------------------------------------------------- |
| Raw guard                        | `accountKitSessionGuard` named `web`                  | `tokensGuard` named `api`                                 |
| Masquerade guard                 | `effectiveSessionGuard(webGuard)` as `web_effective`  | `effectiveAccessTokensGuard(apiGuard)` as `api_effective` |
| Stale browser session middleware | Registered (opt-in)                                   | Not registered                                            |
| Session store                    | Server-side store Account Kit can revoke (`database`) | Only for the secondary `web` guard                        |
| Proof response headers           | Registered first in `server.use`                      | Registered first in `server.use`                          |

The browser guard shares one user provider with Masquerade. Declare it once in `config/auth.ts`,
beside the lazy user model loader the other config files reuse:

<!-- prettier-ignore-start -->

<!-- source: starters/inertia-react/config/auth.ts -->
```ts
export const userModel = () => import('#models/user')
```

<!-- source: starters/inertia-react/config/auth.ts -->
```ts
export const userProvider = sessionUserProvider({ model: () => import('#models/user') })

const webGuard = accountKitSessionGuard({ provider: userProvider })
```

<!-- prettier-ignore-end -->

and import that same instance in `config/masquerade.ts`, so no other config file imports
application code:

<!-- prettier-ignore-start -->

<!-- source: starters/inertia-react/config/masquerade.ts -->
```ts
import { userModel, userProvider } from '#config/auth'
```

<!-- prettier-ignore-end -->

The API app wraps its token guard the same way:

<!-- prettier-ignore-start -->

<!-- source: apps/api/config/auth.ts -->
```ts
const apiGuard = tokensGuard({ provider: accessTokenUserProvider })
```

<!-- prettier-ignore-end -->

**Stale browser session middleware.** `@kevinjohn/adonisjs-account-kit/middleware/stale_browser_session`
clears a browser's session when Account Kit no longer accepts its credential, for example after a
password reset on another device. It is opt-in: Account Kit does not register it. Add it to the
browser router stack only; it reads the session guard named in Account Kit's `authentication`
config and throws on each request if that guard is not an `accountKitSessionGuard`.
The Inertia React starter wraps that middleware to clear cached Inertia history when it revokes
the browser's session. Register the wrapper in the same position if your app uses that behavior.

**Session store.** Account Kit's signed-in device management needs a server-side store it can
revoke. Hypermedia accepts only `SESSION_DRIVER=database`; the Inertia apps also accept `memory`
for tests. A cookie store cannot be revoked.

**Proof response headers.** Each app's `proof_response_headers_middleware` sends
`Cache-Control: no-store` and `Referrer-Policy: no-referrer` on responses to one-time proof links
(password reset, email verification, email change and invitation). It runs first in `server.use`,
so the headers are set even when the body parser or CSRF check rejects the request:

<!-- prettier-ignore-start -->

<!-- source: apps/api/start/kernel.ts -->
```ts
server.use([
  () => import('#middleware/proof_response_headers_middleware'),
  () => import('#middleware/social_response_headers_middleware'),
  () => import('#middleware/force_json_response_middleware'),
  () => import('#middleware/container_bindings_middleware'),
  () => import('@adonisjs/cors/cors_middleware'),
])
```

<!-- prettier-ignore-end -->

## Provider order in `adonisrc.ts`

Order matters in two places:

- An application provider that registers Account Kit callbacks, or binds a service they use,
  goes before `@kevinjohn/adonisjs-account-kit/account_kit_provider`. The API app's account
  deletion provider binds the service its deletion callback uses:

<!-- prettier-ignore-start -->

<!-- source: apps/api/adonisrc.ts -->
```ts
    () => import('#providers/account_deletion_provider'),
    () => import('@adonisjs/limiter/limiter_provider'),
    () => import('@kevinjohn/adonisjs-account-kit/account_kit_provider'),
    () => import('@kevinjohn/adonisjs-account-admission/admission_provider'),
    () => import('#providers/masquerade_native_provider'),
```

<!-- prettier-ignore-end -->

- `#providers/masquerade_native_provider` binds Masquerade's native adapter, so it goes before
  Masquerade's own providers. The browser apps list them in this order:

<!-- prettier-ignore-start -->

<!-- source: apps/inertia-react/adonisrc.ts -->
```ts
    () => import('@kevinjohn/adonisjs-account-kit/account_kit_provider'),
    () =>
      import('@kevinjohn/adonisjs-confirm-action-with-password/password_confirmations_provider'),
    () => import('#providers/masquerade_native_provider'),
    () => import('@kevinjohn/adonisjs-masquerade/masquerade_provider'),
    () => import('@kevinjohn/adonisjs-masquerade/account-kit/provider'),
    () => import('@kevinjohn/adonisjs-access-control/access_control_provider'),
    () => import('@adonisjs/bouncer/bouncer_provider'),
    () => import('@kevinjohn/adonisjs-lucid-soft-delete/lucid_soft_delete_provider'),
```

<!-- prettier-ignore-end -->

AdonisJS's `configure` codemods only append providers, so check the order by hand after running
them.

## Middleware order in `start/kernel.ts`

The router stack runs in this order:

1. `@adonisjs/auth/initialize_auth_middleware`
2. `@kevinjohn/adonisjs-account-kit/middleware/stale_browser_session` (browser apps)
3. `@kevinjohn/adonisjs-masquerade/masquerade_context_middleware`
4. `#middleware/silent_auth_middleware`
5. `#middleware/share_masquerade_status_middleware` (browser apps)
6. `#middleware/initialize_bouncer_middleware`

Inertia React and Inertia Vue run Shield before authentication:

<!-- prettier-ignore-start -->

<!-- source: apps/inertia-react/start/kernel.ts -->
```ts
router.use([
  () => import('@adonisjs/core/bodyparser_middleware'),
  () => import('@adonisjs/session/session_middleware'),
  () => import('@adonisjs/shield/shield_middleware'),
  () => import('@adonisjs/auth/initialize_auth_middleware'),
  () => import('@kevinjohn/adonisjs-account-kit/middleware/stale_browser_session'),
  () => import('@kevinjohn/adonisjs-masquerade/masquerade_context_middleware'),
  () => import('#middleware/silent_auth_middleware'),
  () => import('#middleware/share_masquerade_status_middleware'),
  () => import('#middleware/initialize_bouncer_middleware'),
])
```

<!-- prettier-ignore-end -->

Hypermedia runs Shield after sharing masquerade status, just before Bouncer:

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/kernel.ts -->
```ts
router.use([
  () => import('@adonisjs/core/bodyparser_middleware'),
  () => import('@adonisjs/session/session_middleware'),
  () => import('@adonisjs/auth/initialize_auth_middleware'),
  () => import('@kevinjohn/adonisjs-account-kit/middleware/stale_browser_session'),
  () => import('@kevinjohn/adonisjs-masquerade/masquerade_context_middleware'),
  () => import('#middleware/silent_auth_middleware'),
  () => import('#middleware/share_masquerade_status_middleware'),
  () => import('@adonisjs/shield/shield_middleware'),
  () => import('#middleware/initialize_bouncer_middleware'),
])
```

<!-- prettier-ignore-end -->

The API app has no stale browser session or masquerade status middleware. It runs Masquerade's
Account Kit blocker and its own actor admission check between authentication and the masquerade
context. AdonisJS codemods can only add router middleware at the start or end of the stack, so
place these entries by hand.

## Callbacks the application supplies

Account Kit asks the application for decisions it cannot make itself. The starter passes them in
`config/account_kit.ts`:

<!-- prettier-ignore-start -->

<!-- source: starters/inertia-react/config/account_kit.ts -->
```ts
  authentication: {
    strategy: 'session',
    guard: 'web',
    /**
     * Every account may sign in. Return false here to block an account.
     */
    canAccess: async () => true,
  },
```

<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->

<!-- source: starters/inertia-react/config/account_kit.ts -->
```ts
  authorize: teamCallbacks.authorize,
  onInvitationAccepted: teamCallbacks.onInvitationAccepted,
  onAccountDeletingTransaction: prepareAccountDeletion,
  exportAccountData: teamCallbacks.exportAccountData,
```

<!-- prettier-ignore-end -->

- `notify` sends account email. The starter writes a private development mailbox and refuses to
  start in production until you replace it with `createMailNotifications` and a real transport.
- `authentication.canAccess` decides whether an account may sign in.
- `authorize`, `onInvitationAccepted`, `onAccountDeletingTransaction` and `exportAccountData` come
  from Access Control's `accessControlKitCallbacks()`, a package import, so the config file still
  imports no application code. The snippet uses `prepareAccountDeletion` as the local alias for
  `teamCallbacks.onAccountDeletingTransaction`.

To keep application imports out of `config/account_kit.ts`, a provider can register some callbacks
instead (Account Kit's
[callback registry](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/main/docs/guide/usage.md#registering-callbacks-from-a-provider)).
The registry covers `users`, `authorize`, `mapRegistrationFields`, `onInvitationAccepted`,
`onCredentialsChangedTransaction` and `onAccountDeletingTransaction`. It does not cover `notify`,
`authentication.canAccess` or `exportAccountData`; set those in the config.

## Verify each package

Each package checks its own wiring:

```sh
node ace account-kit:doctor
node ace access-control:doctor
node ace masquerade:routes --verify
```

- `account-kit:doctor` checks the configuration, the limiter, the public origin and the package
  tables.
- `access-control:doctor` checks the membership tables and the Account Kit version.
- `masquerade:routes --verify` fails on any route outside the masquerade-aware guard that you have
  not reviewed. List each reviewed route with `--allow-outside-effective`; the starter keeps its
  list in `bin/verify_routes.ts` and runs it with `pnpm verify:routes`.

Account Admission and Confirm Action with Password have no doctor command; their recipes below
show the routes and tests that exercise them.

## Optional utilities

These packages are independent of Account Kit. Add each one only when you need it:

- [Origin Guard](public-origin.md): validate the public origin before building account links.
- [Request Deduplication](duplicate-request-guard.md): make a form or API write safe to replay.
- [Lucid Checked Columns](checked-columns.md): validate a column's values in the database.
- [Lucid Soft Delete](soft-delete-with-account-kit.md): delete and restore accounts.
- [SQLite Backup](sqlite-backup.md): back up and restore a SQLite database.

For the companions, see [password confirmation](password-confirmation.md),
[Account Admission](account-admission.md), [Masquerade with Account Kit](masquerade-with-account-kit.md)
and [Masquerade with Access Control](masquerade-with-access-control.md).
