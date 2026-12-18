import { registry } from '@generated/registry'
import { createTuyau } from '@tuyau/core/client'

export type { Path, Route } from '@generated/registry'

export const client = createTuyau({
  baseUrl: '/',
  registry,
})

export const urlFor = client.urlFor
