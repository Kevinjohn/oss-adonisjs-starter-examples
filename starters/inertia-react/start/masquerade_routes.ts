import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import { startMasqueradeLimiter, stopMasqueradeLimiter } from '#start/masquerade_limiter'

router
  .group(() => {
    router.get('/accounts', [controllers.MasqueradeAccounts, 'index'])
    router.get('/', [controllers.MasqueradeForm, 'status'])
    router.post('/start', [controllers.MasqueradeForm, 'start']).use(startMasqueradeLimiter)
    router.post('/stop', [controllers.MasqueradeForm, 'stop']).use(stopMasqueradeLimiter)
  })
  .prefix('/masquerade')
  // An operator address counts only once its owner has confirmed it.
  .use([middleware.auth({ guards: ['web'] }), middleware.verifiedAccount()])
