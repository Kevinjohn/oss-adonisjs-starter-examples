import {
  E_ACCOUNT_KIT_POST_COMMIT,
  E_ACCOUNT_KIT_DELIVERY,
  errors,
} from '@kevinjohn/adonisjs-account-kit'
import { errors as vineErrors } from '@vinejs/vine'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { signupValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'

/** Shows the signup form and registers accounts through Account Kit. */
export default class NewAccountController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/signup', {})
  }

  /**
   * Creates the account and attempts to send a verification link, then signs the new user in. The
   * account stays limited until the link is used.
   */
  async store({ request, logger, auth, session, response }: HttpContext) {
    const { fullName, email, password } = await request.validateUsing(signupValidator)
    let followUp: 'delivery' | 'observer' | undefined
    try {
      await kit.registration.register({ email, password, registrationData: { fullName } })
    } catch (error) {
      // A signup for the same address committed after this one passed the unique rule.
      if (error instanceof errors.E_ACCOUNT_KIT_REGISTRATION_EMAIL_ALREADY_REGISTERED)
        throw new vineErrors.E_VALIDATION_ERROR([
          { field: 'email', rule: 'unique', message: 'This email address is already in use.' },
        ])
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      followUp = error instanceof E_ACCOUNT_KIT_DELIVERY ? 'delivery' : 'observer'
      // Log the event, not the error: its cause can carry the transport's message and proof URL.
      logger.error(
        { event: 'signup_follow_up_failed' },
        'Account creation committed but a follow-up failed'
      )
    }

    const committedMessage =
      followUp === 'delivery'
        ? 'Your account was created, but the verification email could not be sent.'
        : followUp === 'observer'
          ? 'Your account was created, but a follow-up step failed. A verification email may not have been sent.'
          : undefined

    try {
      await kit.authentication.login(
        { email, password, clientKey: request.ip() },
        auth.use('web').forRequest()
      )
    } catch (error) {
      // The account is already committed, so a failed first sign-in is logged and the user is sent
      // to sign in by hand rather than shown a failure.
      logger.error(
        { event: 'signup_sign_in_failed', code: (error as { code?: unknown }).code },
        'Account created but initial sign in failed'
      )
      session.flash(
        'success',
        committedMessage
          ? `${committedMessage} We could not sign you in. Please sign in and use the dashboard resend action if you need a new link.`
          : 'Your account was created, but we could not sign you in. Please sign in to continue.'
      )
      return response.redirect().toRoute('session.create')
    }

    session.flash('masqueradeClearHistory', true)
    session.flash(
      'success',
      committedMessage
        ? `${committedMessage} Use the dashboard resend action if you need a new link.`
        : 'Account created. Check your email for a verification link.'
    )
    return response.redirect().toRoute('dashboard')
  }
}
