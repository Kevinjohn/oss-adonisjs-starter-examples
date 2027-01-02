import router from '@adonisjs/core/services/router'
import runtime from '@kevinjohn/adonisjs-masquerade/services/main'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'
import { readAuthStrategy } from '#services/auth_strategy'
import { startMasqueradeLimiter, stopMasqueradeLimiter } from '#start/masquerade_limiter'

if (readAuthStrategy() === 'access_tokens') {
  // Controls always authenticate the operator with the raw bearer guard.
  runtime.registerRoutes(router, {
    auth: middleware.auth,
    guard: 'api',
    startLimiter: startMasqueradeLimiter,
    stopLimiter: stopMasqueradeLimiter,
  })

  // The `business` name prefix puts these routes behind the actor admission middleware.
  router
    .group(() => {
      router.get('/account', [controllers.MasqueradeSample, 'show'])
      router
        .post('/sensitive', [controllers.MasqueradeSample, 'store'])
        .use(middleware.masquerade({ marker: 'sensitive' }))
    })
    .prefix('/api/v1/masquerade')
    .as('business')
    .use(middleware.auth({ guards: ['api_effective'] }))
}
