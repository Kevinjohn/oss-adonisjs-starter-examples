import { type Data } from '@generated/data'
import { type PropsWithChildren } from 'react'
import { type JSONDataTypes } from '@adonisjs/core/types/transformers'
import type { MasqueradeStatus } from '#middleware/inertia_middleware'

type SharedPageProps = Data.SharedProps & { masquerade?: MasqueradeStatus }

/** Adds the server's shared page props to the component's own props. */
export type InertiaProps<T extends JSONDataTypes = {}> = PropsWithChildren<SharedPageProps & T>

/**
 * Bridge the shared props and flash data inferred from the Inertia
 * middleware into the Inertia client, so `usePage().props`, `usePage().flash`,
 * and layout callbacks are typed globally without passing a generic at each
 * call site.
 */
declare module '@inertiajs/core' {
  interface InertiaConfig {
    sharedPageProps: SharedPageProps
    flashDataType: Data.FlashMessages
  }
}
