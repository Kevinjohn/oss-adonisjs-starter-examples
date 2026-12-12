import { HttpContext } from '@adonisjs/core/http'
import type { ApplicationService } from '@adonisjs/core/types'
import AccountKitMasqueradeProvider from '@kevinjohn/adonisjs-masquerade/account-kit/provider'
import { masqueradeAudit } from '@kevinjohn/adonisjs-masquerade/http'
import { NativeAdapter } from '@kevinjohn/adonisjs-masquerade/native'
import { readAuthStrategy } from '#services/auth_strategy'
import { nativeAdapter } from '#config/masquerade'

/** Expose a bound reader on HttpContext so controllers destructure without passing ctx whole. */
HttpContext.getter('masqueradeAuditFields', function (this: HttpContext) {
  return () => masqueradeAudit.fields(this)
})

declare module '@adonisjs/core/http' {
  export interface HttpContext {
    masqueradeAuditFields: () => ReturnType<typeof masqueradeAudit.fields>
  }
}

export default class MasqueradeNativeProvider {
  constructor(private app: ApplicationService) {}

  register(): void {
    this.app.container.bindValue(NativeAdapter, nativeAdapter)
  }

  /** Validate the Account Kit bearer adapter when the API mounts Masquerade controls. */
  async ready(): Promise<void> {
    if (readAuthStrategy() === 'access_tokens') {
      await new AccountKitMasqueradeProvider(this.app).ready()
    }
  }
}
