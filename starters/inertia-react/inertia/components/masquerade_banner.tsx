import { Form } from '@adonisjs/inertia/react'
import { WhenMounted, useProp } from '@inertiajs/react'
import type { MasqueradeStatus } from '#middleware/inertia_middleware'

/**
 * Shown on every page while the signed-in operator acts as another account. The status comes
 * from `ShareMasqueradeStatusMiddleware`, which shares it only on effective-guard pages.
 */
export default function MasqueradeBanner() {
  const { value: masquerade } = useProp<MasqueradeStatus>('masquerade')
  if (!masquerade?.isMasquerading) return null
  return (
    <aside className="masquerade-banner" role="status" aria-live="polite">
      <p>
        You are {masquerade.access === 'edit' ? 'acting as' : 'viewing as'} account{' '}
        {masquerade.targetId}.
      </p>
      <p>Access: {masquerade.access === 'edit' ? 'Can edit' : 'View only'}.</p>
      <p>
        Fixed deadline:{' '}
        <time dateTime={masquerade.expiresAt}>
          <WhenMounted fallback={masquerade.expiresAt}>
            {() => new Date(masquerade.expiresAt).toLocaleString()}
          </WhenMounted>
        </time>
      </p>
      <Form route="masquerade_form.destroy">
        {({ processing }) => (
          <>
            <input type="hidden" name="_masqueradeContext" value={masquerade.contextToken} />
            <button type="submit" className="btn btn--secondary btn--sm" disabled={processing}>
              Stop masquerade
            </button>
          </>
        )}
      </Form>
    </aside>
  )
}
