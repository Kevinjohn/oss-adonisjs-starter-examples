import router from '@adonisjs/core/services/router'
import { allowMutation } from '@kevinjohn/adonisjs-masquerade/http'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

// Every write checks the browser origin first; the check skips GET, HEAD and OPTIONS.
router
  .group(() => {
    router
      .group(() => {
        router.get('teams', [controllers.Teams, 'index'])
        router.post('teams', [controllers.Teams, 'store'])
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
        router.get('teams/:scopeId', [controllers.Teams, 'show'])
        // An operator masquerading with Can edit may rename a team the target can write.
        router.post('teams/:scopeId', [controllers.Teams, 'update']).use(allowMutation())
      })
      .use([middleware.auth(), middleware.verifiedAccount(), middleware.scope()])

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
