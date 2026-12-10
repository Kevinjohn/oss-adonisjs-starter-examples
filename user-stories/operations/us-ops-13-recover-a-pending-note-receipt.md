# US-OPS-13 — Recover an orphaned pending note receipt

As an API operator, I want to remove one confirmed orphaned pending note receipt so that its
original bearer request can finish.

**Status:** Operator.
**Access:** API operator with a migrated SQLite or PostgreSQL database and control of affected traffic and jobs.
**Entry:** From `apps/api`, open `node ace repl` after confirming the orphan.
**Documentation:** [Request deduplication cookbook](../../docs/cookbook/duplicate-request-guard.md#recover-an-orphaned-pending-receipt).
**Source:** [Request Deduplication 0.11.0](https://github.com/Kevinjohn/oss-adonisjs-duplicate-request-guard/blob/v0.11.0/src/receipts.ts), [notes controller](../../apps/api/app/controllers/notes_controller.ts).
**Coverage:** [API notes integration test](../../apps/api/tests/functional/notes.spec.ts).

## Acceptance criteria

- Pause affected traffic and jobs, wait for in-flight work, and reconcile committed writes and
  external effects. Leave the receipt in place whenever another execution could duplicate an effect.
- Pass the stored `request_receipts.id` UUID to `recoverPendingReceipt` on a standalone
  Lucid connection. Recovery removes only the selected pending receipt and returns `true`.
- On `false`, check the receipt state. If more than one eligible row shares the UUID, recovery
  rolls back and raises `E_RECEIPT_SCHEMA`. Resolve any reported error before retrying the note
  request.
- Once recovery is confirmed, the admitted bearer client can resend the original payload and
  identifiers. A successful response contains the new note ID, and a replay returns the same ID.

## User flow

```mermaid
flowchart TD
    A["Investigate the blocked note submission"] --> B["Pause affected work and reconcile prior effects"]
    B --> C{"Safe to execute again?"}
    C -->|No| D["Leave the receipt in place"]
    C -->|Yes| E["Recover the stored receipt UUID in the console"]
    E --> F{"Recovery confirmed?"}
    F -->|No| G["Check the receipt state or error"]
    F -->|Yes| H["Resume traffic and retry the original note request"]
```

## Code flow

```mermaid
flowchart TD
    A["Ace REPL passes receipt UUID and db.connection()"] --> B["recoverPendingReceipt opens its own transaction"]
    B --> C["Delete matching pending rows and count the affected rows"]
    C --> D{"How many rows matched?"}
    D -->|None| E["Returns false"]
    D -->|One| F["Returns true after commit"]
    D -->|Multiple| J["Roll back and raise E_RECEIPT_SCHEMA"]
    F --> G["Bearer request reaches NotesController.store and executes notes.create"]
    G --> H["Commit the note and completed receipt, then return HTTP 201"]
    H --> I["Matching replay returns the stored note ID"]
```

**Code references:** [Receipt recovery](https://github.com/Kevinjohn/oss-adonisjs-duplicate-request-guard/blob/v0.11.0/src/receipts.ts), [API note routes](../../apps/api/start/notes_routes.ts), [API notes controller](../../apps/api/app/controllers/notes_controller.ts).
