import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'
import { startMasqueradeLimiter, stopMasqueradeLimiter } from '#start/masquerade_limiter'

router
  .group(() => {
    router.get('/accounts', [controllers.MasqueradeAccounts, 'index'])
    router.get('/', [controllers.MasqueradeForm, 'status'])
    router.post('/start', [controllers.MasqueradeForm, 'start']).use(startMasqueradeLimiter)
    router.post('/stop', [controllers.MasqueradeForm, 'stop']).use(stopMasqueradeLimiter)
  })
  .prefix('/masquerade')
  .use([middleware.browserWriteOrigin(), middleware.auth({ guards: ['web'] })])
