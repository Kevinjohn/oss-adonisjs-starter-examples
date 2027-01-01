# US-OPS-15 — Independently verify the Inertia React starter

As a repository contributor, I want to scaffold and check the committed Inertia React starter in isolation so that I can catch template drift and setup failures before publishing a release.

**Status:** Operator; source-reviewed availability, not runtime-tested here.
**Access:** Repository contributor on Node.js 24 (24.11.1 or later) with pnpm 11.29.1, installed root dependencies, Git and network access. The default source path requires a clean committed `starters/inertia-react` tree.
**Entry:** From the repository root, run `pnpm install --frozen-lockfile`, then `pnpm test:starter`.
**Documentation:** [Starter README](../../starters/inertia-react/README.md), [getting-started guide](../../starters/inertia-react/docs/getting-started.md).
**Source:** [Starter command](../../bin/test_starter.ts), [starter verification runner](../../src/starter_test.ts), [starter CI workflow](../../.github/workflows/starter.yml).
**Coverage:** [Starter test specifications](../../tests/tooling/starter_test.spec.ts).

## Acceptance criteria

| Input/control                           | Kind                          | Required/default/conditions                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:starter`                     | Repository command            | Uses the committed starter at `HEAD`; it fails if `starters/inertia-react` has tracked or untracked changes. The test serves a `git archive` of that tree locally to `create-adonisjs`.                                                                                                                       |
| `--source <create-adonisjs kit source>` | Optional CLI option           | Omitted by default. When supplied, it selects an alternate source such as `github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#<ref>`. Use the source revision corresponding to the checkout; the runner specifically compares the scaffolded `database/schema.ts` with the committed file. |
| `GIGET_AUTH`                            | Optional environment variable | Used only by the scaffold command for authenticated source download; subsequent app checks do not receive it.                                                                                                                                                                                                 |

- The command creates a disposable app with `create-adonisjs`, explicitly selecting pnpm and verbose logging. It confirms `docs/getting-started.md` survives the generator's removal of the starter README.
- The runner regenerates `.adonisjs` and compares its files with the scaffolded committed versions, then runs `node ace migration:run` and compares `database/schema.ts` to the committed starter schema.
- It runs `node ace account-kit:doctor`, `node ace access-control:doctor` and `pnpm verify:routes`, then invokes `node ace account-kit:setup --input=<choices-file>` as a preview. This is not `--apply`: the starter owns its Account Kit integration. The runner checks that the preview output's `pillars` echo `session guard web` and `#models/user / users / integer`, that diagnostics contain no `authentication.guard` entry and no unexpected user-model errors. Since the pillars echo the supplied choices, that field alone does not prove which model the preview inspected. The preview may exit nonzero when the starter’s owned files conflict. The only permitted error messages in the user-model diagnostics are the two known `user.idType` and `user.model` messages for Account Kit 0.19.0.
- It then runs `pnpm typecheck`, `pnpm lint`, `pnpm build` and `pnpm test` in the disposable app. The test command must emit a complete Japa summary with at least one passing case and no failed, skipped or pending cases. Missing, empty, zero-pass, skipped, pending or inconsistent summaries fail verification even when the command exits successfully. A successful result verifies scaffolding, generated-file/schema consistency and those checks for the selected source. It does not run the repo-wide `pnpm check`, test an operator's own app, or establish that a production deployment is ready.
- A failed install, migration, doctor, route check, build, lint, type check or test stops verification. A failed file comparison or rejected preview stops it too. Correct the source or environment and rerun the command. A changed starter must first be committed for the default source path; for an alternate `--source`, select the matching checkout revision, including its committed schema. The runner removes its temporary app and installed packages after success or failure. On interruption it stops the active command before cleanup and exits with the signal status.

## User flow

```mermaid
flowchart TD
    A["Install locked repository dependencies and run pnpm test:starter"] --> B{"Starter source clean and scaffold succeeds?"}
    B -->|No| C["Read failure; commit or correct source/environment, then retry"]
    B -->|Yes| D["Review generated-file, migration and setup-preview checks"]
    D --> E{"All checks pass, including a complete passing test summary?"}
    E -->|No| C
    E -->|Yes| F["Use the result as starter verification evidence"]
    F --> G["For host adoption or deployment, follow docs/getting-started.md"]
```

## Code flow

Scope: repository entry through the disposable scaffold, selected starter checks and cleanup; this story does not claim that the command was run.

```mermaid
flowchart TD
    A["bin/test_starter.ts parses --source and calls testStarter"] --> B{"--source supplied?"}
    B -->|No| C["testStarter checks clean starter path and archives HEAD:starters/inertia-react"]
    B -->|Yes| D["testStarter selects supplied source"]
    C --> E["Resolve create-adonisjs and scaffold temporary my-app with pnpm and --verbose"]
    D --> E
    E --> F["Check getting-started guide, regenerate .adonisjs and compare snapshot"]
    F --> G["Run migrations and compare database/schema.ts"]
    G --> H["Run Account Kit doctor, Access Control doctor and verify:routes"]
    H --> I["Run account-kit:setup with choices JSON as preview; check guard, user and diagnostics"]
    I --> J["Run typecheck, lint, build and test"]
    I -->|Rejected diagnostics or interrupted preview| L["Report failure and remove the temporary app"]
    G -->|Migration or comparison fails| L
    J --> K{"Test summary has at least one pass and no failed, skipped or pending cases?"}
    J -->|Command fails| L
    K -->|No| L
    K -->|Yes| M["Return success and remove temporary app"]
```

**Code references:** [CLI entry](../../bin/test_starter.ts), [starter runner and source/default handling](../../src/starter_test.ts), [complete test-result collector](../../src/e2e_metrics.ts), [setup preview choices](../../src/starter_setup_choices.json), [starter test specifications](../../tests/tooling/starter_test.spec.ts), [starter workflow](../../.github/workflows/starter.yml), [starter README](../../starters/inertia-react/README.md), [getting-started guide](../../starters/inertia-react/docs/getting-started.md).
