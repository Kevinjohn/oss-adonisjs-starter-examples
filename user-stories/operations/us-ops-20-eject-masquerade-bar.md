# US-OPS-20 — Eject the default Masquerade bar for customisation

As an app operator, I want to copy the default Masquerade bar assets into my application so that I can customise the UI while retaining the package's starting point.

**Status:** Operator; command is supplied by Masquerade 0.15.2.
**Access:** Operator running Ace from the application root with the package installed.
**Entry:** `node ace masquerade:eject-bar [--dir=relative-path] [--force]`.
**Documentation:** [Masquerade bar guide](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.2/docs/guide/masquerade-bar.md#point-to-your-own-html-css-and-js).
**Source:** [Eject command](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.2/commands/eject_bar.ts), [default bar assets](https://github.com/Kevinjohn/oss-adonisjs-masquerade/tree/v0.15.2/src/http/bar).
**Coverage:** [Ace command tests](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.2/tests/eject_bar_command.spec.ts), [package export tests](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.2/tests/package_exports.spec.ts).

## Acceptance criteria

- The command writes `bar.html`, `bar.css` and `bar.js` under `resources/masquerade-bar` by default, or under the supplied `--dir` relative to the application root.
- It refuses empty or absolute paths, paths resolving outside the app root and linked destination files. Existing regular files require `--force`.
- If a write fails, the command attempts to remove newly written files or restore prior contents with `--force`; restoration can itself fail and is reported as a warning. `--force` does not bypass target-path validation.
- On success, the command prints the selected source path and the `config/masquerade.ts` and `adonisrc.ts` settings needed to use and publish the assets. The command is registered by the Masquerade command loader in all four apps and the downloadable starter. Their bar settings differ: Hypermedia accepts `MASQUERADE_BAR_SOURCE=resources/masquerade_bar` (underscore), while API, Inertia React, Inertia Vue and the starter disable the package bar. The eject command default is `resources/masquerade-bar` (hyphen); configure the desired path explicitly when using those assets.

## User flow

```mermaid
flowchart TD
    A["Operator runs masquerade:eject-bar"] --> B{"Target safe and files absent or replacement requested?"}
    B -->|No| C["Read refusal; correct unsafe paths, or use --force only to replace files"]
    B -->|Yes| D["Copy default HTML, CSS and JS"]
    D --> E{"All writes succeed?"}
    E -->|No| F["Command attempts cleanup or restoration and reports failure"]
    E -->|Yes| G["Configure source and metaFiles, then customise assets"]
```

## Code flow

Scope: Masquerade command execution from Ace through path validation and asset writes.

```mermaid
flowchart TD
    A["Ace loads EjectBarCommand.run"] --> B["Resolve --dir under application root"]
    B --> C{"relativeTarget and checkTarget keep the destination inside the app root?"}
    C -->|No| D["Reject unsafe target"]
    C -->|Yes| E["Check each destination with lstat"]
    E -->|Linked file| D
    E -->|No linked files| F{"Files exist without --force?"}
    F -->|Yes| G["Set failure exit status; write nothing"]
    F -->|No| H["Create directory and write default assets"]
    H --> I{"Write fails?"}
    I -->|Yes| J["Attempt restoration or removal and report any cleanup failure"]
    I -->|No| K["Print config and production metaFiles guidance"]
```

**Code references:** [EjectBarCommand.run](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.2/commands/eject_bar.ts), [Hypermedia command registration](../../apps/hypermedia/adonisrc.ts), [API registration](../../apps/api/adonisrc.ts), [React registration](../../apps/inertia-react/adonisrc.ts), [Vue registration](../../apps/inertia-vue/adonisrc.ts), [starter registration](../../starters/inertia-react/adonisrc.ts), [Hypermedia bar config](../../apps/hypermedia/config/masquerade.ts), [API config](../../apps/api/config/masquerade.ts), [React config](../../apps/inertia-react/config/masquerade.ts), [Vue config](../../apps/inertia-vue/config/masquerade.ts), [starter config](../../starters/inertia-react/config/masquerade.ts).
