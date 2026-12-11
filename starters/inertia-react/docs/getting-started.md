# Getting started

This app was created from the Account Kit Inertia React starter. `create-adonisjs` removes the
starter's README, so this page keeps what you need to run, check and deploy it.

## Set up a clone

`create-adonisjs` prepared the first copy. In a fresh clone of your app, run:

```sh
pnpm install
cp .env.example .env
node ace generate:key
node ace migration:run
pnpm dev
```

## Develop

Account emails are written to `tmp/mailbox/`, readable only by you. Open the newest message to use
its verification, password-reset or invitation link. The mailbox refuses to start in production.

To let an account act as other accounts, add its email to `MASQUERADE_OPERATOR_EMAILS` in `.env`
(comma-separated), confirm that address, then open `/masquerade/accounts` while signed in as that
account.

The deleted-accounts page at `/admin/deleted-users` requires a confirmed address and the
`is_soft_delete_admin` flag. Set the flag in the database for accounts that should restore deleted
ones. Operators must stop masquerading before opening the page, and soft-delete admins are
excluded from the masquerade chooser.

## Check the wiring

```sh
node ace account-kit:doctor
node ace access-control:doctor
pnpm verify:routes
```

`pnpm verify:routes` runs `node ace masquerade:routes --verify` with the routes reviewed to stay
outside the masquerade-aware guard, listed in `bin/verify_routes.ts`. A new route outside that
guard fails until you review it and add it there.

A form that writes through the masquerade-aware guard must render
`<MasqueradeContextField />` from `inertia/components/masquerade_context_field.tsx`. It sends the
context token the page was rendered with. Masquerade refuses a write without that token, or from a
page rendered before masquerade started or stopped in another tab, and the app shows a message
explaining why. A missing token returns the browser to the page; a stale one opens the dashboard,
because the page may belong to an account the current mode cannot open.

This app owns its Account Kit integration: its controllers, routes and `config/account_kit.ts`.
Do not run `node ace account-kit:setup --apply` on it; guided setup would take over those files.

Run the tests with `pnpm test`. They use `tmp/test.sqlite3`, `tmp/mailbox-test/` and port 3334,
separate from the development database, mailbox and server.

## Before you deploy

- Replace the development mailbox in `config/account_kit.ts` with an email transport built with
  Account Kit's `createMailNotifications`. The app refuses to start in production until you do.
- Move the database out of `tmp/`. `config/database.ts` keeps SQLite in `tmp/db.sqlite3`, which in
  a compiled app is `build/tmp/`: the build does not create it and the next build replaces it.
  Point the connection at a persistent path, or use another database, before the first migration.
- Set `APP_URL` to the public HTTPS origin that receives browser traffic. Account links are built
  from it, and Origin Guard checks browser writes against it.
- Keep `SESSION_DRIVER=database`. Account Kit needs a server-side session store it can revoke.
- Schedule `node ace masquerade:prune` to expire old masquerade modes. The starter uses
  `retention: 'host-managed'`, so that command leaves audit events in the database. Set and
  apply an audit retention policy before using Masquerade in production.
- Proof links carry a one-time token in the URL path. Configure reverse-proxy, CDN and hosting
  access logs to redact the token segment on `/reset-password/:token`, `/verify-email/:token`,
  `/confirm-email/:token` and `/invitation/:token`.
