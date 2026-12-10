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

// Proof links from account email. They work whether or not someone is signed in here.
router
  .group(() => {
    // A reset link can belong to this session's account or to someone else using this browser.
    // Inspection never changes the signed-in identity; a successful reset ends the old session.
    router.get('reset-password/:token', [controllers.PasswordResets, 'edit'])
    router.post('reset-password/:token', [controllers.PasswordResets, 'update'])

    // The link in a verification email works whether or not the user is signed in.
    router.get('verify-email/:token', [controllers.EmailVerifications, 'edit'])
    router.post('verify-email/:token', [controllers.EmailVerifications, 'update'])

    // Inspect the address-owner's link without changing this browser's signed-in identity.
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
        router.get('settings/profile', [controllers.Profile, 'edit'])
        router.post('settings/profile', [controllers.Profile, 'update'])
        router.get('settings/email', [controllers.EmailChanges, 'edit'])
        router.post('settings/email', [controllers.EmailChanges, 'store'])
        router.post('settings/email/cancel', [controllers.EmailChanges, 'cancel'])
        router.get('settings/password', [controllers.Passwords, 'edit'])
        router.post('settings/password', [controllers.Passwords, 'update'])
      })
      .use([middleware.accountKitBlocker(), middleware.auth({ guards: ['web'] })])

    // Logout stays on the raw `web` guard, so an operator can still sign out while masquerading.
    router
      .post('logout', [controllers.Session, 'destroy'])
      .as('session.destroy')
      .use([middleware.auth({ guards: ['web'] })])

    router
      .group(() => {
        router.get('teams', [controllers.Teams, 'index']).as('teams.index')
        router.post('teams', [controllers.Teams, 'store']).as('teams.store')
      })
      .use([
        middleware.accountKitBlocker(),
        middleware.auth({ guards: ['web'] }),
        middleware.verifiedAccount(),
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
      .use([middleware.auth(), middleware.verifiedAccount(), middleware.scope()])

    // Invitations manage the signed-in account and use its raw membership.
    router
      .post('teams/:scopeId/invitations', [controllers.TeamInvitations, 'store'])
      .as('team_invitations.store')
      .use([
        middleware.accountKitBlocker(),
        middleware.auth({ guards: ['web'] }),
        middleware.verifiedAccount(),
        middleware.scope(),
      ])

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
