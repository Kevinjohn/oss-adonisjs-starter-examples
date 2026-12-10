# Request deduplication

The guarded-note example runs on SQLite and PostgreSQL in all four apps. See the
[PostgreSQL setup](../../README.md#postgresql-16) to configure an example.

The starter apps use `@kevinjohn/adonisjs-request-deduplication` to make a create-note command safe to retry. The client supplies a `commandId` and a `requestKey`; the server scopes both to the raw authenticated account, reserves a receipt, and commits the note and completed receipt in one transaction. Repeating the same request returns the original result without inserting another note.

## Register the routes

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/notes_routes.ts -->
```ts
router
  .group(() => {
    router.get('/notes', [() => import('#controllers/notes_controller'), 'index']).as('notes.index')
    router
      .post('/notes', [() => import('#controllers/notes_controller'), 'store'])
      .as('notes.store')
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
  ])
```

<!-- prettier-ignore-end -->

The API app uses the selected raw guard and applies its admission and Account Kit checks in [its route module](../../apps/api/start/notes_routes.ts). Browser routes use raw `web` authentication with the Account Kit blocker; they reject active masquerade and keep notes owned by the raw account. Browser writes still pass through the host's CSRF middleware.

## Execute the command

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/app/controllers/notes_controller.ts -->
```ts
const createNote: Operation<{ body: string }, undefined, { noteId: number }> = {
  name: 'notes.create',
  replayVisibility: 'covered-by-access',
  authorizeAccess: async ({ trx, actorId }) => {
    const user = await trx.from('users').where('id', actorId).first()
    if (!user) throw new Error('User no longer exists')
  },
  work: async ({ trx, actorId, payload }) => {
    const [inserted] = await trx
      .table('notes')
      .insert({ user_id: actorId, body: payload.body })
      .returning('id')
    // Lucid returns the last inserted ID on SQLite and a row on PostgreSQL.
    return { noteId: typeof inserted === 'number' ? inserted : inserted.id }
  },
}
```

<!-- prettier-ignore-end -->

The controller gets the owner from the raw guard and uses
[`createNoteValidator`](../../apps/hypermedia/app/validators/note.ts) to check that the body contains a
non-whitespace character and both identifiers are nonempty strings. Invalid input returns HTTP 400
before the receipt operation. The apps pass valid input to `requestDeduplicator.execute` on the Lucid connection, with both parsed identifiers in `requestIdentity`.
The controller derives both `actorId` and `scopeId` from the authenticated owner.
`replayVisibility: 'covered-by-access'` declares that this access check covers the entire stored
result: the response contains only the ID of the note created for that same owner. An operation
with narrower result visibility needs its own `authorizeReplay` callback instead.
See the complete controllers in [Hypermedia](../../apps/hypermedia/app/controllers/notes_controller.ts)
and [API](../../apps/api/app/controllers/notes_controller.ts).

## Keep retry identifiers stable

Generate `commandId` and `requestKey` once for an intended command and reuse both on every retry, including after a dropped connection. The browser demo submits the same payload twice and confirms that both responses return the same note. It keeps that payload in the open form if either response is lost. The note stays read-only until the retry confirms the result, then the form is ready for a new note with fresh identifiers. See the implementation in [the Hypermedia page](../../apps/hypermedia/resources/views/pages/notes.edge), [React](../../apps/inertia-react/inertia/pages/notes.tsx) and [Vue](../../apps/inertia-vue/inertia/pages/notes.vue).

## Install the receipt table

The app manifests pin the 0.11.0 release archive for `@kevinjohn/adonisjs-request-deduplication`, published from the [oss-adonisjs-duplicate-request-guard repository](https://github.com/Kevinjohn/oss-adonisjs-duplicate-request-guard/releases/tag/v0.11.0). Each app includes a receipts migration and a notes migration. Run the app's migrations before serving requests; the migrations-generated database schema must include `request_receipts` and `notes`.

The receipt migration keeps unique indexes on `(operation, command_id)` and `(operation, request_key)` to arbitrate concurrent reservations. Keep both indexes in place. See the [receipt migration](../../apps/hypermedia/database/migrations/1810000001000_create_request_receipts_table.ts).

Before changing the PostgreSQL receipt table or how it resolves on the search path, pause guarded
traffic and receipt maintenance and drain open transactions. Resume after the migration finishes.

The app tests cover receipt replay, one-write behavior, account ownership and the browser retry journey in [API](../../apps/api/tests/functional/notes.spec.ts), [Hypermedia](../../apps/hypermedia/tests/browser/notes.spec.ts), [React](../../apps/inertia-react/tests/browser/notes.spec.ts) and [Vue](../../apps/inertia-vue/tests/browser/notes.spec.ts).

The Hypermedia browser tests also exercise missing-CSRF rejection and verify that no note or receipt is written. With JavaScript disabled, the submit button remains disabled and the page explains that JavaScript is required; note text cannot be submitted through a GET URL.

## Recover an orphaned pending receipt

A matching request with an unfinished receipt returns HTTP 409. A durable pending receipt
can result from an early host commit. Treat the response as a signal to investigate.
Recovery is an operator procedure. Leave the receipt in place while live work or prior
effects are uncertain.

1. Pause traffic and jobs for the affected operation. Wait for in-flight attempts to finish.
2. Investigate the cause and reconcile any committed database writes and external effects,
   including outbox deliveries. Proceed once another execution is safe.
3. Identify the confirmed pending row in `request_receipts` and record its stored `id` UUID.
   The command ID and request key identify the client request. The stored UUID selects the row
   for maintenance.
4. From `apps/api`, run `node ace repl` against the affected database. Import the Lucid
   service and package, then pass the stored UUID on a standalone connection.

```js
const { default: db } = await import('@adonisjs/lucid/services/db')
const { requestDeduplicator } = await import('@kevinjohn/adonisjs-request-deduplication')
const confirmedOrphanId = '<stored request_receipts.id UUID>'
```

<!-- prettier-ignore-start -->

<!-- source: apps/api/tests/functional/notes.spec.ts -->
```ts
    const recovered = await requestDeduplicator.recoverPendingReceipt(
      db.connection(),
      confirmedOrphanId
    )
```

<!-- prettier-ignore-end -->

Enter `recovered` in the console to inspect the result. Recovery owns its transaction on both
databases and acquires the writer lock on SQLite. It returns `true` if it removed the selected
pending receipt and `false` when no matching pending receipt was removed. If multiple eligible rows
share the UUID, recovery rolls back and raises `E_RECEIPT_SCHEMA`. Check the current receipt state
if it returns `false`. Once recovery is confirmed, resume traffic and
retry through the original bearer-authenticated route with the same payload and identifiers.
The [API integration test](../../apps/api/tests/functional/notes.spec.ts) exercises the refusal,
operator recovery and successful retry, then confirms that a replay adds no second note.
