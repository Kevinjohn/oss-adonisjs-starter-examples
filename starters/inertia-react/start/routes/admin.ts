import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Every write checks the browser origin first; the check skips GET, HEAD and OPTIONS.
router
  .group(() => {
    // Self-deletion manages the native account, including its confirmation form.
    router
      .group(() => {
        router.get('account/delete', [controllers.AccountDeletion, 'show'])
        router.post('account/delete', [controllers.AccountDeletion, 'destroy'])
      })
      .use([middleware.accountKitBlocker(), middleware.auth({ guards: ['web'] })])

    router
      .group(() => {
        router.get('deleted-users', [controllers.DeletedUsers, 'index'])
        router.post('deleted-users/:id/restore', [controllers.UserRestorations, 'store'])
      })
      .prefix('admin')
      .use([
        middleware.accountKitBlocker(),
        middleware.auth({ guards: ['web'] }),
        middleware.verifiedAccount(),
      ])
  })
  .use(middleware.browserWriteOrigin())
