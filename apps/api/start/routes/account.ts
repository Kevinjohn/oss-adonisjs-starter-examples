import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { readAuthStrategy, resolveGuardName } from '#services/auth_strategy'
import { accountKitAccountBlocker, middleware } from '#start/kernel'

const strategy = readAuthStrategy()

router
  .group(() => {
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
  })
  .prefix('/api/v1')
