import { registry } from '@generated/registry'
import { createTuyau } from '@tuyau/core/client'

export type { Path, Route } from '@generated/registry'

const baseUrl = typeof window === 'undefined' ? 'http://localhost' : window.location.origin

export const client = createTuyau({
  baseUrl,
  registry,
})

export const urlFor = client.urlFor
