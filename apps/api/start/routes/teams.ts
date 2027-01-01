import router from '@adonisjs/core/services/router'
import { allowMutation } from '@kevinjohn/adonisjs-masquerade/http'
import { controllers } from '#generated/controllers'
import { readAuthStrategy, resolveGuardName } from '#services/auth_strategy'
import { accountKitAccountBlocker, middleware } from '#start/kernel'

const strategy = readAuthStrategy()
const teamGuard = strategy === 'session' ? 'web' : 'api_effective'

router
  .group(() => {
    // Teams: admitted accounts create them; `scope` loads the caller's membership of `:scopeId`
    // and refuses everyone else with E_ACCESS_CONTROL_FORBIDDEN (403).
    router
      .post('teams', [controllers.Teams, 'store'])
      .as(strategy === 'session' ? 'teams.store' : 'business.teams.store')
      .use(accountKitAccountBlocker)
      .use(middleware.auth({ guards: [resolveGuardName()] }))
      .use(middleware.admittedAccount())
    router
      .group(() => {
        router
          .get('teams/:scopeId', [controllers.Teams, 'show'])
          .as(strategy === 'session' ? 'teams.show' : 'business.teams.show')
        router
          .patch('teams/:scopeId', [controllers.Teams, 'update'])
          .as(strategy === 'session' ? 'teams.update' : 'business.teams.update')
          .use(allowMutation())
      })
      .use(middleware.auth({ guards: [teamGuard] }))
      .use(middleware.admittedAccount())
      .use(middleware.scope())
  })
  .prefix('/api/v1')
