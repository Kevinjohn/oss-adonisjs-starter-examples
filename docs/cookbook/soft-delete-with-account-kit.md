# Soft Delete with Account Kit

The Hypermedia app uses Account Kit for sign-in and Soft Delete to keep deleted user rows available for restoration. Inertia React and Inertia Vue render these session flows with Inertia; `apps/api` uses bearer tokens, `DELETE /api/v1/account` for self-deletion and JSON responses under `/api/v1/admin/deleted-users`.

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

<!-- source: apps/hypermedia/start/routes.ts -->
```ts
// Self-deletion manages the native account, including its confirmation form.
router
  .group(() => {
    router.get('account/delete', [controllers.AccountDeletion, 'show']).as('account_deletion.show')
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
    const current = await auth.use('web').current()
    await auth.getUserOrFail().delete()
    await kit.authentication.revokeCredential(auth.use('web').forRequest(), undefined, current)
    return response.redirect().toRoute('session.create')
  }
```

<!-- prettier-ignore-end -->

The controller captures the registered sign-in, soft-deletes the account, and uses managed logout to revoke that sign-in and clear browser session data before redirecting to login. Pending secure-note rows are removed through their sign-in foreign key.

## Expose deleted-account administration

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/routes.ts -->
```ts
router
  .group(() => {
    router.get('admin/deleted-users', [controllers.DeletedUsers, 'index']).as('deleted_users.index')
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

Restoration selects only deleted rows and makes the account visible to normal queries again; the combined tests confirm that the same credentials then work.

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

`loadUser` loads this `User` model, and `SessionController.store` calls `kit.authentication.login` through this adapter. The adapter's normal Lucid lookup inherits the model's Soft Delete query filter, so a deleted account is not found and login fails with invalid credentials; Hypermedia displays its usual incorrect-email-or-password message. This is enforced by the model query filter, not `authentication.canAccess`, which returns `true` in this app.

The integration tests exercise this recipe in [API](../../apps/api/tests/functional/account_kit_soft_delete.spec.ts), [Hypermedia](../../apps/hypermedia/tests/functional/soft_delete_sign_in.spec.ts), [React](../../apps/inertia-react/tests/functional/soft_delete_sign_in.spec.ts) and [Vue](../../apps/inertia-vue/tests/functional/soft_delete_sign_in.spec.ts).
