# Validate the public origin

Set `APP_URL` to the bare origin users visit, such as `https://app.example.com`, without a trailing slash or path. Each app validates this setting with Origin Guard before using it for account links. In production, a public HTTP origin stops application boot. Local development can use `http://localhost:3333`.

[The origin configuration](../../apps/api/config/public_origin.ts) feeds both [Account Kit links](../../apps/api/config/account_kit.ts) and [social sign-in callbacks](../../apps/api/config/ally.ts) in the API app. The same configuration feeds the browser apps' account links. The [boot test](../../apps/api/tests/functional/public_origin.spec.ts) exercises the production setting in a separate process.

The three browser examples and the Inertia React starter use Origin Guard to check write requests
when a client sends `Origin` or `Sec-Fetch-Site`. Shield runs first and still requires a valid CSRF
token. A request with a valid token and a foreign origin receives a 403 before the controller runs.
Use the same origin for the browser entry point and `APP_URL`. See the
[example middleware](../../apps/inertia-react/app/middleware/browser_write_origin_middleware.ts)
and [starter middleware](../../starters/inertia-react/app/middleware/browser_write_origin_middleware.ts).

The check is the `browserWriteOrigin` named middleware. Each routes file attaches it once, on the
outer group that holds its routes, so it runs before their own middleware, as in the
[starter's team routes](../../starters/inertia-react/start/routes/teams.ts).
A [route test](../../starters/inertia-react/tests/functional/browser_write_origin.spec.ts) fails
when a write route leaves it out.

Native proof forms use `Referrer-Policy: no-referrer`. Their routes use
`middleware.browserWriteOrigin({ proofForm: true })`, so a valid CSRF token and the browser's
`Sec-Fetch-Site: same-origin` allow a same-origin POST whose `Origin` is `null`.
