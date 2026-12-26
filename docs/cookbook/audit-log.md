# Transactional security and domain audit logging

All four example apps pin `@kevinjohn/adonisjs-audit-log` `v0.2.5` and record security and domain
events across Account Kit, Access Control, Masquerade, Account Admission (API) and Confirm Action
with Password (browser apps).

## Wire Access Control and Account Kit hooks

Pass `{ client: trx }` inside transaction hooks so audit rows commit or roll back atomically with
the underlying change. Post-commit hooks (`onLifecycleNotification`, `onEvent`) call
`auditLog.record(...)` without `{ client }` and deduplicate automatically via `operationId`.

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/config/access_control.ts -->
```ts
  onMembershipChanged: async (change, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccessControlChange(change), { client: trx })
  },
```

<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/config/account_kit.ts -->
```ts
  onCredentialsChangedTransaction: async (user, context, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })
  },
  onSessionsRevokedTransaction: async (user, context, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitSessionsRevoked(user, context), { client: trx })
  },
  onLifecycleNotification: async (event) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitLifecycle(event))
  },
```

<!-- prettier-ignore-end -->

## Layer Masquerade identity onto application writes

Each app exposes a bound `masqueradeAuditFields` getter on `HttpContext` in
`providers/masquerade_native_provider.ts` so controllers keep destructured action signatures while
layering operator and effective-account identity via `withMasqueradeContext(...)`.

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/providers/masquerade_native_provider.ts -->
```ts
/** Expose a bound reader on HttpContext so controllers destructure without passing ctx whole. */
HttpContext.getter('masqueradeAuditFields', function (this: HttpContext) {
  return () => masqueradeAudit.fields(this)
})
```

<!-- prettier-ignore-end -->

## Query, stream and export

Use `auditLog.list({ order: 'asc' | 'desc' })` for keyset-paginated timelines, `auditLog.iterate()`
for bounded-memory streaming, and Ace commands for operations:

```sh
node ace audit-log:export --scope-type=team --scope-id=1 --order=asc
node ace audit-log:prune --older-than-days=90 --batch-size=1000
```

See the integration tests in each app:
[API](../../apps/api/tests/functional/audit_log.spec.ts),
[Hypermedia](../../apps/hypermedia/tests/functional/audit_log.spec.ts),
[Inertia React](../../apps/inertia-react/tests/functional/audit_log.spec.ts),
[Inertia Vue](../../apps/inertia-vue/tests/functional/audit_log.spec.ts).
