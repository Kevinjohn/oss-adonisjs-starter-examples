import { mock } from 'node:test'
import { test } from '@japa/runner'
import { InertiaSession } from '#tests/helpers/inertia_session'

test('preserves cookie values, sends a token on bodyless writes and forgets cleared cookies', async ({
  assert,
  cleanup,
}) => {
  const headersByRequest: Headers[] = []
  const fetchMock = mock.method(
    globalThis,
    'fetch',
    async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      headersByRequest.push(new Headers(init?.headers))
      const headers = new Headers()
      if (headersByRequest.length === 1) {
        headers.append('set-cookie', 'session=opaque==; Path=/')
        headers.append('set-cookie', 'secondary=another; Path=/')
        headers.append('set-cookie', 'XSRF-TOKEN=csrf%3D%3D; Path=/')
      } else if (headersByRequest.length === 2) {
        headers.append('set-cookie', 'session=discarded; Max-Age=0; Path=/')
        headers.append('set-cookie', 'secondary=; Path=/')
      }
      return new Response(null, { headers })
    }
  )
  cleanup(() => fetchMock.mock.restore())

  const browser = new InertiaSession()
  await browser.request('/dashboard')
  await browser.request('/logout', undefined, 'POST')
  await browser.request('/login', undefined, 'HEAD')

  assert.include(headersByRequest[1].get('cookie') ?? '', 'session=opaque==')
  assert.equal(headersByRequest[1].get('x-xsrf-token'), 'csrf==')
  assert.equal(headersByRequest[2].get('cookie'), 'XSRF-TOKEN=csrf%3D%3D')
  assert.isFalse(headersByRequest[2].has('x-xsrf-token'))
})
