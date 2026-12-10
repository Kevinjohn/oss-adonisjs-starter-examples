/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import '#start/notes_routes'
import '#start/reading_items_routes'
import '#start/secure_note_routes'
import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'
import { allowMutation } from '@kevinjohn/adonisjs-masquerade/http'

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
  .use([middleware.browserWriteOrigin(), middleware.accountKitBlocker(), middleware.guest()])

router
  .get('verify-email/:token', [controllers.EmailVerifications, 'edit'])
  .use(middleware.accountKitBlocker())
router
  .post('verify-email/:token', [controllers.EmailVerifications, 'update'])
  .use([middleware.browserWriteOrigin({ proofForm: true }), middleware.accountKitBlocker()])
router
  .get('reset-password/:token', [controllers.PasswordResets, 'edit'])
  .use(middleware.accountKitBlocker())
router
  .post('reset-password/:token', [controllers.PasswordResets, 'update'])
  .use([middleware.browserWriteOrigin({ proofForm: true }), middleware.accountKitBlocker()])
router
  .get('confirm-email/:token', [controllers.EmailChanges, 'confirm'])
  .use(middleware.accountKitBlocker())
router
  .post('confirm-email/:token', [controllers.EmailChanges, 'complete'])
  .use([middleware.browserWriteOrigin({ proofForm: true }), middleware.accountKitBlocker()])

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
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
  ])

router
  .get('account', [controllers.Dashboard, 'protected'])
  .as('account')
  .use([middleware.auth(), middleware.verified()])

// Logout stays on the raw `web` guard, so an operator can still sign out while masquerading.
router
  .post('logout', [controllers.Session, 'destroy'])
  .as('session.destroy')
  .use([middleware.browserWriteOrigin(), middleware.auth({ guards: ['web'] })])

// Invitation links: create the account and join the team.
router
  .get('invitation/:token', [controllers.Invitations, 'edit'])
  .use(middleware.accountKitBlocker())
router
  .post('invitation/:token', [controllers.Invitations, 'update'])
  .use([middleware.browserWriteOrigin({ proofForm: true }), middleware.accountKitBlocker()])

router
  .group(() => {
    router.get('teams', [controllers.Teams, 'index']).as('teams.index')
    router.post('teams', [controllers.Teams, 'store']).as('teams.store')
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
    middleware.verified(),
  ])

// Teams send invitation email, so they need a confirmed address. `scope` runs after
// authentication: it loads the membership of `:scopeId`, or refuses with
// E_ACCESS_CONTROL_FORBIDDEN (403).
router
  .group(() => {
    router.get('teams/:scopeId', [controllers.Teams, 'show']).as('teams.show')
    // An operator masquerading with Can edit may rename a team the target can write.
    router
      .post('teams/:scopeId', [controllers.Teams, 'update'])
      .as('teams.update')
      .use(allowMutation())
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.auth(),
    middleware.verified(),
    middleware.scope(),
  ])

// Invitations manage the signed-in account and use its raw membership.
router
  .post('teams/:scopeId/invitations', [controllers.TeamInvitations, 'store'])
  .as('team_invitations.store')
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
    middleware.verified(),
    middleware.scope(),
  ])

// Self-deletion manages the native account, including its confirmation form.
router
  .group(() => {
    router.get('account/delete', [controllers.AccountDeletion, 'show']).as('account_deletion.show')
    router
      .post('account/delete', [controllers.AccountDeletion, 'destroy'])
      .as('account_deletion.destroy')
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
  ])

router
  .group(() => {
    router.get('admin/deleted-users', [controllers.DeletedUsers, 'index']).as('deleted_users.index')
    router
      .post('admin/deleted-users/:id/restore', [controllers.DeletedUsers, 'restore'])
      .as('deleted_users.restore')
  })
  .use([middleware.browserWriteOrigin(), middleware.auth()])
