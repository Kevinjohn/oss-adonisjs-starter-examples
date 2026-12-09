const origin = process.env.APP_URL!

/**
 * A cookie-keeping client that sends what Inertia's router sends: the Inertia headers, JSON form
 * bodies and the XSRF token from Shield's cookie. Redirects are not followed.
 */
export class InertiaSession {
  #cookies = new Map<string, string>()
  #version: string | undefined

  async request(path: string, body?: Record<string, unknown>, method = body ? 'POST' : 'GET') {
    const headers = new Headers({
      'accept': 'text/html, application/xhtml+xml',
      'cookie': [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      'x-inertia': 'true',
    })
    if (this.#version) headers.set('x-inertia-version', this.#version)
    if (body) {
      headers.set('content-type', 'application/json')
      headers.set('x-xsrf-token', decodeURIComponent(this.#cookies.get('XSRF-TOKEN') ?? ''))
    }
    const response = await fetch(new URL(path, origin), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    })
    for (const cookie of response.headers.getSetCookie()) {
      const [name, value] = cookie.split(';')[0].split('=', 2)
      if (name) this.#cookies.set(name, value ?? '')
    }
    return response
  }

  /** Reads an Inertia page object: its props, flash messages and asset version. */
  async readPage<Props>(path: string) {
    let response = await this.request(path)
    // A missing or stale asset version answers 409 with the current one, as for a real client.
    if (response.status === 409) {
      this.#version = response.headers.get('x-inertia-version') ?? undefined
      response = await this.request(path)
    }
    if (response.status !== 200) throw new Error(`${path} answered ${response.status}`)
    // Sound because a 200 answer to an Inertia request is always a page object.
    const page = (await response.json()) as {
      version: string
      props: Props
      flash?: Record<string, unknown>
    }
    this.#version = page.version
    return page
  }

  /** Reads the props of an Inertia page. */
  async readProps<Props>(path: string) {
    const page = await this.readPage<Props>(path)
    return page.props
  }

  /** Signs in and returns the sign-in response, or throws unless it redirects to the dashboard. */
  async login(email: string, password: string) {
    await this.readProps('/login')
    const response = await this.request('/login', { email, password })
    // A refused login also answers 302, back to the form; only the dashboard means signed in.
    if (!response.headers.get('location')?.endsWith('/dashboard'))
      throw new Error(`Login for ${email} did not sign in`)
    return response
  }
}
