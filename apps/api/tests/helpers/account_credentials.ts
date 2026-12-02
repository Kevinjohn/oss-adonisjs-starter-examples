import type { ApiClient, ApiRequest } from '@japa/api-client'
import { notifications } from '#services/account_kit_notifications'
import { cookies } from '#tests/helpers/cookies'
import { tokenFrom } from '#tests/helpers/link_tokens'
import { responseBody } from '#tests/helpers/response_body'
import { isSessionStrategy } from '#tests/helpers/strategy'

type Credential = { bearer: string } | { cookie: string; csrf: string }
type StrategyRoute = 'auth.session.csrf' | 'auth.session.store' | 'auth.access_tokens.store'

/** The generated registry includes only the routes for the strategy used during codegen. */
function visitStrategyRoute(client: ApiClient, name: StrategyRoute) {
  return (client.visit as unknown as (route: StrategyRoute) => ApiRequest)(name)
}

export function authenticate(request: ApiRequest, credential: Credential) {
  return 'bearer' in credential
    ? request.bearerToken(credential.bearer)
    : request.header('cookie', credential.cookie).header('x-csrf-token', credential.csrf)
}

async function csrf(client: ApiClient, cookie = '') {
  const response = await visitStrategyRoute(client, 'auth.session.csrf').header('cookie', cookie)
  response.assertStatus(200)
  return {
    cookie: cookies(response) || cookie,
    csrf: responseBody<{ csrfToken: string }>(response).csrfToken,
  }
}

export async function loginRequest(client: ApiClient, email: string, password: string) {
  const request = visitStrategyRoute(
    client,
    isSessionStrategy ? 'auth.session.store' : 'auth.access_tokens.store'
  ).json({ email, password })
  return isSessionStrategy ? authenticate(request, await csrf(client)) : request
}

export async function signIn(
  client: ApiClient,
  email: string,
  password: string
): Promise<Credential> {
  const login = await loginRequest(client, email, password)
  login.assertStatus(200)
  return isSessionStrategy
    ? csrf(client, cookies(login))
    : { bearer: responseBody<{ data: { token: string } }>(login).data.token }
}

export async function resetSessionPassword(client: ApiClient, email: string, password: string) {
  notifications.reset()
  const credential = await csrf(client)
  const requested = await authenticate(
    client.visit('auth.password_resets.request'),
    credential
  ).json({
    email,
  })
  requested.assertStatus(202)
  const notice = notifications.events.find(
    (event) => event.kind === 'recovery' && event.recipient === email
  )
  if (!notice) throw new Error('Missing password-reset notice')
  const token = tokenFrom(notice.value)
  const reset = await authenticate(
    client.visit('auth.password_resets.complete', { token }),
    credential
  ).json({ password, passwordConfirmation: password })
  reset.assertStatus(202)
}
