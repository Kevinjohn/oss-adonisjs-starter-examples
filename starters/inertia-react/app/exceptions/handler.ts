import app from '@adonisjs/core/services/app'
import { type HttpContext, ExceptionHandler } from '@adonisjs/core/http'
import type { StatusPageRange, StatusPageRenderer } from '@adonisjs/core/types/http'
import { errors as shieldErrors } from '@adonisjs/shield'
import { errors as masqueradeErrors } from '@kevinjohn/adonisjs-masquerade'
import { parseProofRequest } from '#services/token_page_headers'
import { ProofRecoveryService } from '#services/proof_recovery_service'
import { errors, isCommittedFailure } from '@kevinjohn/adonisjs-account-kit'

/** Maps Account Kit errors to safe flash messages without exposing private causes. */
function formatAccountErrorMessage(error: InstanceType<typeof errors.E_ACCOUNT_KIT>) {
  if (error instanceof errors.E_INVALID_CREDENTIALS) return 'Invalid email or password.'
  if (error instanceof errors.E_ACCOUNT_KIT_THROTTLED)
    return `Too many attempts. Try again in ${error.retryAfterSeconds} seconds.`
  if (error instanceof errors.E_ACCOUNT_KIT_INVALID_TOKEN)
    return 'This link is invalid or has expired.'
  if (error instanceof errors.E_ACCOUNT_KIT_IDENTITY_NOT_CONFIRMED)
    return 'The password is incorrect.'
  if (error instanceof errors.E_ACCOUNT_KIT_DELIVERY)
    return 'Your change was saved, but the email could not be sent. If you need a verification link, use the dashboard resend action.'
  if (error instanceof errors.E_ACCOUNT_KIT_POST_COMMIT)
    return 'Your change was saved, but a follow-up step failed. Check your email if you were expecting a link. If you need a new verification link, wait one minute before requesting another.'
  return 'Something went wrong. Please try again.'
}

/** Only a caller that names HTML in `Accept` is a browser; any-type and JSON callers keep JSON. */
function acceptsHtml(request: HttpContext['request']) {
  const namesHtml = request
    .types()
    .some((type) => type === 'text/html' || type === 'application/xhtml+xml')
  return namesHtml && request.accepts(['html', 'json', 'application/vnd.api+json']) === 'html'
}

/** Handles application failures and supplies safe responses and diagnostics. */
export default class HttpExceptionHandler extends ExceptionHandler {
  /**
   * In debug mode, the exception handler will display verbose errors
   * with pretty printed stack traces.
   */
  protected debug = !app.inProduction

  /**
   * Status pages are used to display custom HTML pages for certain error
   * codes. You might want to enable them in production only, but feel
   * free to enable them in development as well.
   */
  protected renderStatusPages = app.inProduction

  /**
   * Status pages are a collection of error code ranges and callbacks
   * to return the HTML contents to send as a response.
   */
  protected statusPages: Record<StatusPageRange, StatusPageRenderer> = {
    '404': (_, { inertia }) => inertia.render('errors/not_found', {}),
    '500..599': (_, { inertia }) => inertia.render('errors/server_error', {}),
  }

  /** A page that was out of date is an expected refusal, not a fault to log. */
  protected ignoreCodes = ['E_MASQUERADE_CONTEXT_CHANGED', 'E_MASQUERADE_CONTEXT_REQUIRED']

  /**
   * Keep validation errors available to Inertia without storing submitted credentials. For plain
   * HTML form submissions, retain only the non-secret fields useful for correcting the form.
   */
  async renderValidationErrorAsHTML(
    error: Parameters<ExceptionHandler['renderValidationErrorAsHTML']>[0],
    ctx: HttpContext
  ) {
    if (!ctx.session) return super.renderValidationErrorAsHTML(error, ctx)

    ctx.session.flashValidationErrors(error, false)
    const proofRecovery = await ctx.containerResolver.make(ProofRecoveryService)
    const destination = await proofRecovery.resolveRecoveryPath(ctx.request)
    if (destination) {
      if (destination === parseProofRequest(ctx.request)?.fallback)
        ctx.session.flash('error', 'This link is invalid or has expired.')
      return ctx.response.redirect(destination, false)
    }
    if (!ctx.request.header('X-Inertia')) ctx.session.flashOnly(['fullName', 'email'])
    ctx.response.redirect('back', true)
  }

  /**
   * The method is used for handling errors and returning
   * response to the client
   */
  async handle(error: unknown, ctx: HttpContext) {
    // Masquerade refuses a write from a page rendered before masquerade started or ended (409), or
    // one without a context token (428). JSON callers keep the package's 409/428 body. Nothing is
    // re-flashed: the old input may belong to the other mode.
    if (
      error instanceof masqueradeErrors.E_MASQUERADE_CONTEXT_CHANGED &&
      acceptsHtml(ctx.request)
    ) {
      // The page may belong to an account this mode cannot open; the dashboard always opens.
      // History from the old mode must not be restored either.
      ctx.session.flash('masqueradeClearHistory', true)
      ctx.session.flash(
        'error',
        'This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.'
      )
      return ctx.response.redirect().toRoute('dashboard')
    }
    if (
      error instanceof masqueradeErrors.E_MASQUERADE_CONTEXT_REQUIRED &&
      acceptsHtml(ctx.request)
    ) {
      // The mode did not change, so the page reloads with the current token.
      ctx.session.flash(
        'error',
        'This page was out of date, so your change was not saved. Review the page and try again.'
      )
      return ctx.response.redirect().back()
    }
    if (error instanceof shieldErrors.E_BAD_CSRF_TOKEN && parseProofRequest(ctx.request)) {
      ctx.session.flash('error', 'The form expired. Please try again.')
      const proofRecovery = await ctx.containerResolver.make(ProofRecoveryService)
      return ctx.response.redirect((await proofRecovery.resolveRecoveryPath(ctx.request))!, false)
    }
    // Shield re-flashes every field except snake_case password names, which would store this
    // app's camelCase password fields in the session.
    if (error instanceof shieldErrors.E_BAD_CSRF_TOKEN) {
      ctx.session.flashOnly(['fullName', 'email'])
      ctx.session.flash('error', 'The form expired. Please try again.')
      return ctx.response.redirect().back()
    }
    if (error instanceof errors.E_ACCOUNT_KIT_INVALID_SESSION) {
      await ctx.auth.use('web').logout()
      ctx.session.clear()
      ctx.session.flash('masqueradeClearHistory', true)
      ctx.session.flash('error', 'Your session has ended. Please sign in again.')
      return ctx.response.redirect().toRoute('session.create')
    }
    if (error instanceof errors.E_ACCOUNT_KIT) {
      ctx.session.flash('error', formatAccountErrorMessage(error))
      const proof = parseProofRequest(ctx.request)
      if (proof) return ctx.response.redirect(proof.fallback, false)
      return ctx.response.redirect().back()
    }
    return super.handle(error, ctx)
  }

  /**
   * The method is used to report error to the logging service or
   * a third-party error monitoring service.
   *
   * @note You should not attempt to send a response from this method.
   */
  async report(error: unknown, ctx: HttpContext) {
    // Log the event, not the error: a delivery cause can carry the transport's message and proof
    // URL, and the outcome can carry private account data.
    if (isCommittedFailure(error)) {
      ctx.logger.error(
        {
          event: 'account_follow_up_failed',
          failure: error instanceof errors.E_ACCOUNT_KIT_DELIVERY ? 'delivery' : 'post_commit',
        },
        'An account change was saved but a follow-up failed'
      )
      return
    }
    return super.report(error, ctx)
  }
}
