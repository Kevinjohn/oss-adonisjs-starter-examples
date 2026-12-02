import type { ApplicationService } from '@adonisjs/core/types'
import type { InstanceOwnershipService } from '#services/instance_ownership_service'

/** Registers the instance-owner policy for the configured deletion callback. */
export default class AccountDeletionProvider {
  constructor(protected app: ApplicationService) {}

  register() {
    this.app.container.singleton('instance_ownership', async () => {
      const { InstanceOwnershipService } = await import('#services/instance_ownership_service')
      return new InstanceOwnershipService()
    })
  }
}

declare module '@adonisjs/core/types' {
  interface ContainerBindings {
    instance_ownership: InstanceOwnershipService
  }
}
