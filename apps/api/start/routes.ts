/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
| The auth strategy switch exists so the test harness can run both strategies.
| An application keeps one strategy and copies only its branch.
|
*/

import '#start/notes_routes'
import '#start/reading_items_routes'
import { accountKitAccountBlocker, middleware } from '#start/kernel'
import router from '@adonisjs/core/services/router'
import { allowMutation } from '@kevinjohn/adonisjs-masquerade/http'
import { controllers } from '#generated/controllers'
import { readAuthStrategy, resolveGuardName } from '#services/auth_strategy'
import { accountPublicLimit } from '#start/limiter'

const strategy = readAuthStrategy()
const teamGuard = strategy === 'session' ? 'web' : 'api_effective'

router.get('/', () => {
  return { hello: 'world' }
})

router
  .group(() => {
    router
      .group(() => {
        router
          .group(() => {
            router
              .post('signup', [controllers.NewAccount, 'store'])
              .use(accountPublicLimit('signup'))
            router.get('social-verification/:token', [controllers.SocialAuth, 'verificationEntry'])
            if (strategy === 'session') router.post('login', [controllers.Session, 'store'])
            else router.post('login', [controllers.AccessTokens, 'store'])
            router.post('password-reset', [controllers.PasswordResets, 'request'])
            router.get('password-reset/:token', [controllers.PasswordResets, 'inspect'])
            router
              .post('password-reset/:token', [controllers.PasswordResets, 'complete'])
              .use(accountPublicLimit('password-reset'))
            router.get('email-verification/:token', [controllers.EmailVerifications, 'inspect'])
            router
              .post('email-verification/:token', [controllers.EmailVerifications, 'complete'])
              .use(accountPublicLimit('email-verification'))
            router.get('email-change/:token', [controllers.EmailChanges, 'inspectEmailChange'])
            router
              .post('email-change/:token', [controllers.EmailChanges, 'completeEmailChange'])
              .use(accountPublicLimit('email-change'))
            router.get('invitations/:token', [controllers.Invitations, 'inspect'])
            router
              .post('invitations/:token', [controllers.Invitations, 'accept'])
              .use(accountPublicLimit('invitation'))
            router
              .post('oauth/:provider/redirect', [controllers.SocialAuth, 'redirect'])
              .use(middleware.socialThrottle({ operation: 'begin' }))
            router
              .post('oauth/:provider/confirm', [controllers.SocialAuth, 'confirm'])
              .use(middleware.socialThrottle({ operation: 'confirm' }))
            if (strategy === 'session') {
              router
                .get('oauth/:provider/callback', [controllers.SocialAuth, 'callback'])
                .use(middleware.socialThrottle({ operation: 'callback' }))
            } else {
              router
                .post('oauth/:provider/callback', [controllers.SocialAuth, 'callback'])
                .use(middleware.socialThrottle({ operation: 'callback' }))
              router
                .post('oauth/token', [controllers.OauthToken, 'redeem'])
                .use(middleware.socialThrottle({ operation: 'redeem' }))
            }
            router
              .post('oauth/registration', [controllers.SocialAuth, 'completeRegistration'])
              .use(middleware.socialThrottle({ operation: 'registration' }))
          })
          .use(accountKitAccountBlocker)

        // Session clients need the CSRF token before sending their first write.
        if (strategy === 'session') router.get('csrf', [controllers.Session, 'csrf'])
      })
      .prefix('auth')
      .as('auth')

    router
      .group(() => {
        // These endpoints manage the authenticated account, so block them during masquerade.
        // Public proof/OAuth flows have their own blocker group; logout stays available.
        router
          .group(() => {
            router.get('profile', [controllers.Profile, 'show']).use(middleware.accountAccess())
            router.patch('profile', [controllers.Profile, 'update']).use(middleware.accountAccess())
            router
              .get('methods', [controllers.AuthMethods, 'methods'])
              .use(middleware.accountAccess())
            router
              .post('social/proof', [controllers.SocialIdentities, 'provePassword'])
              .use(middleware.accountAccess())
              .use(middleware.socialThrottle({ operation: 'proof', actor: true }))
            router
              .delete('social/:id', [controllers.SocialIdentities, 'unlink'])
              .use(middleware.accountAccess())
              .use(middleware.socialThrottle({ operation: 'unlink', actor: true }))
            router
              .post('email-verification/send', [controllers.EmailVerifications, 'send'])
              .use(middleware.accountAccess())
            router
              .post('password', [controllers.AccountPassword, 'update'])
              .use(middleware.verifiedAccount())
            router
              .post('invitations', [controllers.Invitations, 'send'])
              .use(middleware.verifiedAccount())
            router
              .get('invitations', [controllers.Invitations, 'list'])
              .use(middleware.verifiedAccount())
            router
              .post('invitations/:id/resend', [controllers.Invitations, 'resend'])
              .use(middleware.verifiedAccount())
            router
              .delete('invitations/:id', [controllers.Invitations, 'revoke'])
              .use(middleware.verifiedAccount())
            // These remain reachable while admission is pending, rejected or revoked.
            router.get('admission', [controllers.Admissions, 'show'])
            router.post('admission/request', [controllers.Admissions, 'request'])
            router
              .get('admissions', [controllers.Admissions, 'index'])
              .use(middleware.admittedAccount())
            router
              .post('admissions/:id/approve', [controllers.Admissions, 'approve'])
              .use(middleware.admittedAccount())
            router
              .post('admissions/:id/reject', [controllers.Admissions, 'reject'])
              .use(middleware.admittedAccount())
            router
              .post('admissions/:id/revoke', [controllers.Admissions, 'revoke'])
              .use(middleware.admittedAccount())
          })
          .use(accountKitAccountBlocker)

        router
          .delete('/', [controllers.AccountDeletion, 'destroy'])
          .use(accountKitAccountBlocker)
          .use(middleware.accountAccess())

        if (strategy === 'session') router.post('logout', [controllers.Session, 'destroy'])
        else router.post('logout', [controllers.AccessTokens, 'destroy'])
      })
      .prefix('account')
      .as('account')
      .use(middleware.auth({ guards: [resolveGuardName()] }))

    // Application data: admitted accounts only.
    router
      .get('reports', [controllers.Reports, 'index'])
      .use(middleware.auth({ guards: [resolveGuardName()] }))
      .use(middleware.admittedAccount())
    // Teams: admitted accounts create them; `scope` loads the caller's membership of `:scopeId`
    // and refuses everyone else with E_ACCESS_CONTROL_FORBIDDEN (403).
    router
      .post('teams', [controllers.Teams, 'store'])
      .as(strategy === 'session' ? 'teams.store' : 'business.teams.store')
      .use(accountKitAccountBlocker)
      .use(middleware.auth({ guards: [resolveGuardName()] }))
      .use(middleware.admittedAccount())
    router
      .group(() => {
        router
          .get('teams/:scopeId', [controllers.Teams, 'show'])
          .as(strategy === 'session' ? 'teams.show' : 'business.teams.show')
        router
          .patch('teams/:scopeId', [controllers.Teams, 'update'])
          .as(strategy === 'session' ? 'teams.update' : 'business.teams.update')
          .use(allowMutation())
      })
      .use(middleware.auth({ guards: [teamGuard] }))
      .use(middleware.admittedAccount())
      .use(middleware.scope())

    router
      .group(() => {
        router.get('/', [controllers.DeletedUsers, 'index'])
        router.post(':id/restore', [controllers.DeletedUsers, 'restore'])
      })
      .prefix('admin/deleted-users')
      .as('deleted_users')
      .use(middleware.auth({ guards: [resolveGuardName()] }))
      .use(middleware.accountAccess())
  })
  .prefix('/api/v1')
