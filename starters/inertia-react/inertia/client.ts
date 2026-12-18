import { registry } from '@generated/registry'
import { createTuyau } from '@tuyau/core/client'

export type { Path, Route } from '@generated/registry'

/** Creates the typed client from the generated route registry. */
export const client = createTuyau({
  baseUrl: '/',
  registry,
})

/** Builds URLs from the typed route registry. */
export const urlFor = client.urlFor
