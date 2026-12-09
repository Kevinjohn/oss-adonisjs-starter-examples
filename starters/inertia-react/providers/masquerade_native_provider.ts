import type { ApplicationService } from '@adonisjs/core/types'
import { NativeAdapter } from '@kevinjohn/adonisjs-masquerade/native'
import { nativeAdapter } from '#config/masquerade'

export default class MasqueradeNativeProvider {
  constructor(private app: ApplicationService) {}

  register(): void {
    this.app.container.bindValue(NativeAdapter, nativeAdapter)
  }
}
