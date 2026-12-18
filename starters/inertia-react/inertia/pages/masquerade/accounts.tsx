import { useEffect, useState } from 'react'
import { Form, Link } from '@adonisjs/inertia/react'
import { WhenMounted, useProp } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import type { MasqueradeStatus } from '#middleware/inertia_middleware'

/** Renders the operator's masquerade status and the forms that start and stop it. */
export default function MasqueradeAccounts({
  operatorEmail,
  canMasquerade,
  mode,
  accounts,
  targetEmail,
  expired: initiallyExpired,
  outcome,
}: {
  operatorEmail: string
  canMasquerade: boolean
  mode: MasqueradeStatus
  accounts: { id: number; email: string }[]
  targetEmail: string | null
  expired: boolean
  outcome: { type: 'success' | 'error'; message: string } | null
}) {
  const [expired, setExpired] = useState(initiallyExpired)
  const { loading: refreshingMode } = useProp<MasqueradeStatus>('mode')
  useEffect(() => {
    if (!mode.isMasquerading) return
    const update = () => setExpired(Date.parse(mode.expiresAt) <= Date.now())
    update()
    const timer = window.setTimeout(update, Math.max(0, Date.parse(mode.expiresAt) - Date.now()))
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [mode])
  return (
    <Page title="Masquerade">
      <p>
        Signed in as <strong>{operatorEmail}</strong>.
      </p>
      {outcome && <p role={outcome.type === 'error' ? 'alert' : 'status'}>{outcome.message}</p>}

      {mode.isMasquerading ? (
        <>
          {expired ? (
            <>
              <p role="status">
                The persisted masquerade mode has expired. Refresh status or stop it.
              </p>
              <p>
                <Link
                  route="masquerade_accounts.index"
                  only={['mode', 'expired', 'accounts', 'targetEmail', 'outcome']}
                  aria-busy={refreshingMode || undefined}
                >
                  {refreshingMode ? 'Refreshing status…' : 'Refresh status'}
                </Link>
              </p>
            </>
          ) : (
            <>
              <p>
                You are acting as <strong>{targetEmail ?? `account ${mode.targetId}`}</strong> (
                {mode.access === 'edit' ? 'can edit' : 'view only'}) until{' '}
                <time dateTime={mode.expiresAt}>
                  <WhenMounted fallback={mode.expiresAt}>
                    {() => new Date(mode.expiresAt).toLocaleString()}
                  </WhenMounted>
                </time>
                .
              </p>
              <p>
                <Link route="dashboard">Open their dashboard</Link>
              </p>
            </>
          )}
          <Form route="masquerade_form.destroy">
            {({ processing }) => (
              <>
                <input type="hidden" name="_masqueradeContext" value={mode.contextToken} />
                <button type="submit" className="btn btn--primary" disabled={processing}>
                  Stop masquerade
                </button>
              </>
            )}
          </Form>
        </>
      ) : !canMasquerade ? (
        <p>Your account is not a masquerade operator.</p>
      ) : accounts.length === 0 ? (
        <p>There are no other accounts yet.</p>
      ) : (
        <>
          <p>Showing up to 50 accounts, ordered by email.</p>
          <ul>
            {accounts.map((account) => (
              <li key={account.id}>
                <Form route="masquerade_form.store">
                  {({ processing }) => (
                    <>
                      <input type="hidden" name="_masqueradeContext" value={mode.contextToken} />
                      <input type="hidden" name="targetId" value={account.id} />
                      <span>{account.email}</span>{' '}
                      <label>
                        Access{' '}
                        <select name="access" defaultValue="view">
                          <option value="view">View only</option>
                          <option value="edit">Can edit</option>
                        </select>
                      </label>{' '}
                      <button
                        type="submit"
                        className="btn btn--primary btn--sm"
                        disabled={processing}
                      >
                        Act as {account.email}
                      </button>
                    </>
                  )}
                </Form>
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  )
}

MasqueradeAccounts.layout = [AppLayout]
