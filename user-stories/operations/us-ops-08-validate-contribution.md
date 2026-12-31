# US-OPS-08 — Validate a contribution

As a repository contributor, I want to run repository checks and direct app checks for affected kits so that I can catch documentation, tooling and app issues before submitting changes.

**Status:** Operator; source-reviewed availability, not runtime-tested.
**Access:** Repository contributor with the supported Node.js 24.11.1+/pnpm toolchain and installed dependencies.
**Entry:** `pnpm check`, followed by `pnpm test:app --kit NAME [--install-browsers]` for each affected kit.
**Documentation:** [Run an app](../../README.md#run-an-app), [repository check scripts](../../package.json).
**Source:** [Check scripts](../../package.json), [App test command](../../bin/test_app.ts), [App test runner](../../src/app_test.ts), [complete test-result collector](../../src/e2e_metrics.ts).
**Coverage:** [App test specifications](../../tests/tooling/app_test.spec.ts), [tooling tests](../../tests/tooling).

## Acceptance criteria

- `pnpm check` runs repository formatting, lint, typecheck and the Japa tooling suite.
- Run `pnpm test:app --kit NAME [--install-browsers]` for each affected app; it installs and checks that committed app in a disposable copy, then runs its tests.
- Each app test command must emit a complete Japa summary with at least one passing case and no failed, skipped or pending cases. Missing, empty, zero-pass or inconsistent summaries fail even when the command exits successfully. The API app's default, session and admission-domain suites are checked separately.
- `--install-browsers` installs Chromium when needed; without it, browser tests still run and require an existing browser installation.
- A failing command exits unsuccessfully. Repository checks do not replace app runtime checks, and app checks do not replace repository checks.

## User flow

```mermaid
flowchart TD
    A["Run pnpm check"] --> B{"Repository checks pass?"}
    B -->|No| C["Read failed check and correct the contribution"]
    B -->|Yes| D["Run test:app for each affected kit"]
    D --> E{"App checks pass?"}
    E -->|No| C
    E -->|Yes| F["Review the results before submitting"]
```

## Code flow

Scope: repository validation commands and the changed-check planner; this story does not claim a run was performed.

```mermaid
flowchart TD
    A["pnpm check scripts"] --> B["format:check, lint, typecheck, test"]
    B --> C["Repository check result"]
    D["pnpm test:app --kit NAME"] --> E["Copy selected committed app; install and prepare"]
    E --> F["Run available checks and each test suite"]
    F --> G["collectTestResults checks each suite summary"]
    G --> H{"At least one pass, no failed, skipped or pending cases?"}
    H -->|No| I["App check fails"]
    H -->|Yes| J["Selected app check result"]
```

**Code references:** [Check scripts](../../package.json), [Changed-file check command](../../bin/check_changed.ts), [Changed-check planner](../../src/check_changed_plan.ts), [App test runner](../../src/app_test.ts), [complete test-result collector](../../src/e2e_metrics.ts).
