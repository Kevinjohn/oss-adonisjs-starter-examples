/* global root, state, host, window, URLSearchParams */
const countdown = root.querySelector('[data-masquerade-countdown]')
if (countdown && state.expiresAt) {
  const expiresMs = Date.parse(state.expiresAt)
  if (!Number.isNaN(expiresMs)) {
    const update = () => {
      const remaining = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000))
      if (remaining === 0) {
        countdown.textContent = 'EXPIRED'
        return false
      }
      const minutes = Math.floor(remaining / 60)
      const seconds = String(remaining % 60).padStart(2, '0')
      countdown.textContent = 'in ' + minutes + 'm ' + seconds + 's'
      return true
    }
    if (update()) {
      const timer = window.setInterval(() => {
        if (!host.isConnected || !update()) window.clearInterval(timer)
      }, 1000)
    }
  }
}

const form = root.querySelector('[data-masquerade-stop]')
const feedback = root.querySelector('[data-masquerade-feedback]')
if (form && state.stopUrl) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const button = form.querySelector('button[type="submit"]')
    if (button) button.disabled = true
    try {
      const headers = {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
        'X-Masquerade-Context': state.contextToken,
      }
      if (state.csrfToken) headers['X-CSRF-TOKEN'] = state.csrfToken
      const body = new URLSearchParams({ _masqueradeContext: state.contextToken })
      if (state.csrfToken) body.set('_csrf', state.csrfToken)
      const response = await window.fetch(state.stopUrl, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual',
        headers,
        body: body.toString(),
      })
      if (response.ok) {
        const payload = await response.json()
        if (payload && payload.isMasquerading === false) {
          window.location.assign(state.redirectAfterStop || window.location.pathname)
          return
        }
      }
      if (feedback) feedback.textContent = 'Could not exit support view — reload to check status.'
    } catch {
      if (feedback) feedback.textContent = 'Could not exit support view — try again.'
    } finally {
      if (button) button.disabled = false
    }
  })
}
