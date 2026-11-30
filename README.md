# AdonisJS Starter Examples

Four runnable AdonisJS 7 applications showing how the `oss-adonisjs-*` packages fit together in real
code, backed by a [shared cookbook](docs/cookbook/README.md) and end-to-end tests.

Reading individual package docs tells you how one piece works; these apps show the wiring between
them — guard ordering, middleware stacks, CSRF/origin handling, transactional request
deduplication, password confirmation and masquerade context headers — across four frontend styles.

## What is included

| App                                      | Auth & UI style                    | Packages demonstrated                                                                                                                                |
| ---------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [apps/api](apps/api)                     | Bearer tokens (JSON API)           | Account Kit, Account Admission, Access Control, Masquerade, Lucid Soft Delete, Origin Guard, Request Deduplication, Lucid Checked Columns            |
| [apps/hypermedia](apps/hypermedia)       | Browser sessions (Edge)            | Account Kit, Access Control, Masquerade, Confirm Action with Password, Lucid Soft Delete, Origin Guard, Request Deduplication, Lucid Checked Columns |
| [apps/inertia-react](apps/inertia-react) | Browser sessions (Inertia + React) | Same browser stack as Hypermedia                                                                                                                     |
| [apps/inertia-vue](apps/inertia-vue)     | Browser sessions (Inertia + Vue)   | Same browser stack as Hypermedia                                                                                                                     |

Every release tag (for example `v0.18.0`) pins a verified, tested combination of package versions
across all four apps.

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

## Key integration details

- **API masquerade context.** Bearer-token team routes use tokens with the `masquerade` ability.
  Fetch `GET /masquerade` and send its `contextToken` as `X-Masquerade-Context` on team writes
  (including while idle), refreshing after starting or stopping masquerade. Account management and
  deleted-account admin routes stay on the raw Account Kit guard.
- **Browser password confirmation.** The three session apps demonstrate two-step password
  confirmation for a secure note, rejecting active masquerade and spending the confirmation inside
  the write transaction; see the
  [password confirmation recipe](docs/cookbook/password-confirmation.md).
- **Admission commands.** The API app uses the standalone Account Admission package (`admission:*`
  Ace commands); see
  [us-ops-10-run-admission-commands.md](user-stories/operations/us-ops-10-run-admission-commands.md).

## Package ecosystem

- [Account Kit](https://github.com/Kevinjohn/oss-adonisjs-account-kit) ·
  [Account Admission](https://github.com/Kevinjohn/oss-adonisjs-account-admission) ·
  [Access Control](https://github.com/Kevinjohn/oss-adonisjs-access-control) ·
  [Confirm Action with Password](https://github.com/Kevinjohn/oss-adonisjs-confirm-action-with-password) ·
  [Masquerade](https://github.com/Kevinjohn/oss-adonisjs-masquerade)
- [Request Deduplication](https://github.com/Kevinjohn/oss-adonisjs-duplicate-request-guard) ·
  [Origin Guard](https://github.com/Kevinjohn/oss-adonisjs-origin-guard) ·
  [Lucid Checked Columns](https://github.com/Kevinjohn/oss-adonisjs-lucid-checked-columns) ·
  [Lucid Soft Delete](https://github.com/Kevinjohn/oss-adonisjs-lucid-soft-delete) ·
  [SQLite Backup](https://github.com/Kevinjohn/oss-adonisjs-sqlite-backup)
- [Code Conventions](https://github.com/Kevinjohn/oss-adonisjs-code-conventions)

## Where to go next

- **Cookbook**: [docs/cookbook/README.md](docs/cookbook/README.md) — step-by-step wiring extracted
  from these apps.
- **User stories**: [user-stories/README.md](user-stories/README.md) — source-reviewed cross-package
  journeys and Mermaid diagrams.
- **Coding agents**: [AGENTS.md](AGENTS.md) and [DECISIONS.md](DECISIONS.md).
- **Project files**: [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE.md)
