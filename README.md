# AdonisJS Starter Examples

Four runnable AdonisJS 7 applications showing how the `oss-adonisjs-*` packages fit together in real
code, backed by a [shared cookbook](docs/cookbook/README.md) and end-to-end tests.

Reading individual package docs tells you how one piece works; these apps show the wiring between
them — guard ordering, middleware stacks, CSRF/origin handling, transactional request
deduplication, password confirmation and masquerade context headers — across four frontend styles.

## What is included

| App                                      | Auth & UI style                    | Packages demonstrated                                                                                                                                               |
| ---------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [apps/api](apps/api)                     | Bearer tokens (JSON API)           | Account Kit, Account Admission, Access Control, Masquerade, Audit Log, Lucid Soft Delete, Origin Guard, Request Deduplication, Lucid Checked Columns, SQLite Backup |
| [apps/hypermedia](apps/hypermedia)       | Browser sessions (Edge)            | Account Kit, Access Control, Masquerade, Confirm Action with Password, Audit Log, Lucid Soft Delete, Origin Guard, Request Deduplication, Lucid Checked Columns     |
| [apps/inertia-react](apps/inertia-react) | Browser sessions (Inertia + React) | Same browser stack as Hypermedia                                                                                                                                    |
| [apps/inertia-vue](apps/inertia-vue)     | Browser sessions (Inertia + Vue)   | Same browser stack as Hypermedia                                                                                                                                    |

Every release tag (for example `v0.27.0`) pins a verified, tested combination of package versions
across all four apps.

## Start a new app

