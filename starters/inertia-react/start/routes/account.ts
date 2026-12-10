import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Every write checks the browser origin first; the check skips GET, HEAD and OPTIONS.
router
  .group(() => {
    // Application pages that need a confirmed address use the verified-account middleware.
    router
      .group(() => {
        router.on('/account').renderInertia('account', {}).as('account')
      })
      .use(middleware.auth())
      .use(middleware.verifiedAccount())

    router.on('/dashboard').renderInertia('dashboard', {}).as('dashboard').use(middleware.auth())

    router
      .group(() => {
        router.post('email-verification', [controllers.EmailVerifications, 'store'])
        router
          .group(() => {
            router.get('profile', [controllers.Profile, 'edit'])
            router.post('profile', [controllers.Profile, 'update'])
            router.get('email', [controllers.EmailChanges, 'edit'])
            router.post('email', [controllers.EmailChanges, 'store'])
            router.post('email/cancel', [controllers.PendingEmailChanges, 'destroy'])
            router.get('password', [controllers.Passwords, 'edit'])
            router.post('password', [controllers.Passwords, 'update'])
          })
          .prefix('settings')
      })
      .use([middleware.accountKitBlocker(), middleware.auth({ guards: ['web'] })])

    // Logout stays on the raw `web` guard, so an operator can still sign out while masquerading.
    router
      .post('logout', [controllers.Session, 'destroy'])
      .use([middleware.auth({ guards: ['web'] })])
  })
  .use(middleware.browserWriteOrigin())
