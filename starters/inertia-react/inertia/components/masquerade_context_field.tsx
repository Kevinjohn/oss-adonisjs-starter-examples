import { useProp } from '@inertiajs/react'
import type { MasqueradeStatus } from '#middleware/inertia_middleware'

/**
 * The Masquerade context token this page was rendered with, for a form that writes through the
 * effective guard. Masquerade refuses that write without a token (428) or with one from another
 * mode (409); the page is reloaded rather than the old write replayed with a newer token.
 */
export default function MasqueradeContextField() {
  const { value: masquerade } = useProp<MasqueradeStatus>('masquerade')
  if (!masquerade) return null
  return <input type="hidden" name="_masqueradeContext" value={masquerade.contextToken} />
}
