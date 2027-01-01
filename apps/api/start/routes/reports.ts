import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { resolveGuardName } from '#services/auth_strategy'
import { middleware } from '#start/kernel'

router
  .group(() => {
    // Application data: admitted accounts only.
    router
      .get('reports', [controllers.Reports, 'index'])
      .use(middleware.auth({ guards: [resolveGuardName()] }))
      .use(middleware.admittedAccount())
  })
  .prefix('/api/v1')
