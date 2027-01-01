import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { accountKitAccountBlocker, middleware } from '#start/kernel'
import { resolveGuardName } from '#services/auth_strategy'

router
  .post('/api/v1/notes', [controllers.Notes, 'store'])
  .use([
    middleware.auth({ guards: [resolveGuardName()] }),
    middleware.admittedAccount(),
    ...accountKitAccountBlocker,
  ])
