import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Every write checks the browser origin first; the check skips GET, HEAD and OPTIONS.
router
  .group(() => {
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
  })
  .use(middleware.browserWriteOrigin())
