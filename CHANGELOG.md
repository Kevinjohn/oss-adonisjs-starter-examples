# Changelog

## v0.28.1

- Use Account Kit 0.19.1, Access Control 0.12.1, Account Admission 0.13.1, Confirm Action with
  Password 0.14.1, Masquerade 0.15.4, Origin Guard 0.10.1 and Request Deduplication 0.12.1 where
  installed.
- Use Audit Log 0.2.8, Lucid Checked Columns 0.8.2, Lucid Soft Delete 0.9.10 and SQLite Backup
  0.11.8 where installed.
- Update `minimatch` in the example apps' lockfiles to a release without known advisories.

## v0.28.0

Package versions are the same as in [v0.27.0](#v0270). The Inertia React starter behaves the same.
If you copied an example app, read the route name changes before you apply them.

- Let the framework name every controller route in the example apps. The browser apps' Masquerade
  routes are now `masquerade_accounts.index` and `masquerade_form.status`, `.start` and `.stop`.
  Hypermedia's dashboard routes are `dashboard.show` and `dashboard.protected`.
  Masquerade's automatic bar finds its stop URL through the old `masquerade.stop` name, so an app
  that renames that route and uses the bar must also set `bar.stopUrl` in `config/masquerade.ts`,
  as Hypermedia now does.
- Rename the API's sample routes to `business.masquerade_sample.show` and `.store`.
- Mark Masquerade routes with the `masquerade` named middleware. It needs this entry in
  `start/kernel.ts`, which these apps now register:
  `masquerade: () => import('@kevinjohn/adonisjs-masquerade/route_marker_middleware')`.
- Register the API's team routes with `router.resource()`, so `PUT` also updates a team. In token
  mode, keep `.as('business')` on the route group: the actor admission middleware protects only
  routes whose names start with `business.` or `masquerade.`.
- Replace the API's `accountPublicLimit(name)` with one named throttle per route in
  `start/limiter.ts`. The limits and their keys are unchanged.
- Accept only numeric IDs on the deleted-account restore routes.

## v0.27.0

- Use Account Kit 0.19.0, Access Control 0.12.0, Account Admission 0.13.0, Confirm Action with
  Password 0.14.0, Masquerade 0.15.3, Origin Guard 0.10.0 and Request Deduplication 0.12.0 where
  installed. Rejected cross-site writes now answer `{ errors: [{ code, message }] }`.
- Use Audit Log 0.2.7, Lucid Checked Columns 0.8.1, Lucid Soft Delete 0.9.9 and SQLite Backup
  0.11.7 where installed.
- Require complete test results for standalone `pnpm test:app` and `pnpm test:starter` runs.
- Split the example apps' route files by area into `start/routes/<area>.ts`. Masquerade's
  routes stay in `start/masquerade_routes.ts`, where its `configure` command looks for them.
- Let the framework name the example apps' controller routes where it generates the same name.

## v0.26.7

- Use Account Kit 0.18.2, Access Control 0.11.2, Account Admission 0.12.1, Confirm Action with
  Password 0.13.6, Masquerade 0.15.1 and Lucid Soft Delete 0.9.8 where installed.
- Update SQLite Backup to 0.11.6 in the API example.
- Demonstrate automatic and custom Masquerade bars in Hypermedia. Keep native Inertia banners.
- Run both API authentication strategies and restricted admission tests without skips.
- Remove unused example styles and scaffolding.

## v0.26.6

- Update Lucid Checked Columns to 0.8.0, Masquerade to 0.15.0 and Origin Guard to 0.9.0 where
  installed.

## v0.26.5

- Update Audit Log to 0.2.6, Request Deduplication to 0.11.5, Lucid Checked Columns to 0.7.7,
  Lucid Soft Delete to 0.9.7, Origin Guard to 0.8.6 and SQLite Backup to 0.11.5 where installed.

## v0.26.4

- Use Account Kit 0.18.1, Access Control 0.11.1, Account Admission 0.12.0, Confirm Action with
  Password 0.13.5 and Masquerade 0.14.0 where installed.
- Set `bar: false` for Masquerade. The browser apps render their own banner, and the API serves JSON.

## v0.26.3

- Use Account Kit 0.18.0, Access Control 0.11.0, Account Admission 0.11.0, Confirm Action with
  Password 0.13.4 and Masquerade 0.13.7 where installed.
- Update Audit Log to 0.2.5, Request Deduplication to 0.11.4 and Origin Guard to 0.8.5 where
  installed.
- Extend the example app tests for receipt replay, confirmation, account admission and origin checks.
- Pin pnpm in the example apps.

## v0.26.2

- Require Node.js 24.11.1 or later.
- Use Account Kit 0.17.6, Access Control 0.10.6, Account Admission 0.10.6, Confirm Action with
  Password 0.13.3 and Masquerade 0.13.6 where installed.
- Update Audit Log to 0.2.4, Request Deduplication to 0.11.3, Lucid Checked Columns to 0.7.6,
  Lucid Soft Delete to 0.9.6, Origin Guard to 0.8.4 and SQLite Backup to 0.11.4 where installed.
- Move the React and Vue example apps and the starter to Inertia 3.11 and the Tuyau 1.3 helpers, and
  raise their Vite, React, Vue and Lucide version floors.

## v0.26.1

- Refresh the example apps and downloadable Inertia React starter with the latest compatible
  archives. Update the adoption guide and development tooling.
- Use Account Kit 0.17.5, Access Control 0.10.5, Account Admission 0.10.5, Confirm Action with
  Password 0.13.2 and Masquerade 0.13.5 where installed.
- Update Audit Log to 0.2.3, Request Deduplication to 0.11.2, Lucid Checked Columns to 0.7.5,
  Lucid Soft Delete to 0.9.5, Origin Guard to 0.8.3 and SQLite Backup to 0.11.3 where installed.

## v0.26.0

- Adopt `@kevinjohn/adonisjs-audit-log` `0.2.2` across all four example apps (`apps/api`,
  `apps/hypermedia`, `apps/inertia-react` and `apps/inertia-vue`), adding the `audit_events`
  migration, provider, `audit-log:export` and `audit-log:prune` Ace commands, and integration tests
  verified on SQLite and PostgreSQL 16 (#124, #125).
- Wire all seven zero-coupling structural suite adapters across the apps:
  - Transactional Access Control `onMembershipChanged` (`fromAccessControlChange`) in all four apps.
  - Account Kit `onCredentialsChangedTransaction`, `onSessionsRevokedTransaction` (browser apps),
    and `onLifecycleNotification` across all four apps.
  - Account Admission `onEvent` (`fromAdmissionNotification`) in `apps/api`.
  - Confirm Action with Password transactional `saveSecureNote` (`fromPasswordConfirmation`) in the
    three browser apps.
  - Masquerade dual-identity `team.renamed` auditing (`withMasqueradeContext`) via a destructurable
    `masqueradeAuditFields` `HttpContext` getter in all four apps.
- Add the [Audit Log cookbook](docs/cookbook/audit-log.md) and update the
  [Masquerade with Access Control cookbook](docs/cookbook/masquerade-with-access-control.md).
- Keep the downloadable Inertia React starter on the verified v0.25.0 core package set (Account Kit
  0.17.4, Access Control 0.10.4, Confirm Action with Password 0.13.1, Lucid Soft Delete 0.9.3,
  Masquerade 0.13.4, Origin Guard 0.8.2).

## v0.25.0

- Run all four example apps on PostgreSQL 16 as well as SQLite. The new `pnpm test:pg` command
  checks the apps against dedicated PostgreSQL test databases.
- In the three browser apps and the Inertia React starter, require the page's Masquerade context
  when renaming teams or restoring accounts. A missing token returns to the form. A stale token
  sends the browser to the dashboard with a message.
- Refresh the example apps and starter to the v0.25.0 package set:
  - All four apps use Account Kit 0.17.4, Access Control 0.10.4, Lucid Checked Columns 0.7.4,
    Lucid Soft Delete 0.9.3, Masquerade 0.13.4, Origin Guard 0.8.2 and Request Deduplication 0.11.1.
  - The API also uses Account Admission 0.10.4 and SQLite Backup 0.11.2.
  - The three browser apps and Inertia React starter use Confirm Action with Password 0.13.1.
    The starter also uses the same Account Kit, Access Control, Lucid Soft Delete, Masquerade and
    Origin Guard versions as the example apps.

## v0.24.0

- Add the [Inertia React starter](starters/inertia-react/README.md) for new applications (#112).
  The starter wires account and team management, session authentication and masquerade, and
  includes SQLite migrations for a fresh database. It omits the example notes, reading list and secure
  note, the demo seeder, the operator email default and the notification test hooks.

  ```sh
  pnpm create adonisjs@latest my-app -K=github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#v0.24.0
  ```

- Add `pnpm test:starter` and the `starter` workflow. They create an app from the starter with
  `create-adonisjs`, then verify generated code and schema, migrations, `account-kit:doctor`,
  `access-control:doctor`, `pnpm verify:routes`, a guided-setup preview, type checking, lint, build
  and tests.
- Add the [adoption guide](docs/cookbook/adopt-in-existing-app.md) for adding the account packages
  to an existing app.
- The new starter uses Account Kit 0.17.3, Access Control 0.10.3, Confirm Action with Password
  0.12.2, Lucid Soft Delete 0.9.0, Masquerade 0.13.3 and Origin Guard 0.8.0.
- The four example apps retain their v0.23.2 package versions and migrations. See the
  [v0.24.0 release notes](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/releases/tag/v0.24.0)
  for the full package list and tagged examples.

## v0.23.2

- Adopt Account Kit 0.17.3, Access Control 0.10.3 and Masquerade 0.13.3 in all four apps, Account
  Admission 0.10.3 in the API, and Confirm Action with Password 0.12.2 in Hypermedia, React and Vue.
- Hypermedia, React and Vue mount Account Kit's
  `@kevinjohn/adonisjs-account-kit/middleware/stale_browser_session` router middleware in the same
  position, after `initialize_auth_middleware` and before Masquerade context. Their local
  `app/middleware/stale_browser_session_middleware.ts` copies are removed.
- The four apps use these package versions:
  - Account Kit 0.17.3, Access Control 0.10.3, Lucid Checked Columns 0.7.1, Lucid Soft Delete 0.9.0,
    Masquerade 0.13.3, Origin Guard 0.8.0 and Request Deduplication 0.10.0 in all four apps.
  - The API uses Account Admission 0.10.3 and SQLite Backup 0.11.0.
  - Hypermedia, React and Vue use Confirm Action with Password 0.12.2.
- See the [v0.23.2 release notes](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/releases/tag/v0.23.2)
  for links to each tagged app and the cookbook recipes.

This release adds no app migrations.

## v0.23.1

- Align the root `@poppinss/ts-exec` tool floor and tracked-file formatter check. The four apps
  use these package versions:
  - Account Kit 0.17.0, Access Control 0.10.0, Lucid Checked Columns 0.7.1, Lucid Soft Delete 0.9.0,
    Masquerade 0.13.0, Origin Guard 0.8.0 and Request Deduplication 0.10.0 in all four apps.
  - The API uses Account Admission 0.10.0 and SQLite Backup 0.11.0.
  - Hypermedia, React and Vue use Confirm Action with Password 0.12.0.
- See the [v0.23.1 release notes](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/releases/tag/v0.23.1)
  for links to each tagged app and the cookbook recipes.

## v0.23.0

- Adopt Account Kit 0.17.0, Access Control 0.10.0 and Masquerade 0.13.0 in all four apps, Account Admission 0.10.0 in the API, and Confirm Action with Password 0.12.0 in the three browser apps.
- Keep server-rendered proof links in the path with `tokenPlacement: 'path'`. Verify delivered URL placement and proof log privacy, and document proxy and hosting log redaction.
- Handle disabled capabilities as server failures, retain the API’s host-owned path routes, and align stories and recipes with the released proof transport.

- Update all four apps to Lucid Checked Columns 0.7.1, Lucid Soft Delete 0.9.0, Origin Guard 0.8.0
  and Request Deduplication 0.10.0. The API also updates to SQLite Backup 0.11.0.
- Refresh current cookbook and user-story package references to match the runnable app pins.
- Run the API password-reset recipe in the normal functional suite, including CI. Cover known
  and unknown account acknowledgements, proof inspection, validation, expiry, replacement,
  credential revocation, replay protection and mixed-case signup through real HTTP requests (#108).
- Reconcile account, team, support and operator stories with the implemented journeys and
  released package contracts.

This release adds no app migrations. Existing installations must retain the migrations required
by earlier releases. Browser proof links continue to use path tokens; configure proxy and hosting
logs to redact those tokens as described in each app's README.

## v0.22.0

- Update all four apps to Request Deduplication 0.9.0. Document and exercise recovery of
  a confirmed orphaned pending note receipt through the operator-only package API.
- Update the API to Account Admission 0.9.0 and register all four Ace commands through
  `defineCommands()`. Document how a host can exclude individual commands.
- Update the API to SQLite Backup 0.10.0 and exercise opt-in cooperative pruning of
  CLI-created backups alongside the staged restore drill.

## v0.21.0

- Update all four apps to Account Kit 0.16.0, Access Control 0.9.1 and Masquerade 0.12.2;
  use Account Admission 0.8.0 in the API and Confirm Action with Password 0.11.1 in the browser apps.
  Other package versions and third-party dependency resolutions stay unchanged.
- Masquerade operator listings filter lapsed rows before the limit and report malformed or
  revision-exhausted owners skipped by status and bulk stop. Bulk stop still clears expired modes.
- Update the API starter to SQLite Backup 0.9.1 and align its recovery documentation. This patch
  documents the existing error diagnostics and fake-service behavior; the backup workflow is unchanged.
- Soft deletion runs owner protection, membership and admission cleanup, credential revocation
  and the user update in one transaction. Restoring an account requires fresh credentials;
  copied pre-deletion browser cookies and bearer tokens stay invalid. The API also protects
  the final instance owner who can decide admissions.
- Apply Account Kit's credential and restriction gate to API self-deletion and deleted-account
  administration. Admission uses caller-owned transaction verification; lost or expired
  credentials return HTTP 401 instead of a policy refusal.

## v0.20.0

- All four starters use Account Kit 0.15.0, Access Control 0.9.0, Masquerade 0.12.0,
  Request Deduplication 0.8.0, Origin Guard 0.7.0, Lucid Checked Columns 0.7.0 and
  Lucid Soft Delete 0.8.0. Note replay explicitly declares that its access check covers the result.
- API uses Account Admission 0.7.0 and SQLite Backup 0.9.0. Bearer tokens remain the default.
  Admission decisions and listing recheck the live credential in the operation's transaction.
  The optional session reference requires `SESSION_DRIVER=database`.
- Stop the API before running `node ace migration:run`. The new migration records approval
  provenance and refuses ambiguous historical decisions until they are classified from audit
  history; see the [upgrade instructions](docs/cookbook/account-admission.md#upgrade-existing-approval-records).
- All four apps add a migration that makes Masquerade's idle mode ID nullable and adds
  `ended_mode_fingerprint`. The migration hashes each retired idle mode ID before clearing it,
  preserving context revisions, nonces and active modes. Take a pre-upgrade backup, stop old
  instances, and run `node ace migration:run` before starting the new versions. Downgrading idle
  rows requires that backup; the migration refuses to invent retired IDs. See
  [the upgrade instructions](docs/cookbook/masquerade-with-account-kit.md#upgrade-idle-mode-storage).
- Hypermedia, React and Vue use Confirm Action with Password 0.11.0. Verification recovery permits
  an immediate fresh link after confirmed delivery failure. Delivered links and unknown
  follow-up outcomes retain their normal resend cooldown; recovery feedback distinguishes these
  cases and directs users to the dashboard resend action.
- Browser examples treat an expired persisted support mode as inactive. If starting a new mode
  reports stale context while clearing the expired row, retry explicitly with the refreshed
  context. Client-side expiry and back/forward recovery remain covered.
- Invitation examples preserve a live scope owner when the inviter leaves. Social callback
  examples use the current `kind` discriminator, and account-linking fixtures use verified local
  email addresses.

## v0.19.0

- All four starters use Account Kit 0.13.0, Access Control 0.7.0, Masquerade 0.10.0,
  Origin Guard 0.6.0, Request Deduplication 0.6.0, Lucid Checked Columns 0.6.0 and
  Lucid Soft Delete 0.6.0. Their user models compose the renamed `withSoftDeletes` mixin.
- All four starters count Unicode code points when validating new passwords, matching Account Kit.
- API uses Account Admission 0.3.0 and SQLite Backup 0.7.0. Bearer tokens remain the default.
- Hypermedia, React and Vue use Confirm Action with Password 0.9.0. Stop the old app and run
  `node ace migration:run` from its directory before starting the upgrade. The reversible
  migration renames `password_confirmations.sign_in_id` to `account_session_id` and preserves
  existing confirmations and pending drafts.

## v0.18.0

- API, Hypermedia, React and Vue now use Account Kit 0.11.0, Access Control 0.5.0,
  Masquerade 0.8.0 and Request Deduplication 0.4.0. The renamed package is
  `@kevinjohn/adonisjs-request-deduplication`. Existing note retry identifiers and receipt tables
  stay the same.
- The API uses the standalone Account Admission 0.1.0 package. Bearer tokens remain the default.
  Existing admission records and public error codes are preserved. Operator commands now use
  `admission:*`.
- Hypermedia, React and Vue use Confirm Action with Password 0.7.0. Before starting an upgraded
  browser app, run `node ace migration:run` from its directory. The reversible migration renames
  `password_confirmations.action` to `operation` and preserves existing rows.
- Browser development email previews are saved as one private file per message in the app’s
  `tmp/mailbox/` directory. To follow a password-reset, verification or invitation link, open the
  newest message there. Vite excludes that directory from file serving. Configure an email
  transport before running in production.
- The API validates social callback inputs, and Hypermedia validates form input before saving it
  for redisplay. The API test environment uses memory sessions. Hypermedia continues testing its
  configured database session store.

## v0.17.1

- All four starters adopt Account Kit 0.8.0, Access Control 0.4.1, Masquerade 0.7.1
  and Duplicate Request Guard 0.3.1.
- Hypermedia, React and Vue adopt Confirm Action with Password 0.6.0. The API keeps bearer
  tokens as its default.

## v0.17.0

- All four starters adopt Account Kit 0.7.0, Access Control 0.4.0, Masquerade 0.7.0,
  Duplicate Request Guard 0.3.0, Lucid Checked Columns 0.4.0, Lucid Soft Delete 0.4.0
  and Origin Guard 0.4.0.
- Hypermedia, React and Vue adopt Confirm Action with Password 0.5.0 and use the native
  Account Kit session guard. Rejected browser sign-ins are cleared before Masquerade context;
  affected users need to sign in again. The API adopts SQLite Backup 0.5.0 and keeps bearer
  tokens as its default, with a separate CSRF-protected session reference.
- Use the published package exception constructors while preserving the examples' response shapes.
- Reading-list controllers use model scopes for owner filters. They handle invalid stored labels by
  exception identity, table and column, and leave other failures to the framework handler.
- The existing Masquerade migrations use the package's frozen V1 schema helpers.
  No new app migrations are required.

## v0.16.1

- All four starters adopt Account Kit 0.6.1, Access Control 0.3.4, Masquerade 0.6.1,
  Duplicate Request Guard 0.2.3, Lucid Checked Columns 0.3.3,
  Lucid Soft Delete 0.3.3 and Origin Guard 0.3.3.
- Hypermedia, React and Vue adopt Confirm Action with Password 0.4.1. The API adopts
  SQLite Backup 0.4.3 and continues to use bearer tokens.
- The API uses the injected Account Kit admission service and covers approval and revocation
  through the configured routes.
- The starters use Vine to validate note requests. The API covers replaying the original
  result, and the browser examples cover preserving a secure-note draft when validation fails.
- The examples and user stories use consistent names for the code that handles these flows.

This release adds no app migrations.

## v0.16.0

- All four starters adopt Account Kit 0.5.0, Access Control 0.3.0 and Masquerade 0.5.0.
  Hypermedia, React and Vue also adopt Confirm Action with Password 0.3.0.
- Hypermedia now resolves Assembler 8.6.0, matching the other three starters and satisfying
  Access Control's optional peer requirement.

The API continues to use bearer tokens. This update adds no migrations.

## v0.15.5

- The API starter adopts SQLite Backup 0.3.3. `db:upgrade` now exits non-zero when a migration
  fails, and generates the schema only after a successful migration.

The API continues to use bearer tokens. This release requires no new migrations.

## v0.15.4

- All four starters adopt Account Kit 0.4.2, Access Control 0.2.3, Masquerade 0.4.3 and
  Duplicate Request Guard 0.1.3. Hypermedia, React and Vue adopt Confirm Action with Password 0.2.2.
  This is the compatible set for these releases.
- The root, React and Vue quickstarts run `node ace codegen` before `node ace migration:run`, and
  the React and Vue guides use frozen installs.
- `pnpm test:app` gives each run its own working copy, so overlapping checks no longer delete each
  other's files. Browser runs wait for the Vite instance they started within one startup deadline,
  and fail with Vite's error when its port is already taken.

The API continues to use bearer tokens. This release requires no new migrations.

## v0.15.3

- All four starters adopt Access Control 0.2.2, Masquerade 0.4.2 and Duplicate Request Guard 0.1.2.
- All four use Account Kit 0.4.1. Hypermedia, React and Vue use Confirm Action with Password 0.2.1.
  This is the compatible set for these releases.

The API continues to use bearer tokens. This release requires no new migrations.

## v0.15.2

- The Hypermedia browser test now verifies that signing out clears an unspent secure-note draft
  and password confirmation. The saved note survives sign-out, and the same account can sign
  back in, confirm a fresh draft and save it.

All four starters retain the dependency versions listed in [v0.15.1](#v0151). This release
requires no new migrations.

## v0.15.1

All four starters adopt these package patches:

- Account Kit 0.4.1, Access Control 0.2.1 and Masquerade 0.4.1.
- Duplicate Request Guard 0.1.1, Lucid Checked Columns 0.2.1, Lucid Soft Delete 0.2.1 and Origin Guard 0.2.1.

Hypermedia, React and Vue also adopt Confirm Action with Password 0.2.1. The API adopts SQLite Backup 0.3.2 and continues to use bearer tokens.

This release adds no app migrations. Existing deployments upgrading from an earlier release should apply the migrations listed for that release before deploying.

## v0.15.0

- The API starter now includes SQLite Backup 0.3.1. Set `SQLITE_BACKUP_DIRECTORY` when using its SQLite connection to enable the backup commands.
- The [recovery recipe](docs/cookbook/sqlite-backup.md) walks through creating and verifying a backup, staging a restore to a separate file and reading a seeded account from that file. The API integration test also checks that an edit made after the backup remains in the live database.

Hypermedia, React and Vue carry forward from v0.14.1 unchanged. No new database migration is required.

## v0.14.1

- Prevent pending secure-note text from appearing to another account after self-deletion and a new sign-in. Account deletion now revokes the registered sign-in and clears its browser session.
- Preserve a newer password confirmation when an older save response arrives late. Pending notes belong to the registered sign-in; consuming the confirmation, removing the pending row and saving the note share one transaction.
- Give Hypermedia's notes form an explicit POST action and disable submission until JavaScript initializes, preventing private draft text from entering a URL.
- Add account-switch, overlapping-response, JavaScript-disabled and missing-CSRF regression coverage. Assert the intended safe reading-list error response and correct the v0.14.0 changelog heading.

### Migration requirements

For existing Hypermedia, React and Vue installations adopting these changes, run `node ace migration:run --force` from the app directory before serving the updated app. The new `1810000003003_create_pending_secure_notes.ts` migration creates `pending_secure_notes`, linked to the existing `account_sessions` and `password_confirmations` tables. Apply all outstanding migrations in order; do not copy this table into an unrelated application without its corresponding secure-note implementation.

Previously pending session-based notes require fresh password confirmation. Already saved secure notes are preserved. The API needs no new migration for this patch and retains bearer-token authentication. Package versions, dependency declarations and lockfiles are unchanged.

## v0.14.0

All four apps validate their public origin with Origin Guard 0.2.0, demonstrate note replay with Duplicate Request Guard 0.1.0, and validate reading-list labels with Lucid Checked Columns 0.2.0. Hypermedia, React and Vue also use Confirm Action with Password 0.2.0 and Account Kit session management for one-use secure-note writes. Browser note retries retain their command after a lost response, and secure-note saves reject stale confirmations from another tab. API reading lists enforce Account Kit account restrictions. The guarded-note example uses SQLite. Existing browser sessions require one fresh sign-in when adopting this change. The API uses bearer tokens.

## v0.13.0

Starter Examples now owns the four runnable apps and their integration tests. Edit an app in
this repository. The cookbook shows how to combine the released packages using the tested source.

Compared with v0.12.0, every app uses Lucid Soft Delete 0.2.0 and demonstrates explicit
deleted-account administration. Account Kit 0.4.0, Masquerade 0.4.0 and Access Control 0.2.0
are the same in all four. The API uses bearer tokens and moves from better-sqlite3 ^12.11.1
to ^13.0.3. Hypermedia, Inertia React and Inertia Vue use sessions and keep their SQLite driver
range. Each browser app exposes the updated administration navigation in its own UI.