Create an application from the [Inertia React starter](starters/inertia-react/README.md), a clean
copy of the Inertia React stack without the example features and test hooks. The
[v0.27.0 changelog](CHANGELOG.md#v0270) lists the versions included in the starter.

```sh
pnpm create adonisjs@latest my-app -K=github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#v0.27.0
```

To add the packages to an application you already have, follow
[Adopt the account packages in an existing app](docs/cookbook/adopt-in-existing-app.md).

## Run an app

Each app has its own `package.json` and lockfile:

```sh
cd apps/<kit>   # api | hypermedia | inertia-react | inertia-vue
pnpm install --frozen-lockfile
cp .env.example .env
node ace generate:key
node ace codegen
node ace migration:run
pnpm dev
```

To run an app's test suite from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm test:app --kit api
# Add --install-browsers on a fresh machine for hypermedia, inertia-react or inertia-vue
```

Each test command must report at least one passing test and no failed, skipped or pending tests.
Both `pnpm test:app` and `pnpm test:starter` fail if the test summary is missing or incomplete.

The API check runs the default access-token suite followed by the session reference suite.
The session run uses database-backed sessions. A separate admission run restricts admission
to `example.test` to exercise the domain refusal case. All three runs use the selected database.

`pnpm test:starter` creates an app from the committed starter with `create-adonisjs`, then runs its
migrations, package checks, type check, lint, build and tests in a temporary folder.

## PostgreSQL 16

The four apps default to SQLite. To run an example on PostgreSQL, follow the setup above through
`cp .env.example .env`. Create a database owned by the configured user, then set
`DB_CONNECTION=postgres`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` and `DB_DATABASE` in
that `.env` file. Resume at key generation and run the migrations. The API's SQLite backup tools
are available only when the app uses SQLite.

For local app checks, Docker can provision an isolated PostgreSQL 16 container and a separate
development and test database for each app. Run from the repository root:

```sh
pnpm test:pg
pnpm test:pg --kit inertia-react --install-browsers
```

The runner removes its container and data at the end of each run. Use `DB_PORT` to override the
default localhost port (55436) and `PG_CONTAINER_NAME` to override the container name. For manual
development, `pnpm pg:start` creates the same databases with user and password `starter`. Database
names use the kit name with underscores, for example `starter_inertia_react` and
`starter_inertia_react_test`. Run `pnpm pg:stop` with the same container name to remove the
development container and its data.

To run `pnpm test:app --kit <kit>` against your own server, export the PostgreSQL settings above
and `DB_TEST_DATABASE` in your shell. Tests require a dedicated database different from the
exported `DB_DATABASE`. App checks migrate and truncate only the dedicated test database.
The Docker launcher compares the ordinary database's schema and data before and after each check.
The release and changed-file matrices use SQLite for their disposable app copies.

The guarded-note example runs on SQLite and PostgreSQL with Request Deduplication 0.12.0.

## Verify a release candidate

```sh
pnpm test:e2e:all
pnpm test:e2e:all --fail-fast --install-browsers
pnpm test:rc --packages-dir /path/to/package-checkouts
pnpm test:rc --archives /absolute/path/to/archives.json --evidence /absolute/path/to/result.json
```

The matrix runs all four examples and the downloadable starter. Browser tests use the Vite assets
from each kit's production build and an isolated test database. The final table reports test cases,
elapsed time, and Chromium console, page and network errors. The default runs all kits even if one
fails. Use `--fail-fast` to stop after the first failing kit or `--install-browsers` to provision
Chromium. The `HTTP 4xx` column counts browser reports of refused requests separately from
runtime errors. To run one kit, use `pnpm test:app --kit inertia-react --production-assets`.
Run the matrices sequentially on the same host because the starter's functional suite uses
port 3334.

Before using `test:rc`, build each `oss-adonisjs-*` dependency checkout with `pnpm build`. The runner
finds the checkout names from the apps' pinned release URLs, packs the existing build outputs once,
and substitutes those tarballs for matching packages in all disposable apps and the scaffolded
starter. It resolves candidate dependencies there using pnpm. The checked-in manifests and
lockfiles stay intact. If local versions are incompatible, the matrix identifies which consumers
fail and at which step.

To exercise archives prepared by the release workflow, pass an absolute JSON manifest and an absolute
evidence output path. The manifest contains one entry for each package used by the examples:

```json
{
  "archives": [
    {
      "name": "@kevinjohn/adonisjs-account-kit",
      "repository": "oss-adonisjs-account-kit",
      "version": "0.17.4",
      "commit": "<40-character commit SHA>",
      "sha256": "<64-character archive SHA-256>",
      "path": "/absolute/path/to/account-kit.tgz"
    }
  ]
}
```

Include all packages from the consumer release URLs. The runner checks each archive digest and its
embedded package name and version, installs the archives in disposable apps and the scaffolded starter,
and confirms that the installed direct and transitive package tree and generated lockfile selected the
archives. Every app and the downloadable starter must pass with at least one passing test and no
failed tests. The result JSON lists each target, the number of passing tests, and the archive digests
selected there. Source manifests and lockfiles are checked for changes before the evidence file is
written. Add `--install-browsers` when Chromium is not already available on the host.

## Key integration details

- **API masquerade context.** See [API team requests](#api-team-requests) for bearer-token team routes.
- **Browser password confirmation.** The three session apps demonstrate two-step password
  confirmation for a secure note, rejecting active masquerade and spending the confirmation inside
  the write transaction; see the
  [password confirmation recipe](docs/cookbook/password-confirmation.md).
- **Admission commands.** The API app uses the standalone Account Admission package (`admission:*`
  Ace commands). See the [admission recipe](docs/cookbook/account-admission.md) and
  [operator commands](user-stories/operations/us-ops-10-run-admission-commands.md).

## API team requests

For the scoped API team read and rename, use a bearer token with the `masquerade` ability. Login
returns a full-access token with this ability. Read `GET /masquerade` with the same bearer token and
send its `contextToken` as `X-Masquerade-Context` on `PUT` or `PATCH /api/v1/teams/:scopeId`,
including while idle. Refresh the context after starting or stopping masquerade. Scoped team membership follows
the effective account. Account management and deleted-account administration use the raw guard.
Self-deletion and deleted-account administration also apply Account Kit's credential and
restriction checks. Soft deletion atomically protects ownership, cleans up memberships and
admission records, and revokes existing credentials; restoring the account requires a fresh
sign-in. See the [soft-delete recipe](docs/cookbook/soft-delete-with-account-kit.md).

## Package ecosystem

- [Account Kit](https://github.com/Kevinjohn/oss-adonisjs-account-kit) ·
  [Account Admission](https://github.com/Kevinjohn/oss-adonisjs-account-admission) ·
  [Access Control](https://github.com/Kevinjohn/oss-adonisjs-access-control) ·
  [Confirm Action with Password](https://github.com/Kevinjohn/oss-adonisjs-confirm-action-with-password) ·
  [Masquerade](https://github.com/Kevinjohn/oss-adonisjs-masquerade)
- [Audit Log](https://github.com/Kevinjohn/oss-adonisjs-audit-log) ·
  [Request Deduplication](https://github.com/Kevinjohn/oss-adonisjs-duplicate-request-guard) ·
  [Origin Guard](https://github.com/Kevinjohn/oss-adonisjs-origin-guard) ·
  [Lucid Checked Columns](https://github.com/Kevinjohn/oss-adonisjs-lucid-checked-columns) ·
  [Lucid Soft Delete](https://github.com/Kevinjohn/oss-adonisjs-lucid-soft-delete) ·
  [SQLite Backup](https://github.com/Kevinjohn/oss-adonisjs-sqlite-backup)
- [Code Conventions](https://github.com/Kevinjohn/oss-adonisjs-code-conventions)

## Where to go next

- **Adopt in an existing app**: [docs/cookbook/adopt-in-existing-app.md](docs/cookbook/adopt-in-existing-app.md)
  — guided setup or application-owned wiring, provider and middleware order, and verification.
- **Cookbook**: [docs/cookbook/README.md](docs/cookbook/README.md) — step-by-step wiring extracted
  from these apps.
- **User stories**: [user-stories/README.md](user-stories/README.md) — source-reviewed cross-package
  journeys and Mermaid diagrams.
- **Project files**: [CHANGELOG.md](CHANGELOG.md), [DECISIONS.md](DECISIONS.md).

## License

[MIT](LICENSE.md)
