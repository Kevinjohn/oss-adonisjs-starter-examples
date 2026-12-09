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
   production, and the starter's README tells adopters to replace it with an email transport
   before deploying.

3. **SEC-1 and RTE-3 — Keep Masquerade's scaffolded routes and limiters as generated.** In
   [`starters/inertia-react`](starters/inertia-react), `start/masquerade_routes.ts` and
   `start/masquerade_limiter.ts` keep the shape `node ace configure @kevinjohn/adonisjs-masquerade`
   writes: the named `masquerade_start` and `masquerade_stop` throttles live beside the routes, and
   the form routes are named `masquerade.status`, `masquerade.start` and `masquerade.stop`.
   Keeping the generated files lets an adopter compare them with a fresh configure run and take
   later stub changes.
