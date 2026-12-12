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
  validates the public origin used in account links and checks browser write requests alongside
  Shield's CSRF protection.

## Create an app

Pick a release tag of
[Starter Examples](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/releases) and run:

```sh
pnpm create adonisjs@latest my-app -K=github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#vX.Y.Z
cd my-app
pnpm dev
```

`create-adonisjs` installs the packages, copies `.env.example` to `.env`, generates `APP_KEY` and
runs the migrations. Each release tag pins the `@kevinjohn/*` package versions it was tested
with; `create-adonisjs` resolves the other packages afresh, without a lockfile.

## Run, check and deploy

[docs/getting-started.md](docs/getting-started.md) covers the development mailbox, operators,
checks, tests and the deploy checklist. `create-adonisjs` removes this README from a new app but
keeps that page.

## Add more

The [Starter Examples cookbook](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/README.md)
covers the optional packages, such as audit logging, request deduplication, checked columns and SQLite backups,
and the [adoption guide](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/adopt-in-existing-app.md)
explains the provider and middleware order this app uses.
