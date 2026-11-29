import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import admission from '@kevinjohn/adonisjs-account-admission/services/main'
import { readAccountInput } from '#services/account_input'

/** Credential, restriction, verified-account and admission gate for protected application data. */
export default class AdmittedAccountMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    await admission.require(readAccountInput(ctx))
    return next()
  }
}
