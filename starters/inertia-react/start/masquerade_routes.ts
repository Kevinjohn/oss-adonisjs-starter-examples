import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'

router
  .group(() => {
    router.get('/accounts', [controllers.MasqueradeAccounts, 'index'])
    router.get('/', [controllers.MasqueradeForm, 'index'])
    router
      .post('/start', [controllers.MasqueradeForm, 'store'])
      .use(middleware.masqueradeThrottle({ action: 'start' }))
    router
      .post('/stop', [controllers.MasqueradeForm, 'destroy'])
      .use(middleware.masqueradeThrottle({ action: 'stop' }))
  })
  .prefix('/masquerade')
  // An operator address counts only once its owner has confirmed it.
  .use([
    middleware.browserWriteOrigin(),
    middleware.auth({ guards: ['web'] }),
    middleware.verifiedAccount(),
  ])
