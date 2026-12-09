/** Returns the `adonis-session` cookie a response sets, as a `name=value` pair, or undefined. */
export function cookie(response: Response) {
  return response.headers
    .getSetCookie()
    .find((value) => value.startsWith('adonis-session='))
    ?.split(';', 1)[0]
}

/** Requests the dashboard with the given cookie header, without following redirects. */
export function dashboard(cookieHeader: string) {
  return fetch(new URL('/dashboard', process.env.APP_URL!), {
    headers: { cookie: cookieHeader },
    redirect: 'manual',
  })
}
