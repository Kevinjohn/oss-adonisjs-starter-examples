/* global root, state, host, window, URL, URLSearchParams, AbortController */
const countdown = root.querySelector('[data-masquerade-countdown]')
if (countdown && state.expiresAt) {
  const expiresMs = Date.parse(state.expiresAt)
  if (!Number.isNaN(expiresMs)) {
    const update = () => {
      const remaining = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000))
      if (remaining === 0) {
        countdown.textContent = 'Expired'
        return false
      }
      const minutes = Math.floor(remaining / 60)
      const seconds = String(remaining % 60).padStart(2, '0')
      countdown.textContent = minutes + ':' + seconds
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
const setFeedback = (message) => {
  if (feedback) {
    feedback.textContent = message
    feedback.title = message
  }
}

if (form && state.stopUrl) {
  let pending = false
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (pending) return
    pending = true
    setFeedback('')
    const button = form.querySelector('button[type="submit"]')
    const labels = button
      ? Array.from(
          button.querySelectorAll('.masquerade-dock__exit-label, .masquerade-dock__exit-short')
        )
      : []
    const originalTexts = labels.map((el) => el.textContent || '')
    if (button) button.disabled = true
    for (const el of labels) el.textContent = 'Exiting...'

    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), 15000) : null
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
        ...(controller ? { signal: controller.signal } : {}),
      })

      const navigateFreshGet = (destination) => {
        const currentUrl = new URL(window.location.href)
        const currentNoHash = currentUrl.pathname + currentUrl.search
        if (!destination) {
          window.location.assign(currentNoHash)
          return
        }
        try {
          const targetUrl = new URL(destination, currentUrl.href)
          const targetNoHash = targetUrl.pathname + targetUrl.search
          if (
            targetUrl.hash !== '' &&
            targetUrl.origin === currentUrl.origin &&
            targetNoHash === currentNoHash
          ) {
            window.location.assign(currentNoHash)
            return
          }
          window.location.assign(targetNoHash + targetUrl.hash)
        } catch {
          window.location.assign(currentNoHash)
        }
      }

      if (response.type === 'opaqueredirect') {
        navigateFreshGet(null)
        return
      }
      if (response.ok) {
        let confirmedIdle = false
        const type = response.headers?.get?.('content-type') || ''
        const mediaType = type.split(';')[0].trim().toLowerCase()
        if (mediaType === 'application/json' || mediaType.endsWith('+json')) {
          const payload = await response.json()
          if (payload && payload.isMasquerading === false) confirmedIdle = true
        }
        if (confirmedIdle) {
          navigateFreshGet(state.redirectAfterStop || null)
          return
        }
        setFeedback('Could not confirm exit — reload to check status.')
      } else if (response.status === 409) {
        setFeedback('Session changed — reload to refresh.')
      } else if (response.status === 429) {
        setFeedback('Too many attempts — wait and retry.')
      } else if (response.status >= 500) {
        setFeedback('Could not confirm exit — reload to check status.')
      } else {
        setFeedback('Could not exit — try again.')
      }
    } catch (error) {
      if (error && error.name === 'AbortError') {
        setFeedback('Request timed out — reload to check status.')
      } else {
        setFeedback('Could not confirm exit — reload to check status.')
      }
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId)
      pending = false
      if (button) button.disabled = false
      labels.forEach((el, index) => {
        el.textContent =
          originalTexts[index] ||
          (el.classList.contains('masquerade-dock__exit-short') ? 'Exit' : 'Exit support view')
      })
    }
  })
}
