import limiter from '@adonisjs/limiter/services/main'
import type UserModel from '#models/user'

type User = InstanceType<typeof UserModel>

// Separate start and stop budgets per operator. Tune them to your support workflow.
const duration = '1 minute'

/** Limits masquerade start requests per operator. */
export const startMasqueradeLimiter = limiter.define('masquerade_start', (ctx) => {
  // The named route middleware runs after the native guard has authenticated the operator.
  const actor = ctx.auth.use('web').getUserOrFail() as User
  return limiter.allowRequests(10).every(duration).usingKey(String(actor.id))
})

/** Limits masquerade stop requests per operator. */
export const stopMasqueradeLimiter = limiter.define('masquerade_stop', (ctx) => {
  // The named route middleware runs after the native guard has authenticated the operator.
  const actor = ctx.auth.use('web').getUserOrFail() as User
  return limiter.allowRequests(10).every(duration).usingKey(String(actor.id))
})
