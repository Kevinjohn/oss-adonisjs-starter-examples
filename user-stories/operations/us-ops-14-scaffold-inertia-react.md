# US-OPS-14 — Scaffold an Inertia React application

As an application developer, I want to scaffold the released Inertia React starter so that I can begin with its account and team integrations already wired.

**Status:** Operator; the starter is available from release `v0.24.0` onward.
**Access:** Developer with Node.js 24.11.1 or newer, pnpm, network access to the public GitHub repository and an empty destination directory.
**Entry:** From a parent directory, run `pnpm create adonisjs@latest my-app -K=github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#v0.26.1`.
**Documentation:** [Starter README](../../starters/inertia-react/README.md), [getting started and deployment checklist](../../starters/inertia-react/docs/getting-started.md).
**Source:** [Starter README at v0.24.0](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/v0.24.0/starters/inertia-react/README.md), [create-adonisjs CLI options at v3.4.1](https://github.com/adonisjs/create-adonisjs/blob/v3.4.1/README.md).

## Acceptance criteria

| Input/control       | Kind                   | Required/default/conditions                                                                                                                                                                                     |
| ------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `my-app`            | Destination argument   | Optional; in an interactive run the omitted destination prompts with `./adonisjs-app` as the default. The destination must be empty.                                                                            |
| `-K` / `--kit`      | Starter source option  | An interactive run prompts if the kit is omitted; this command selects `github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#v0.26.1`. `v0.24.0` is the first release containing this starter. |
| `--pkg`             | Package-manager option | Defaults to auto-detection; pnpm is selected by the `pnpm create` invocation.                                                                                                                                   |
| `--skip-migrations` | Boolean option         | Omitted, so the generator runs migrations as part of scaffolding.                                                                                                                                               |
| `--git-init`        | Boolean option         | Omitted; the command does not request Git repository initialization.                                                                                                                                            |
| `--verbose`         | Boolean option         | Omitted for the normal run. If scaffolding fails, rerun with `--verbose` to see the generator logs.                                                                                                             |

- On success, `create-adonisjs` installs packages, copies `.env.example` to `.env`, generates `APP_KEY` and runs the starter migrations. The release tag pins the tested `@kevinjohn/*` package versions; other packages resolve at scaffold time and no lockfile is included.
- After creation, run `cd my-app` and `pnpm dev`. The generator removes the starter README but preserves `docs/getting-started.md`.
- If scaffolding fails, read the reported error and rerun the same command with `--verbose` after correcting the cause and ensuring the destination is empty. Do not treat a failed or partial scaffold as ready to run.
- In a fresh clone of the generated app, use the getting-started guide’s manual install, environment, key and migration steps. The [local mail preview](us-ops-19-read-starter-development-mail.md) and [production checklist](us-ops-18-prepare-inertia-react-deployment.md) describe the next independent actions.

## User flow

```mermaid
flowchart TD
    A["Choose an empty destination and run the v0.26.1 create command"] --> B{"Scaffold succeeds?"}
    B -->|No| C["Read the error, correct the cause, and retry with --verbose"]
    C --> D{"Destination is empty?"}
    D -->|No| E["Choose a different empty destination"]
    E --> A
    D -->|Yes| A
    B -->|Yes| F["Enter the new app directory and run pnpm dev"]
    F --> G["Read docs/getting-started.md for development, checks and deployment"]
```

## Code flow

Scope: public scaffold command through generator completion; the generator's internal package installation and migration implementations are owned by `create-adonisjs`.

```mermaid
flowchart TD
    A["pnpm create adonisjs@latest destination -K=starter#v0.26.1"] --> B["create-adonisjs resolves the selected kit and destination"]
    B --> C["Download into the destination and prepare the template"]
    C --> E["Install packages and prepare .env and APP_KEY"]
    E --> F["Run starter migrations"]
    C -->|Download fails| D["CLI reports failure; correct the issue and retry in an empty directory"]
    E -->|Setup fails| D
    F -->|Migration fails| D
    F -->|Success| G["New app; starter README removed, getting-started guide retained"]
    G --> H["pnpm dev and guide-owned development/deployment steps"]
```

**Code references:** [Starter README](../../starters/inertia-react/README.md), [getting-started guide](../../starters/inertia-react/docs/getting-started.md), [create-adonisjs CLI behavior](https://github.com/adonisjs/create-adonisjs/blob/v3.4.1/README.md).
