import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Every write checks the browser origin first; the check skips GET, HEAD and OPTIONS.
router
  .group(() => {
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
      .use(
        ['show', 'update'],
        [middleware.auth(), middleware.verifiedAccount(), middleware.scope()]
      )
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
  })
  .use(middleware.browserWriteOrigin())
