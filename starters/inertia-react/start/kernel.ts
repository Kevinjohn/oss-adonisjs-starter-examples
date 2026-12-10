/*
|--------------------------------------------------------------------------
| HTTP kernel file
|--------------------------------------------------------------------------
|
| The HTTP kernel file is used to register the middleware with the server
| or the router.
|
*/

import router from '@adonisjs/core/services/router'
import server from '@adonisjs/core/services/server'

/**
 * The error handler is used to convert an exception
 * to a HTTP response.
 */
server.errorHandler(() => import('#exceptions/handler'))

/**
 * The server middleware stack runs middleware on all the HTTP
 * requests, even if there is no route registered for
 * the request URL.
 */
server.use([
  () => import('#middleware/proof_response_headers_middleware'),
  () => import('#middleware/container_bindings_middleware'),
  () => import('@adonisjs/static/static_middleware'),
  () => import('@adonisjs/cors/cors_middleware'),
  () => import('@adonisjs/vite/vite_middleware'),
  () => import('#middleware/inertia_middleware'),
])

/**
 * The router middleware stack runs middleware on all the HTTP
 * requests with a registered route.
 */
router.use([
  () => import('@adonisjs/core/bodyparser_middleware'),
  () => import('@adonisjs/session/session_middleware'),
  () => import('@adonisjs/shield/shield_middleware'),
  () => import('@adonisjs/auth/initialize_auth_middleware'),
  () => import('#middleware/stale_browser_session_middleware'),
  () => import('@kevinjohn/adonisjs-masquerade/masquerade_context_middleware'),
  () => import('#middleware/silent_auth_middleware'),
  () => import('#middleware/share_masquerade_status_middleware'),
  () => import('#middleware/initialize_bouncer_middleware'),
])

/**
 * Named middleware collection must be explicitly assigned to
 * the routes or the routes group.
 */
export const middleware = router.named({
  browserWriteOrigin: () => import('#middleware/browser_write_origin_middleware'),
  scope: () => import('@kevinjohn/adonisjs-access-control/middleware'),
  guest: () => import('#middleware/guest_middleware'),
  auth: () => import('#middleware/auth_middleware'),
  verifiedAccount: () => import('#middleware/verified_account_middleware'),
  accountKitBlocker: () =>
    import('@kevinjohn/adonisjs-masquerade/account-kit/account_blocker_middleware'),
  masquerade: () => import('@kevinjohn/adonisjs-masquerade/route_marker_middleware'),
  masqueradeThrottle: () => import('#middleware/masquerade_throttle_middleware'),
})
