# Account Admission in the API

The API starter uses Account Kit for sign-in and [Account Admission 0.12.2](https://github.com/Kevinjohn/oss-adonisjs-account-admission/tree/v0.12.2) to control access to
application data. A signed-in account can check its own admission status and ask for approval
while protected routes remain closed. The default API uses bearer tokens.

## Set the requirements

The API registers the [admission provider](../../apps/api/adonisrc.ts) and configures
[admission requirements](../../apps/api/config/admission.ts). The starter requires invitation
evidence and owner approval, with an optional domain allowlist from `ACCOUNT_KIT_ADMISSION_DOMAINS`.
Protected routes also require a verified account.

Account Kit records invitation evidence through `withInvitationEvidence`, which wraps Access
Control's membership callback in the same acceptance transaction. The shared
`prepareAccountDeletion` callback protects the remaining instance owner and composes
`withAdmissionCleanup` with Access Control's deletion hook. Both the starter's soft-delete
controller and the configured Account Kit deletion hook use it. Kit's permanent account-deletion
feature remains disabled; the starter demonstrates recoverable Lucid soft deletion.

<!-- prettier-ignore-start -->

<!-- source: apps/api/config/account_kit.ts -->
```ts
  onInvitationAccepted: withInvitationEvidence(teamCallbacks.onInvitationAccepted),
  onAccountDeletingTransaction: prepareAccountDeletion,
```

<!-- prettier-ignore-end -->

## Register the operator commands

The API uses `defineCommands()` from
`@kevinjohn/adonisjs-account-admission/define_commands` in its
[command list](../../apps/api/adonisrc.ts). Run `node ace list` from `apps/api` to see
`admission:approve`, `admission:bootstrap`, `admission:grant-invitation`, and `admission:revoke`.

A host that needs to omit the revoke CLI command can replace this entry with
`defineCommands({ exclude: ['admission:revoke'] })`. This filters the Ace command list
and command lookup. HTTP routes and their access rules are configured separately.

## Put status and requests on the raw guard

The [account routes](../../apps/api/start/routes/account.ts) authenticate with `resolveGuardName()`, which
selects raw `api` for bearer tokens or raw `web` in the session reference. The bearer account
blocker also prevents active masquerade from reaching these actions. The
[account input helper](../../apps/api/app/services/account_input.ts) reads the account ID and
credential from this raw guard. The controller calls the configured admission service for status
and requests.

<!-- prettier-ignore-start -->

<!-- source: apps/api/app/controllers/admissions_controller.ts -->
```ts
  async show({ auth, session, response }: HttpContext) {
    const { decision } = await admission.current(readAccountInput({ auth, session }))
    return response.ok(decision)
  }

  async request({ auth, session, response }: HttpContext) {
    const record = await admission.request(readAccountInput({ auth, session }))
    return response.ok({ requestedAt: record.requestedAt })
  }
```

<!-- prettier-ignore-end -->

## Require an admitted instance owner to decide

The [admitted-account middleware](../../apps/api/app/middleware/admitted_account_middleware.ts)
calls `admission.require` before the list and decision actions. The package then applies the
starter's [owner policy](../../apps/api/app/services/account_kit_authorization.ts), which checks
the instance-wide `owner` role in `role_assignments`. Team ownership is a separate Access Control
role. The [decision service](../../apps/api/app/services/admission_decision_service.ts) validates
the target user ID. The [actor helper](../../apps/api/app/services/admission_actor.ts) captures the
raw authenticated credential and passes `credential: 'live'`. Inside Admission's transaction it
uses Account Kit's `currentInTransaction` to recheck the account, credential revision, access
policy and native bearer-token ownership under the supplied transaction. A supplemental native
store check retains token expiry and database-session row existence, expiry and locking. The API's
optional session reference does not use Kit's session registry, so that native-store check is
still required. A credential revoked after HTTP authentication therefore cannot list requests or
decide approval. Invalid credentials return HTTP 401; admission policy refusals remain HTTP 403.
The API session reference requires `SESSION_DRIVER=database`; it refuses cookie and memory
stores at boot because these checks depend on the native stored session row.

<!-- prettier-ignore-start -->

<!-- source: apps/api/app/services/admission_actor.ts -->
```ts
      const account = await kit.authentication.currentInTransaction(input, trx)
```

<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->

<!-- source: apps/api/start/routes/account.ts -->
```ts
            // These remain reachable while admission is pending, rejected or revoked.
            router.get('admission', [controllers.Admissions, 'show'])
            router.post('admission/request', [controllers.Admissions, 'request'])
            router
              .get('admissions', [controllers.Admissions, 'index'])
              .use(middleware.admittedAccount())
            router
              .post('admissions/:id/approve', [controllers.Admissions, 'approve'])
              .use(middleware.admittedAccount())
            router
              .post('admissions/:id/reject', [controllers.Admissions, 'reject'])
              .use(middleware.admittedAccount())
            router
              .post('admissions/:id/revoke', [controllers.Admissions, 'revoke'])
              .use(middleware.admittedAccount())
```

<!-- prettier-ignore-end -->

## Follow an admission request

With a verified account that has accepted an invitation and a separately authenticated, admitted
instance owner, follow the same sequence as the [API integration test](../../apps/api/tests/functional/admission.spec.ts).
Use each account's own bearer token.

1. As the invited account, send `GET /api/v1/account/admission` to see the pending decision.
   `GET /api/v1/reports` returns 403 while approval is pending.
2. As the invited account, send `POST /api/v1/account/admission/request`. The response includes
   `requestedAt`.
3. As the owner, send `GET /api/v1/account/admissions?status=pending` and use the requester's
   user ID for `POST /api/v1/account/admissions/:id/approve`.
4. As the admitted account, read admission status again or retry `GET /api/v1/reports`. The
   reports route now returns 200. Clients can check status for the decision because the package
   sends no approval notification.

## Upgrade existing approval records

Stop the old application before running `node ace migration:run`. The
[upgrade migration](../../apps/api/database/migrations/1810000004000_add_admission_approval_actor_kind.ts)
adds approval provenance without rewriting the original migration. Decisions with an existing
approver ID are user decisions; waiting bootstrap approvals are operator decisions.

An existing account's decision with a null approver ID is ambiguous: an operator may have made
it, or its approver may have been deleted. The migration stops before changing the schema when
it finds such a row. Following the error instructions, add a nullable `varchar(8)` column named
`approval_actor_kind` if absent, review the audit history, and set each ambiguous decision to
`user` or `operator` accordingly. Rerun the migration after classification. It preserves those
audited values. Do not classify these records from the null approver ID alone.
Only the exact values `user` and `operator` are accepted. Correct any invalid manual value before
retrying; the migration refuses it before writing records.
