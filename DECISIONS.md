# Decisions

## AdonisJS framework departures

1. **TST-15 — Exercise the configured database session store in Hypermedia.** The Hypermedia example
   does not set `SESSION_DRIVER=memory` in `.env.test`. It is a runnable session-store example, and
   its tests exercise the store used by the application, including persisted session revocation and
   rejection of copied cookies. Hypermedia's
   [session configuration](apps/hypermedia/config/session.ts) accepts only the database store:
   Account Kit requires a verified, revocable server-side store for managed sessions, and its
   [environment validation](apps/hypermedia/start/env.ts) permits only `database`. Changing just
   the test environment would select an unavailable store; adding a different store would stop
   testing the documented configuration. Tests authenticate through the real routes where session
   persistence is part of the contract, rather than relying on `loginAs` or `withSession` to create
   that state. Keep these tests against the configured database store and use memory only in
   examples whose session contract supports it.

2. **LAY-2 — Keep the starter's development mailbox in `config/`.** In
   [`starters/inertia-react`](starters/inertia-react), `config/development_mailbox.ts` holds the
   development notification writer that `config/account_kit.ts` passes to Account Kit as `notify`.
   Moving it to `app/services` would make `config/account_kit.ts` import application code, which
   CFG-4 forbids, and Account Kit reads `notify` from its config file. The file refuses to run in
   production. The starter's [getting-started guide](starters/inertia-react/docs/getting-started.md)
   tells adopters to replace it with an email transport before deploying.

3. **SEC-1 — Keep Masquerade's scaffolded limiters as generated.** In
   [`starters/inertia-react`](starters/inertia-react), `start/masquerade_limiter.ts` keeps the
   shape `node ace configure @kevinjohn/adonisjs-masquerade` writes: the named `masquerade_start`
   and `masquerade_stop` throttles live in their own file beside the Masquerade routes.
   Keeping the generated file lets an adopter compare it with a fresh
   configure run and take later stub changes.

4. **VAL-4 and VAL-5 — Keep Masquerade's request negotiation ahead of form validation.** In
   [`starters/inertia-react`](starters/inertia-react), `app/controllers/masquerade_form_controller.ts`
   extends Masquerade's `MasqueradeController`. The start and stop routes read the `Accept` header
   to hand JSON requests to the package's actions, which validate them. The starter applies its
   own validator to HTML forms. Validating the form first would reject the package's JSON requests.

5. **AUT-2 — Account Kit checks sign-in credentials.** In
   [`starters/inertia-react`](starters/inertia-react), `SessionController.store` signs in through
   `kit.authentication.login`, so Account Kit applies its sign-in throttles and registers the
   managed session. The `User` model composes `withAuthFinder`; calling `User.verifyCredentials`
   in the controller would bypass Account Kit's sign-in.

6. **RTE-8 — Keep proof verification behind route middleware.** The proof routes of the starter
   and of the Hypermedia, Inertia React and Inertia Vue examples leave token shape checks to their
   validators and Account Kit. A router matcher would reject malformed tokens before the account
   blocker and the proof recovery response could run.

   The example apps also leave account, invitation, identity, provider and team parameters
   unconstrained. The API answers a non-numeric account, invitation or identity ID with a coded 422,
   and counts an unknown provider against the sign-in budget. A malformed team ID gets Access
   Control's 403. A router matcher would replace all three with a plain 404. The deleted-account
   restore routes have no such check, so their `:id` must be a number.

7. **TST-10 — Run `db:backup` in a child process during the API lifecycle marathon test.** In
   `apps/api/tests/functional/api_lifecycle_marathon.spec.ts`, `db:backup` (`create`, `verify`,
   `restore-prepare`) runs in a child process with `SQLITE_BACKUP_DIRECTORY` pointing at a
   temporary scratch directory rather than through `ace.create()`. The command writes to the
   backup directory read from configuration when the application starts, and the package's test
   fake cannot change that directory without faking `create` itself. Other Ace commands in the
   test that need no boot-time environment override (`admission:grant-invitation`) run in-process
   with `ace.create()`.

8. **TST-10 — Verify PostgreSQL database isolation in a fresh Ace process.** The PostgreSQL
   safety test runs `migration:status` to verify that Ace rejects a shared development and
   test database before it connects. `ace.create()` reuses the already booted application
   and cannot exercise fresh startup configuration.
