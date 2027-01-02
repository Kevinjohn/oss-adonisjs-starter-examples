import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { readAuthStrategy, resolveGuardName } from '#services/auth_strategy'
import { accountKitAccountBlocker, middleware } from '#start/kernel'

const strategy = readAuthStrategy()
const teamGuard = strategy === 'session' ? 'web' : 'api_effective'

const teamRoutes = router
  .group(() => {
    // Teams: admitted accounts create them; `scope` loads the caller's membership of `:scopeId`
    // and refuses everyone else with E_ACCESS_CONTROL_FORBIDDEN (403).
    router
      .resource('teams', controllers.Teams)
      .only(['store', 'show', 'update'])
      .params({ teams: 'scopeId' })
      .use('store', [
        ...accountKitAccountBlocker,
        middleware.auth({ guards: [resolveGuardName()] }),
        middleware.admittedAccount(),
      ])
      .use(
        ['show', 'update'],
        [
          middleware.auth({ guards: [teamGuard] }),
          middleware.admittedAccount(),
          middleware.scope(),
        ]
      )
      .use('update', middleware.masquerade({ marker: 'allowMutation' }))
  })
  .prefix('/api/v1')

// The `business` name prefix puts these routes behind the actor admission middleware.
if (strategy === 'access_tokens') teamRoutes.as('business')
