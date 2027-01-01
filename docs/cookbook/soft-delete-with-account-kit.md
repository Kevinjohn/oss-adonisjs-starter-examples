# Soft Delete with Account Kit

Hypermedia, Inertia React and Inertia Vue use Account Kit sessions and keep soft-deleted users available for restoration. The API defaults to bearer tokens and uses `DELETE /api/v1/account` and `/api/v1/admin/deleted-users` for the same lifecycle.

## Compose the user model

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/app/models/user.ts -->
```ts
import { withSoftDeletes } from '@kevinjohn/adonisjs-lucid-soft-delete'

export default class User extends compose(UserSchema, withAuthFinder(hash), withSoftDeletes) {
```

<!-- prettier-ignore-end -->

`withSoftDeletes` changes `user.delete()` into a soft deletion and excludes deleted rows from normal model queries. The app also supplies the nullable `deleted_at` column in `database/migrations/1758943359073_add_deleted_at_to_users.ts`.

## Protect self-deletion routes

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/routes/admin.ts -->
```ts
    // Self-deletion manages the native account, including its confirmation form.
    router
      .group(() => {
        router
          .get('account/delete', [controllers.AccountDeletion, 'show'])
          .as('account_deletion.show')
        router
          .post('account/delete', [controllers.AccountDeletion, 'destroy'])
          .as('account_deletion.destroy')
      })
      .use([middleware.accountKitBlocker(), middleware.auth({ guards: ['web'] })])
```

<!-- prettier-ignore-end -->

`GET /account/delete` shows the confirmation form; `POST /account/delete` deletes the signed-in account. Both use the raw `web` guard and the Account Kit blocker, so neither is available during masquerade.

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/app/controllers/account_deletion_controller.ts -->
```ts
  async destroy({ auth, response }: HttpContext) {
    const guard = auth.use('web')
    const current = await guard.current()
    await kit.authentication.changeRestriction({
      userId: current.userId,
      async change(account, trx) {
        await kit.authentication.currentInTransaction(current, trx)
        await prepareAccountDeletion(account, trx)
        const user = await User.findOrFail(account.id, { client: trx })
        await user.delete()
      },
    })
    await kit.authentication.revokeCredential(guard.forRequest())
    return response.redirect().toRoute('session.create')
  }
```

<!-- prettier-ignore-end -->

The controller captures the raw guard's credential and rechecks it inside the deletion transaction. The Access Control callback refuses team owners until they transfer ownership and removes other memberships. The API also protects the final instance owner who can decide admissions. Its composed callback removes the departing user's admission record and clears references to them as an approver.

`changeRestriction` holds the account lock and advances the credential revision and revokes sign-ins in the same transaction as the cleanup and soft deletion. The API revokes bearer tokens under its default strategy. Browser session rows are revoked in the same transaction. The browser apps clear the caller's session data after commit. Pending secure-note rows are removed by their sign-in foreign key. If a transaction step fails, the account, memberships, admission records and credentials retain their prior state.

## Expose deleted-account administration

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/routes/admin.ts -->
```ts
    router
      .group(() => {
        router
          .get('admin/deleted-users', [controllers.DeletedUsers, 'index'])
          .as('deleted_users.index')
        router
          .post('admin/deleted-users/:id/restore', [controllers.DeletedUsers, 'restore'])
          .as('deleted_users.restore')
      })
      .use(middleware.auth())
```

<!-- prettier-ignore-end -->

`GET /admin/deleted-users` lists deleted accounts with `User.onlyTrashed()`, most recently deleted first; `POST /admin/deleted-users/:id/restore` restores one. Both controller actions check `isSoftDeleteAdmin`, which reads the authenticated account's `is_soft_delete_admin` database flag; non-administrators receive 403.

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/app/controllers/deleted_users_controller.ts -->
```ts
  async restore({ auth, params, response, session }: HttpContext) {
    if (!isSoftDeleteAdmin(auth.getUserOrFail())) return response.forbidden(refusal)
    const user = await User.onlyTrashed().where('id', params.id).firstOrFail()
    await user.restore()
    session.flash('success', `${user.email} is restored.`)
    return response.redirect().toRoute('deleted_users.index')
  }
```

<!-- prettier-ignore-end -->

Restoration makes the user row visible to normal queries again. The user can sign in to obtain a fresh credential. Earlier bearer tokens and copied session cookies stay revoked. Memberships and admission evidence removed during deletion must be granted again where the app requires them.

## Reject sign-in while deleted

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/config/account_kit.ts -->
```ts
const users = createLucidAdapter(loadUser, {
  mapRegistrationData(data, user) {
    user.fullName = fullNameFrom(data)
  },
})
```

<!-- prettier-ignore-end -->

`loadUser` loads this `User` model, and `SessionController.store` calls `kit.authentication.login` through this adapter. The adapter inherits the model's Soft Delete query filter. When it cannot find the user row, Account Kit rejects the sign-in and Hypermedia shows its usual incorrect-email-or-password message.

The functional tests cover owner refusal, rollback, restored sign-in and rejection of earlier credentials. [API](../../apps/api/tests/functional/account_kit_soft_delete.spec.ts), [Hypermedia](../../apps/hypermedia/tests/functional/soft_delete.spec.ts), [React](../../apps/inertia-react/tests/functional/soft_delete.spec.ts), [Vue](../../apps/inertia-vue/tests/functional/soft_delete.spec.ts).
