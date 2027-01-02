# US-OPS-09 — Run package operator commands in a kit

As a kit operator, I want to run the Ace commands that the installed Account Kit, Masquerade, Access Control and SQLite Backup packages register so that I can perform their operator tasks from the kit's own application directory.

**Status:** Operator. Source-reviewed for Account Kit 0.18.2, Masquerade 0.15.1, Access Control 0.11.2 and SQLite Backup 0.11.6. Flag spellings are the kebab-case form Ace derives from each declared flag.
**Access:** Kit operator with the kit's dependencies installed, a configured `.env` and, for commands that read or write application data, a migrated database.
**Entry:** From `apps/<kit>`: `node ace <command>`, for a command registered by that kit's `commands` list in `adonisrc.ts`.
**Documentation:** [Run an app](../../README.md#run-an-app).
**Source:** [Hypermedia Ace registration](../../apps/hypermedia/adonisrc.ts), [API Ace registration](../../apps/api/adonisrc.ts), [React Ace registration](../../apps/inertia-react/adonisrc.ts), [Vue Ace registration](../../apps/inertia-vue/adonisrc.ts). Command behavior is supplied by the installed package modules.

## Acceptance criteria

- Every kit registers three package command modules: Account Kit (`@kevinjohn/adonisjs-account-kit/commands`), Masquerade (`@kevinjohn/adonisjs-masquerade/commands`) and Access Control (`@kevinjohn/adonisjs-access-control/commands`).
- The API kit additionally registers Account Admission ([US-OPS-10](us-ops-10-run-admission-commands.md)) and the [SQLite Backup 0.11.8 commands export](https://github.com/Kevinjohn/oss-adonisjs-sqlite-backup/blob/v0.11.8/package.json#L26-L29). The package generates its command index during build and exports it as `./commands`. The index exposes [`db:backup`](https://github.com/Kevinjohn/oss-adonisjs-sqlite-backup/blob/v0.11.8/commands/db_backup.ts) (`create`, `list`, `verify`, `restore-prepare`, `prune`) and [`db:upgrade`](https://github.com/Kevinjohn/oss-adonisjs-sqlite-backup/blob/v0.11.8/commands/db_upgrade.ts). The app recipe uses the create, verify and restore stages in [US-OPS-11](us-ops-11-recover-a-sqlite-row.md).
- A command that is not registered by the kit is not available in that kit. Application commands in a kit's `./commands` directory are scanned separately.
- The sandbox does not wrap these commands. The command loaders define the available package commands. The current Masquerade module also registers `masquerade:eject-bar`; see [US-OPS-20](us-ops-20-eject-masquerade-bar.md) for its path and overwrite behavior.

### Account Kit commands (0.18.2, `/commands`)

| Command                         | Arguments and flags                                                                                                                                                                                                                                                                | Purpose (package description)                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `account-kit:prune`             | `--batch-size` (number, 1–1000), `--max-batches` (number, 1–1000), `--dry-run` (boolean: count expired rows without deleting)                                                                                                                                                      | Remove expired password-reset, invitation, email-verification, magic-link, social authentication and session rows |
| `account-kit:setup`             | `--input` (path to typed noninteractive JSON choices), `--apply` (apply the complete conflict-free plan; preview is the default), `--check`, `--production`, `--retirement-maintenance-window`, `--migration-directory`, `--env` (repeatable `NAME=value`); does not start the app | Inspect, preview and apply Account Kit onboarding choices                                                         |
| `account-kit:retirement-impact` | `--quiet` (return the structured result without printing it), `--only-when-retiring` (with `--quiet`), `--keep-password-login`, `--providers` (comma-separated provider names remaining after the change)                                                                          | Count accounts affected by retiring login methods                                                                 |
| `account-kit:doctor`            | `--app-url` (fallback backend origin)                                                                                                                                                                                                                                              | Check config, limiter, APP_URL and database tables for Account Kit                                                |
| `account-kit:invite`            | argument `email`; `--role` (required, 1–64 characters), `--scope` (1–255 characters), `--print` (print the acceptance link instead of emailing it)                                                                                                                                 | Invite an email address as an operator, replacing a pending invitation only for the same address and scope        |
| `account-kit:reset-link`        | argument `email`; `--print` (print the reset link instead of emailing it)                                                                                                                                                                                                          | Issue a password-reset link for an account, replacing its live reset link                                         |
| `account-kit:openapi`           | `--output` (write to this file instead of stdout), `--title`, `--api-version`                                                                                                                                                                                                      | Print an OpenAPI 3.1 document for the registered managed routes                                                   |

### Masquerade commands (0.15.1, `/commands`)

| Command                | Arguments and flags                                                                                                                                                                                                                                    | Purpose (package description)                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `masquerade:prune`     | `--batch-size` (number, 1–1000, default 100)                                                                                                                                                                                                           | Expire outdated masquerade modes and prune retained events                                                                                                  |
| `masquerade:routes`    | `--verify` (exit 1 for findings), repeatable `--allow-outside-effective` (exact route exclusions in verify mode)                                                                                                                                       | Report masquerade route coverage and markers. Verification reports unclassified or incompatible routes.                                                     |
| `masquerade:status`    | `--limit` (number, 1–1000, default 50)                                                                                                                                                                                                                 | List active masquerade modes (namespace, actor, incarnation, target, access, expiry)                                                                        |
| `masquerade:eject-bar` | `--dir` (relative directory, default `resources/masquerade-bar`), `--force` (overwrite existing files)                                                                                                                                                 | Copy the default bar HTML, CSS and JS into the app for customisation; refuses unsafe paths and existing files unless forced, and rolls back partial writes. |
| `masquerade:stop`      | `--actor` (operator account ID, at most 255 bytes), `--incarnation` (only with `--actor`, at most 128 bytes), `--all` (scan active modes in batches), `--force` (skip the `--all` confirmation); pass exactly one of `--actor` or `--all`, else exit 1 | End an operator's active mode or scan for modes to stop in bounded batches                                                                                  |

### Access Control commands (0.11.2, `/commands`)

| Command                 | Arguments and flags                                                        | Purpose (package description)                                                                                                                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access-control:doctor` | `--scope` (restrict the row checks to one scope id), `--json` (print JSON) | Check the memberships table against `config/access_control.ts` and the installed Account Kit version (exactly 0.19.1); exit code 0 when every check passes; 1 when a check fails, including a missing memberships table or column, missing or mismatched Account Kit; 2 when the doctor could not run, including an unreadable installed package manifest |

- `masquerade:prune` processes expiry and event retention in a bounded pass. If a phase fails, it exits unsuccessfully and reports the failed phase plus confirmed expiry/deletion counts; an uncertain commit is identified separately.
- `masquerade:status` applies its limit after excluding modes whose deadlines had passed when the scan began. Its table rows show the selected active mode summaries.
- `masquerade:stop --all` also scans expired modes and reports them separately when cleared. If the scan reaches its batch limit or makes no progress, it reports how many modes it stopped and asks the operator to retry.
- With Lucid, status and bulk stop warn once per skipped owner in the scanned range when an active row is malformed or its revision is exhausted. The warning shows namespace, actor ID and incarnation, with binary key components shown as `blobHex`. Inspect the reported rows in the control store. They stay active in storage and do not count toward the list limit or the stopped or expired totals. See the [Masquerade operator guide](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.4/docs/guide/operations.md#see-and-end-active-modes).

## User flow

```mermaid
flowchart TD
    A["Operator opens a kit application directory"] --> B["Runs node ace with a registered package command"]
    B --> C{"Command registered by this kit?"}
    C -->|No| D["Command is unavailable in this kit"]
    C -->|Yes| E["Package command runs with the kit's configuration"]
    E --> F["Operator reads the command output"]
```

## Code flow

The flow ends when Ace hands the command to the registered package loader. The [Masquerade operator guide](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.4/docs/guide/operations.md#see-and-end-active-modes) documents status and bulk stop. The [SQLite recovery drill](us-ops-11-recover-a-sqlite-row.md) follows the API kit’s backup commands.

```mermaid
flowchart TD
    A["node ace in apps/kit"] --> B["adonisrc.ts commands list"]
    B --> C["account-kit/commands"]
    B --> D["masquerade/commands"]
    B --> E["access-control/commands"]
    B --> F{"API kit?"}
    F -->|Yes| G["account-admission/commands"]
    F -->|Yes| S["sqlite-backup/commands"]
    S --> H
    C --> H["Package command runs against kit config"]
    D --> H
    E --> H
    G --> H
```

**Code references:** [Hypermedia adonisrc](../../apps/hypermedia/adonisrc.ts), [API adonisrc](../../apps/api/adonisrc.ts), [React adonisrc](../../apps/inertia-react/adonisrc.ts), [Vue adonisrc](../../apps/inertia-vue/adonisrc.ts), [App Ace entry](../../apps/hypermedia/ace.js).
