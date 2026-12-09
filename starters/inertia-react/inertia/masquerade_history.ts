import { router } from '@inertiajs/react'

const visitedKey = 'masquerade-identity-page-visited'

/** Revalidates restored pages at their current URL before showing them. */
export function installMasqueradeHistoryRecovery() {
  let current = new URL(window.location.href)
  const navigationEntry = performance.getEntriesByType('navigation')[0]
  let checkInitialRestore =
    navigationEntry !== undefined &&
    'type' in navigationEntry &&
    navigationEntry.type === 'back_forward'
  router.on('navigate', (event) => {
    const { page, type } = event.detail
    const next = new URL(page.url, window.location.href)
    if (/^\/(dashboard|account|settings|masquerade|teams|admin)(\/|$)/.test(next.pathname)) {
      sessionStorage.setItem(visitedKey, 'true')
    }
    current = next
    if (checkInitialRestore) {
      checkInitialRestore = false
      if (type === 'history') recover()
    }
  })
  const recover = () => {
    if (sessionStorage.getItem(visitedKey) !== 'true') return
    if (document.documentElement.dataset.identityPending === 'true') return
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
