# US-OPS-10 — Run API admission operator commands

As an API kit operator, I want to run the Account Admission commands so that I can manage admission from the command line as well as through the admission routes.

**Status:** Operator. The API integration test checks the Ace command list and revoke help for Account Admission 0.9.0.
**Access:** API kit operator with installed dependencies, a configured `.env` and a migrated database.
**Entry:** From `apps/api`: `node ace <command>`, for a command registered through `defineCommands()`.
**Documentation:** [Admission cookbook](../../docs/cookbook/account-admission.md#register-the-operator-commands).
**Source:** [API Ace registration](../../apps/api/adonisrc.ts); command behavior is supplied by the installed Account Admission package.

## Acceptance criteria

- Only the API kit registers the admission commands; the browser kits do not.
- The commands are registered beside the admission routes covered by [US-API-17](../api/us-api-17-approve-admission.md) and [US-API-19](../api/us-api-19-revoke-admission.md); route access rules in those stories do not describe command access. The package source does not state a route-to-command mapping, so none is recorded.
- The default API registers all four Admission commands; each takes the account email as its argument and acts on the configured admission data through the package's operator API, without actor authorization.

| Command                      | Arguments and flags                                                                                                                                                                                         | Purpose (package description)                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `admission:approve`          | argument `email`                                                                                                                                                                                            | Approve an account as an operator, for the first administrator or recovery                                      |
| `admission:revoke`           | argument `email`                                                                                                                                                                                            | Revoke an approved account as an operator; the account keeps signing in but no longer passes the admission gate |
| `admission:grant-invitation` | argument `email`; `--role` (stored on the record only; it grants nothing)                                                                                                                                   | Record invitation evidence for an existing account as an operator                                               |
| `admission:bootstrap`        | argument `email`; `--role` (1–64 characters; required unless `--cancel` is passed, omission reports `Pass --role to issue an invitation`), `--cancel` (delete the waiting approval for the address instead) | Invite an address as an operator and approve the account it creates, printing the link                          |

- To install and configure Admission in a new application, install the package first and run `node ace configure @kevinjohn/adonisjs-account-admission`. The API starter already registers the provider and migrations.
- Bootstrap creates the replacement invitation and matching approval together. If replacement fails, the previous invitation and approval remain in place.

## User flow

```mermaid
flowchart TD
    A["Operator opens apps/api"] --> B["Runs node ace with an admission command"]
    B --> C{"Command registered in Ace?"}
    C -->|No| D["Command is unavailable"]
    C -->|Yes| E["Package command updates or reads admission data"]
    E --> F["Operator reads the command output"]
```

## Code flow

Scope: registration of the Admission command loader; command implementations live in the pinned package and are outside this story except for the names and flags recorded above.

```mermaid
flowchart TD
    A["node ace in apps/api"] --> B["adonisrc.ts commands list"]
    B --> C["defineCommands() provides all four entries"]
    C --> D["Ace reads command metadata and loads the selected command"]
    D --> E["Package command uses the admission provider and database"]
```

**Code references:** [API adonisrc](../../apps/api/adonisrc.ts), [Ace integration test](../../apps/api/tests/functional/admission_commands.spec.ts).
