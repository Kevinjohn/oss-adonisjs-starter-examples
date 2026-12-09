import { router } from '@inertiajs/react'

const visitedKey = 'masquerade-identity-page-visited'

/** Revalidates restored pages at their current URL before showing them. */
export function installMasqueradeHistoryRecovery() {
  let current = new URL(window.location.href)
  router.on('navigate', () => {
    current = new URL(window.location.href)
    if (/^\/(dashboard|account|settings|masquerade|teams|admin)(\/|$)/.test(current.pathname)) {
      sessionStorage.setItem(visitedKey, 'true')
    }
  })
  const recover = () => {
    if (sessionStorage.getItem(visitedKey) !== 'true') return
    document.documentElement.dataset.identityPending = 'true'
    window.location.reload()
  }
  window.addEventListener('popstate', () => {
    const next = new URL(window.location.href)
    const onlyHashChanged =
      current.pathname === next.pathname &&
      current.search === next.search &&
      current.hash !== next.hash
    current = next
    if (!onlyHashChanged) recover()
  })
  window.addEventListener('hashchange', () => {
    current = new URL(window.location.href)
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) recover()
  })
}
