# Account Kit Inertia React starter

An AdonisJS 7 Inertia React application with accounts, teams, masquerade and password
confirmation already wired together:

- [Account Kit](https://github.com/Kevinjohn/oss-adonisjs-account-kit): sign-up, sign-in, email
  verification, password reset, email change, invitations and account deletion.
- [Access Control](https://github.com/Kevinjohn/oss-adonisjs-access-control): teams with owner, admin,
  editor and viewer roles, and team invitations.
- [Masquerade](https://github.com/Kevinjohn/oss-adonisjs-masquerade): operators view, or edit, as
  another account.
- [Confirm Action with Password](https://github.com/Kevinjohn/oss-adonisjs-confirm-action-with-password):
  registered and ready for the operations you choose to confirm.
- [Lucid Soft Delete](https://github.com/Kevinjohn/oss-adonisjs-lucid-soft-delete) keeps deleted
  accounts restorable, and [Origin Guard](https://github.com/Kevinjohn/oss-adonisjs-origin-guard)
  checks the public origin used in account links.

## Create an app

Pick a release tag of
[Starter Examples](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/releases) and run:

```sh
pnpm create adonisjs@latest my-app -- -K=github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#vX.Y.Z
cd my-app
pnpm dev
```

`create-adonisjs` installs the packages, copies `.env.example` to `.env`, generates `APP_KEY` and
runs the migrations. Each release tag pins the `@kevinjohn/*` package versions it was tested
with; `create-adonisjs` resolves the other packages afresh, without a lockfile.

## Develop

Account emails are written to `tmp/mailbox/`, readable only by you. Open the newest message to use
its verification, password-reset or invitation link. The mailbox refuses to start in production.

To let an account act as other accounts, add its email to `MASQUERADE_OPERATOR_EMAILS` in `.env`
(comma-separated), then open `/masquerade/accounts` while signed in as that account.

## Check the wiring

```sh
node ace account-kit:doctor
node ace access-control:doctor
pnpm verify:routes
```

`pnpm verify:routes` runs `node ace masquerade:routes --verify` with the routes reviewed to stay
outside the masquerade-aware guard, listed in `bin/verify_routes.ts`. A new route outside that
guard fails until you review it and add it there.

This app owns its Account Kit integration: its controllers, routes and `config/account_kit.ts`.
Do not run `node ace account-kit:setup --apply` on it; guided setup would take over those files.

Run the tests with `pnpm test`. They use `tmp/test.sqlite3`, separate from the development database.

## Before you deploy

- Replace the development mailbox in `config/account_kit.ts` with an email transport built with
  Account Kit's `createMailNotifications`. The app refuses to start in production until you do.
- Set `APP_URL` to the public HTTPS origin. Account links are built from it.
- Keep `SESSION_DRIVER=database`. Account Kit needs a server-side session store it can revoke.
- Proof links carry a one-time token in the URL path. Configure reverse-proxy, CDN and hosting
  access logs to redact the token segment on `/reset-password/:token`, `/verify-email/:token`,
  `/confirm-email/:token` and `/invitation/:token`.

## Add more

The [Starter Examples cookbook](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/README.md)
covers the optional packages, such as request deduplication, checked columns and SQLite backups,
and the [adoption guide](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/adopt-in-existing-app.md)
explains the provider and middleware order this app uses.
