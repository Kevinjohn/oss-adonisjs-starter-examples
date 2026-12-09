import type { ApplicationService } from '@adonisjs/core/types'
import { NativeAdapter } from '@kevinjohn/adonisjs-masquerade/native'
import { nativeAdapter } from '#config/masquerade'

/** Binds the Account Kit authority from `config/masquerade.ts` as Masquerade's native adapter. */
export default class MasqueradeNativeProvider {
  constructor(protected app: ApplicationService) {}

  register(): void {
    this.app.container.bindValue(NativeAdapter, nativeAdapter)
  }
}
