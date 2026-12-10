import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Self-deletion manages the native account, including its confirmation form.
router
  .group(() => {
    router.get('account/delete', [controllers.AccountDeletion, 'show'])
    router.post('account/delete', [controllers.AccountDeletion, 'destroy'])
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
  ])

router
  .group(() => {
    router.get('deleted-users', [controllers.DeletedUsers, 'index'])
    router.post('deleted-users/:id/restore', [controllers.UserRestorations, 'store'])
  })
  .prefix('admin')
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
    middleware.verifiedAccount(),
  ])
