import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { readAuthStrategy } from '#services/auth_strategy'
import { accountKitAccountBlocker, middleware } from '#start/kernel'
import {
  emailChangeThrottle,
  emailVerificationThrottle,
  invitationThrottle,
  passwordResetThrottle,
  signupThrottle,
} from '#start/limiter'

const strategy = readAuthStrategy()

router.get('/', [controllers.Home, 'show'])

router
  .group(() => {
    router
      .group(() => {
        router
          .group(() => {
            router
              .post('signup', [controllers.NewAccount, 'store'])
              .use(signupThrottle)
            router.get('social-verification/:token', [controllers.SocialAuth, 'verificationEntry'])
            if (strategy === 'session') router.post('login', [controllers.Session, 'store'])
            else router.post('login', [controllers.AccessTokens, 'store'])
            router.post('password-reset', [controllers.PasswordResets, 'request'])
            router.get('password-reset/:token', [controllers.PasswordResets, 'inspect'])
            router
              .post('password-reset/:token', [controllers.PasswordResets, 'complete'])
              .use(passwordResetThrottle)
            router.get('email-verification/:token', [controllers.EmailVerifications, 'inspect'])
            router
              .post('email-verification/:token', [controllers.EmailVerifications, 'complete'])
              .use(emailVerificationThrottle)
            router.get('email-change/:token', [controllers.EmailChanges, 'inspectEmailChange'])
            router
              .post('email-change/:token', [controllers.EmailChanges, 'completeEmailChange'])
              .use(emailChangeThrottle)
            router.get('invitations/:token', [controllers.Invitations, 'inspect'])
            router
              .post('invitations/:token', [controllers.Invitations, 'accept'])
              .use(invitationThrottle)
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
  })
  .prefix('/api/v1')
