import { usePage } from '@inertiajs/react'

/**
 * The Masquerade context token this page was rendered with, for a form that writes through the
 * effective guard. Masquerade refuses that write without a token (428) or with one from another
 * mode (409); the page is reloaded rather than the old write replayed with a newer token.
 */
export default function MasqueradeContextField() {
  const { masquerade } = usePage().props as { masquerade?: { contextToken: string } }
  if (!masquerade) return null
  return <input type="hidden" name="_masqueradeContext" value={masquerade.contextToken} />
}
