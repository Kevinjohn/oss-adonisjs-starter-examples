import router from '@adonisjs/core/services/router'
import { sensitive } from '@kevinjohn/adonisjs-masquerade/http'
import runtime from '@kevinjohn/adonisjs-masquerade/services/main'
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

  router
    .group(() => {
      router
        .get('/account', ({ auth }) => {
          const user = auth.getUserOrFail()
          return { id: user.id, email: user.email }
        })
        .as('account')
      router
        .post('/sensitive', () => ({ allowed: true }))
        .as('sensitive')
        .use(sensitive())
    })
    .prefix('/api/v1/masquerade')
    .as('business.masquerade')
    .use(middleware.auth({ guards: ['api_effective'] }))
}
