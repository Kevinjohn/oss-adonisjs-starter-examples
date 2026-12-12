import { HttpContext } from '@adonisjs/core/http'
import type { ApplicationService } from '@adonisjs/core/types'
import { masqueradeAudit } from '@kevinjohn/adonisjs-masquerade/http'
import { NativeAdapter } from '@kevinjohn/adonisjs-masquerade/native'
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
}
