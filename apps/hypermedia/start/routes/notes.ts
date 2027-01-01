import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

router
  .group(() => {
    router.get('/notes', [controllers.Notes, 'index'])
    router.post('/notes', [controllers.Notes, 'store'])
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
  ])
