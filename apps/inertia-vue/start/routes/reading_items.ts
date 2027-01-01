import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'

router
  .group(() => {
    router.get('/reading-items', [controllers.ReadingItems, 'index'])
    router.post('/reading-items', [controllers.ReadingItems, 'store'])
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
  ])
