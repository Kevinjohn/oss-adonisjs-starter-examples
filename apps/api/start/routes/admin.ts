import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { resolveGuardName } from '#services/auth_strategy'
import { middleware } from '#start/kernel'

router
  .group(() => {
    router
      .group(() => {
        router.get('/', [controllers.DeletedUsers, 'index'])
        router
          .post(':id/restore', [controllers.DeletedUsers, 'restore'])
          .where('id', router.matchers.number())
      })
      .prefix('admin/deleted-users')
      .as('deleted_users')
      .use(middleware.auth({ guards: [resolveGuardName()] }))
      .use(middleware.accountAccess())
  })
  .prefix('/api/v1')
