import { registry } from '@generated/registry'
import { createTuyau } from '@tuyau/core/client'

export type { Path, Route } from '@generated/registry'

const baseUrl = typeof window === 'undefined' ? 'http://localhost' : window.location.origin

/** Creates the typed client from the generated route registry. */
export const client = createTuyau({
  baseUrl,
  registry,
})

/** Builds URLs from the typed route registry. */
export const urlFor = client.urlFor
