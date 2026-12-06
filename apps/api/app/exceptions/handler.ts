import { randomUUID } from 'node:crypto'
import app from '@adonisjs/core/services/app'
import { type HttpContext, ExceptionHandler } from '@adonisjs/core/http'
import { accountErrorResponse, errors } from '@kevinjohn/adonisjs-account-kit'
import {
  E_ADMISSION_CONFLICT,
  E_ADMISSION_FORBIDDEN,
  E_ADMISSION_POST_COMMIT,
  E_ADMISSION_REQUIRED,
} from '@kevinjohn/adonisjs-account-admission/errors'
import { errors as shieldErrors } from '@adonisjs/shield'
import { sendAccountError } from '#services/http_responses'
import SocialProviderExchangeException from '#exceptions/social_provider_exchange_exception'
import { isSocialPath } from '#services/social_path'

function extractProviderFailure(error: unknown) {
  if (error instanceof SocialProviderExchangeException) return error
  if (
    error instanceof errors.E_ACCOUNT_KIT &&
    error.cause instanceof SocialProviderExchangeException
  ) {
    return error.cause
  }
  return undefined
}

function logSocialFailure(
  ctx: HttpContext,
  provider: SocialProviderExchangeException | undefined,
  unexpected: boolean
) {
  const correlationId = randomUUID()
  ctx.response.header('X-Correlation-ID', correlationId)
  const category = provider
    ? `provider_${provider.category}`
    : unexpected
      ? 'unexpected_social_failure'
      : 'service_failure'
  ctx.logger.warn({ correlationId, category }, 'Social account operation failed')
}

export default class HttpExceptionHandler extends ExceptionHandler {
  /**
   * In debug mode, the exception handler will display verbose errors
   * with pretty printed stack traces.
   */
  protected debug = !app.inProduction

  /**
   * The method is used for handling errors and returning
   * response to the client
   */
  async handle(error: unknown, ctx: HttpContext) {
    const social = isSocialPath(ctx.request.url())
    const provider = social ? extractProviderFailure(error) : undefined
    const status =
      error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
        ? error.status
        : undefined
    const capabilityDisabled = error instanceof errors.E_ACCOUNT_KIT_CAPABILITY_DISABLED
    const unexpected =
      social &&
      !provider &&
      !(error instanceof errors.E_ACCOUNT_KIT) &&
      !capabilityDisabled &&
      !(status && status < 500)
    if (provider || (social && status && status >= 500) || unexpected) {
      logSocialFailure(ctx, provider, unexpected)
    }
    if (error instanceof shieldErrors.E_BAD_CSRF_TOKEN) {
      return sendAccountError(ctx, 403, 'E_BAD_CSRF_TOKEN', error.message)
    }
    // The structured decision says which requirement is unmet, so the client can explain it.
    if (error instanceof E_ADMISSION_REQUIRED) {
      return sendAccountError(
        ctx,
        403,
        'E_ACCOUNT_KIT_ADMISSION_REQUIRED',
        'Admission is required',
        undefined,
        {
          decision: error.decision,
        }
      )
    }
    // Preserve the API's public error codes across the extraction of admission.
    if (error instanceof E_ADMISSION_CONFLICT) {
      ctx.response.header('Vary', 'Accept')
      ctx.response.header('Cache-Control', 'no-store')
      return sendAccountError(
        ctx,
        409,
        'E_ACCOUNT_KIT_ADMISSION_DECISION',
        'Account request rejected.'
      )
    }
    const accountError =
      error instanceof E_ADMISSION_FORBIDDEN
        ? new errors.E_ACCOUNT_KIT_AUTHORIZATION()
        : error instanceof E_ADMISSION_POST_COMMIT
          ? new errors.E_ACCOUNT_KIT_POST_COMMIT()
          : error
    const mapped = accountErrorResponse(accountError)
    if (mapped) {
      for (const [name, value] of Object.entries(mapped.headers)) ctx.response.header(name, value)
      const [entry] = mapped.body.errors
      return sendAccountError(ctx, mapped.status, entry.code, entry.message)
    }
    if (social && capabilityDisabled) {
      return sendAccountError(
        ctx,
        500,
        'E_ACCOUNT_KIT_OPERATION_FAILED',
        'Account operation failed.'
      )
    }
    if (social && (provider || unexpected)) {
      return sendAccountError(
        ctx,
        provider ? 503 : 500,
        'E_ACCOUNT_KIT_SOCIAL_UNAVAILABLE',
        'Account operation unavailable'
      )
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
    if (isSocialPath(ctx.request.url())) return
    return super.report(error, ctx)
  }
}
