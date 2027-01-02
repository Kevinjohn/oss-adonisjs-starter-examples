import { oldInputValidator } from '#validators/old_input'
import app from '@adonisjs/core/services/app'
import { type HttpContext, ExceptionHandler } from '@adonisjs/core/http'
import type { StatusPageRange, StatusPageRenderer } from '@adonisjs/core/types/http'
import { errors as shieldErrors } from '@adonisjs/shield'
import { errors as limiterErrors } from '@adonisjs/limiter'
import { errors as accountErrors } from '@kevinjohn/adonisjs-account-kit'
import { errors as masqueradeErrors } from '@kevinjohn/adonisjs-masquerade'
import { parseProofRequest, resolveProofRecoveryPath } from '#services/token_page_headers'

/** Only a caller that names HTML in `Accept` is a browser; any-type and JSON callers keep JSON. */
function acceptsHtml(request: HttpContext['request']) {
  const namesHtml = request
    .types()
    .some((type) => type === 'text/html' || type === 'application/xhtml+xml')
  return namesHtml && request.accepts(['html', 'json', 'application/vnd.api+json']) === 'html'
}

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
    '404': (error, { view }) => {
      return view.render('pages/errors/not_found', { error })
    },
    '500..599': (error, { view }) => {
      return view.render('pages/errors/server_error', { error })
    },
  }

  /** A page that was out of date is an expected refusal, not a fault to log. */
  protected ignoreCodes = ['E_MASQUERADE_CONTEXT_CHANGED', 'E_MASQUERADE_CONTEXT_REQUIRED']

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
      ctx.session &&
      acceptsHtml(ctx.request)
    ) {
      // The page may belong to an account this mode cannot open; the dashboard always opens.
      ctx.session.flash(
        'error',
        'This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.'
      )
      return ctx.response.redirect().toRoute('dashboard.show')
    }
    if (
      error instanceof masqueradeErrors.E_MASQUERADE_CONTEXT_REQUIRED &&
      ctx.session &&
      acceptsHtml(ctx.request)
    ) {
      // The mode did not change, so the page reloads with the current token.
      ctx.session.flash(
        'error',
        'This page was out of date, so your change was not saved. Review the page and try again.'
      )
      return ctx.response.redirect().back()
    }
    // Shield's own handler re-flashes every field except snake_case password names, which would
    // store this app's camelCase password fields in the session.
    if (error instanceof shieldErrors.E_BAD_CSRF_TOKEN && ctx.session) {
      const message = error.getResponseMessage(error, ctx)
      if (parseProofRequest(ctx.request)) {
        ctx.session.flash('error', message)
        ctx.session.flashErrors({ [error.code]: message })
        return ctx.response.redirect((await resolveProofRecoveryPath(ctx.request))!, false)
      }
      ctx.session.flash('input', await ctx.request.validateUsing(oldInputValidator))
      ctx.session.flash('error', message)
      ctx.session.flashErrors({ [error.code]: message })
      return ctx.response.redirect().back()
    }
    // Account Kit and limiter errors render JSON on their own; this app answers with a page.
    const throttled =
      error instanceof accountErrors.E_ACCOUNT_KIT_THROTTLED ||
      error instanceof limiterErrors.E_TOO_MANY_REQUESTS
    if (
      (throttled || error instanceof accountErrors.E_ACCOUNT_KIT_EMAIL_ALREADY_REGISTERED) &&
      ctx.session
    ) {
      ctx.session.flash(
        'error',
        throttled
          ? 'Too many attempts. Wait a few minutes and try again.'
          : 'That email address is already in use.'
      )
      const destination = await resolveProofRecoveryPath(ctx.request)
      if (destination) return ctx.response.redirect(destination, false)
      ctx.session.flash('input', await ctx.request.validateUsing(oldInputValidator))
      return ctx.response.redirect().back()
    }
    return super.handle(error, ctx)
  }

  async renderValidationErrorAsHTML(
    error: Parameters<ExceptionHandler['renderValidationErrorAsHTML']>[0],
    ctx: HttpContext
  ) {
    if (!ctx.session) return super.renderValidationErrorAsHTML(error, ctx)

    ctx.session.flashValidationErrors(error, false)
    const destination = await resolveProofRecoveryPath(ctx.request)
    if (destination) {
      if (destination === parseProofRequest(ctx.request)?.fallback)
        ctx.session.flash('error', 'This link is invalid or has expired.')
      return ctx.response.redirect(destination, false)
    }
    ctx.session.flash('input', await ctx.request.validateUsing(oldInputValidator))
    ctx.response.redirect('back', true)
  }

  /**
   * The method is used to report error to the logging service or
   * a third-party error monitoring service.
   *
   * @note You should not attempt to send a response from this method.
   */
  async report(error: unknown, ctx: HttpContext) {
    return super.report(error, ctx)
  }
}
