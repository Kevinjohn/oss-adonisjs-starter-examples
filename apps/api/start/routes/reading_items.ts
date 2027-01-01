import { accountKitAccountBlocker, middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import { resolveGuardName } from '#services/auth_strategy'
import router from '@adonisjs/core/services/router'

router
  .group(() => {
    router.get('reading-items', [controllers.ReadingItems, 'index'])
    router.post('reading-items', [controllers.ReadingItems, 'store'])
  })
  .prefix('/api/v1/account')
  .use([
    middleware.auth({ guards: [resolveGuardName()] }),
    middleware.accountAccess(),
    ...accountKitAccountBlocker,
  ])
