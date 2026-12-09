/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'

router.on('/').renderInertia('home', {}).as('home')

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

// Proof links from account email. They work whether or not someone is signed in here.
router
  .group(() => {
    // A reset link can belong to this session's account or to someone else using this browser.
    // Inspection never changes the signed-in identity; a successful reset ends the old session.
    router.get('reset-password/:token', [controllers.PasswordResets, 'edit'])
    router.post('reset-password/:token', [controllers.PasswordResets, 'update'])

    router.get('verify-email/:token', [controllers.EmailVerifications, 'edit'])
    router.post('verify-email/:token', [controllers.EmailVerifications, 'update'])

    // Inspect the address-owner's link without changing this browser's signed-in identity.
    router.get('confirm-email/:token', [controllers.EmailChangeConfirmations, 'edit'])
    router.post('confirm-email/:token', [controllers.EmailChangeConfirmations, 'update'])

    // Invitation links: create the account and join the team.
    router.get('invitation/:token', [controllers.Invitations, 'edit'])
    router.post('invitation/:token', [controllers.Invitations, 'update'])
  })
  .use(middleware.accountKitBlocker())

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
router.post('logout', [controllers.Session, 'destroy']).use(middleware.auth({ guards: ['web'] }))

// Teams send invitation email, so they need a confirmed address. Listing and creating teams
// manage the signed-in account on the raw guard. `scope` runs after authentication on a single
// team: it loads the membership of `:scopeId`, or refuses with E_ACCESS_CONTROL_FORBIDDEN (403).
router
  .resource('teams', controllers.Teams)
  .only(['index', 'store', 'show', 'update'])
  .params({ teams: 'scopeId' })
  .use(
    ['index', 'store'],
    [
      middleware.accountKitBlocker(),
      middleware.auth({ guards: ['web'] }),
      middleware.verifiedAccount(),
    ]
  )
  .use(['show', 'update'], [middleware.auth(), middleware.verifiedAccount(), middleware.scope()])
  // An operator masquerading with Can edit may rename a team the target can write.
  .use('update', middleware.masquerade({ marker: 'allowMutation' }))

// Invitations manage the signed-in account and use its raw membership.
router
  .post('teams/:scopeId/invitations', [controllers.TeamInvitations, 'store'])
  .use([
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
    middleware.verifiedAccount(),
    middleware.scope(),
  ])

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
