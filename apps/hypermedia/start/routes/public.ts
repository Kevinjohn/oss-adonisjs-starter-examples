import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Proof links from account email. They work whether or not someone is signed in here.
router
  .group(() => {
    router.get('verify-email/:token', [controllers.EmailVerifications, 'edit'])
    router.post('verify-email/:token', [controllers.EmailVerifications, 'update'])

    router.get('reset-password/:token', [controllers.PasswordResets, 'edit'])
    router.post('reset-password/:token', [controllers.PasswordResets, 'update'])

    router.get('confirm-email/:token', [controllers.EmailChanges, 'confirm'])
    router.post('confirm-email/:token', [controllers.EmailChanges, 'complete'])

    // Invitation links: create the account and join the team.
    router.get('invitation/:token', [controllers.Invitations, 'edit'])
    router.post('invitation/:token', [controllers.Invitations, 'update'])
  })
  .use([middleware.browserWriteOrigin({ proofForm: true }), middleware.accountKitBlocker()])

// Every write checks the browser origin first; the check skips GET, HEAD and OPTIONS.
router
  .group(() => {
    router.on('/').render('pages/home').as('home')

    router
      .group(() => {
        router.get('signup', [controllers.NewAccount, 'create'])
        router.post('signup', [controllers.NewAccount, 'store'])

        router.get('login', [controllers.Session, 'create'])
        router.post('login', [controllers.Session, 'store'])
        router.get('forgot-password', [controllers.PasswordResets, 'create'])
        router.post('forgot-password', [controllers.PasswordResets, 'store'])
      })
      .use([middleware.accountKitBlocker(), middleware.guest()])
  })
  .use(middleware.browserWriteOrigin())
