# US-OPS-16 — Adopt Account Kit with guided setup

As an AdonisJS app operator, I want to preview and apply Account Kit setup choices so that I can add account services to an existing app while reviewing the generated changes first.

**Status:** Operator; source-reviewed against Account Kit v0.17.3, not runtime-tested here.
**Access:** App operator with the Account Kit package, its Ace commands registered, TypeScript 5.9.3 or newer 5.x (or 6.0.3 or newer 6.x), and access to the application files. A reconfiguration can also require the booted app and database for the read-only login-method inventory.
**Entry:** From the app root, run `node ace account-kit:setup`; provide choices interactively, or use `--input=choices.json` for typed noninteractive choices.
**Documentation:** [Guided setup and its prerequisites](../../docs/cookbook/adopt-in-existing-app.md#guided-setup-or-application-owned-wiring) and the [pinned Account Kit setup guide](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/docs/guide/setup.md#run-setup).
**Source:** [Account Kit v0.17.3 `SetupAccountKit.run`](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/commands/setup.ts), [`inspectSetup`](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/src/setup/inspect.ts), [`planParsedSetup`](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/src/setup/plan.ts), and [`applySetup`](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/src/setup/apply.ts).
**Coverage:** [Starter setup-preview check](../../src/starter_test.ts), [starter test assertions](../../tests/tooling/starter_test.spec.ts), and [pinned setup command tests](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/tests/setup_command.spec.ts).

## Acceptance criteria

- Account Kit and the limiter are installed, `@kevinjohn/adonisjs-account-kit/commands` is registered in `adonisrc.ts`, and the selected authentication guard and user model are available for inspection. Setup reads application sources without evaluating application configuration. A guard provider imported from another module may need its user model checked by the operator.
- The operator chooses a session guard for a browser app or an access-token guard for an API app. `managed` is the default setup mode and offers endpoint groups. `services` skips the endpoint-group choices and clears the managed groups. The complete choice fields and generated-file list are in the [pinned setup choices reference](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/docs/reference/setup-choices.md).
- The default invocation previews and writes nothing. Interactive prompts are used only when `--input` and `--check` are absent; a noninteractive invocation needs `--input` or `--check`. A valid saved choice file seeds a later interactive run. `--input` reads that JSON file without prompting.
- `--apply` applies the whole plan only when diagnostics contain no errors and generated-file conflicts are absent. An existing `config/account_kit.ts` blocks first-time guided takeover. On reconfiguration, setup updates only files it can identify as setup-owned; an owner-edited generated file is reported as a conflict and kept unchanged. On an existing installation, setup also checks the live login methods; unavailable inventory or affected accounts can block retirement changes.
- `--check` reads `config/account_kit_setup.json`, writes nothing, and returns a failing exit status when configuration readiness is invalid. It cannot be combined with `--apply` or `--input`.
- `--production` adds deployment-origin and session checks. `--env=NAME=value` supplies a selected environment override and can be repeated; secrets should stay in environment files. `--migration-directory=path` selects a configured Lucid migration directory when static discovery cannot choose it. `--retirement-maintenance-window` confirms the operator's maintenance window when retiring login methods. Setup does not start the HTTP server. On an existing installation, it may boot the app's read-only `account-kit:retirement-impact` command to inspect live login methods; this requires usable app configuration and database access.
- After a successful apply, review the emitted changes and migrations, run the migrations separately, wire and verify credential-revocation behavior, then apply again to activate selected managed routes where required. `--check` verifies file/configuration readiness; it does not prove host callbacks or credential revocation work at runtime.
- Add companion packages only for the integrations the app chooses. Access Control, Masquerade, Confirm Action with Password, Account Admission, Lucid Soft Delete and Origin Guard have their own installation/configuration steps; they are not all prerequisites for Account Kit.

## Controls and results

- `node ace account-kit:setup [--input=path] [--apply] [--check] [--production] [--migration-directory=path] [--retirement-maintenance-window] [--env=NAME=value ...]`
- Preview reports selected pillars, planned file actions, differences, diagnostics, prerequisites, migration state and readiness as JSON. The pillars echo the choices. Read the diagnostics to see whether setup could inspect the actual guard and model. Blocking diagnostics stop before publication. Apply writes the conflict-free planned files. If application is interrupted after some writes, inspect the reported files and rerun with the same choices to finish. Migrations run separately after setup.
- `--check` reports whether the saved choices still match the app; the operator corrects blockers or owner edits and reruns the check.

## User flow

```mermaid
flowchart TD
    A["Install Account Kit and limiter; register its commands"] --> B["Choose browser session or API bearer setup"]
    B --> C["Run setup to preview, or supply --input choices"]
    C --> D{"Inspection and plan have errors or conflicts?"}
    D -->|Yes| E["Read diagnostics; fix prerequisites, conflicts or choices"]
    E --> C
    D -->|No, preview| F["Review proposed config, migrations and optional managed routes"]
    F --> G{"Apply the reviewed plan?"}
    G -->|No| H["Exit; no files written"]
    G -->|Yes| I["Run setup --apply"]
    I -->|Success| J["Review generated files and run migrations separately"]
    I -->|Interrupted after writing files| P["Inspect what was written and retry with the same choices"]
    P --> I
    J --> K["Wire and verify host-owned credential behavior"]
    K --> L["Apply again when ready to activate selected managed routes"]
    C --> M["Run --check against saved choices"]
    M --> N{"Readiness valid?"}
    N -->|No| E
    N -->|Yes| O["See configuration readiness; runtime behavior remains to verify"]
```

## Code flow

Scope: Account Kit v0.17.3 CLI inspection, planning, and publication. Package internals are pinned to tag `v0.17.3` (commit `1057020503e4035a7d70e6318c05027206b6a120`).

```mermaid
flowchart TD
    A["Ace loads SetupAccountKit.run"] --> B["#mode selects check, input or interactive"]
    B --> C["inspectSetup statically reads app config, routes, packages and migrations"]
    C --> D["#loadChoices reads input, prompts, or check's saved choices"]
    D --> E{"Existing installation?"}
    E -->|No| G["planParsedSetup builds changes, prerequisites, diagnostics and readiness"]
    E -->|Yes| F["#readRetirementInventory calls account-kit:retirement-impact"]
    F -->|Unavailable| H["Plan retains unavailable inventory state for retirement checks"]
    F -->|Available| G
    G --> I["SetupAccountKit prints JSON plan"]
    H --> I
    I --> J{"Mode and diagnostics?"}
    J -->|check| K["Set failure exit status if configurationValid is false; write nothing"]
    J -->|preview or error| L["Return without publication"]
    J -->|apply and no error diagnostics| M["applySetup rechecks and publishes conflict-free planned files"]
    M -->|Success| N["Report written files; operator reviews and runs migrations separately"]
    M -->|Partial publication| P["Report written paths and retain pending choices for retry"]
```

**Code references:** [v0.17.3 setup command](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/commands/setup.ts) (`#mode`, `#loadChoices`, `#readRetirementInventory`, `run`), [static inspector](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/src/setup/inspect.ts) (`inspectSetup`), [planner](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/src/setup/plan.ts) (`planParsedSetup`), [publisher](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/src/setup/apply.ts) (`applySetup`), [setup guide](https://github.com/Kevinjohn/oss-adonisjs-account-kit/blob/v0.17.3/docs/guide/setup.md), [local starter preview](../../src/starter_test.ts), and [local setup-preview assertions](../../tests/tooling/starter_test.spec.ts).
