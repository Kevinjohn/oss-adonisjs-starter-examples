import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Every write checks the browser origin first; the check skips GET, HEAD and OPTIONS.
router
  .group(() => {
    router.get('dashboard', [controllers.Dashboard, 'show']).as('dashboard').use(middleware.auth())

    router
      .group(() => {
        router.post('email-verification', [controllers.EmailVerifications, 'store'])
        router.get('settings/profile', [controllers.Profile, 'edit'])
        router.post('settings/profile', [controllers.Profile, 'update'])
        router.get('settings/password', [controllers.Passwords, 'edit'])
        router.post('settings/password', [controllers.Passwords, 'update'])
        router.get('settings/email', [controllers.EmailChanges, 'edit'])
        router.post('settings/email', [controllers.EmailChanges, 'store'])
        router.post('settings/email/cancel', [controllers.EmailChanges, 'cancel'])
      })
      .use([middleware.accountKitBlocker(), middleware.auth({ guards: ['web'] })])

    router
      .get('account', [controllers.Dashboard, 'protected'])
      .as('account')
      .use([middleware.auth(), middleware.verified()])

    // Logout stays on the raw `web` guard, so an operator can still sign out while masquerading.
    router
      .post('logout', [controllers.Session, 'destroy'])
      .as('session.destroy')
      .use([middleware.auth({ guards: ['web'] })])
  })
  .use(middleware.browserWriteOrigin())
