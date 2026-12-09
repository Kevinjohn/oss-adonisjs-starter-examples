# US-OPS-18 — Prepare a scaffold for production

As an app operator, I want to configure a generated Inertia React app for production so that account mail is delivered and records survive deployments.

**Status:** Operator. Production hosting and delivery are configured by the host.
**Access:** Operator with the generated app and control of its mail transport, database, environment, request logs and scheduled jobs.
**Entry:** Follow **Before you deploy** in the generated app's `docs/getting-started.md`.
**Documentation:** [Starter deployment prerequisites](../../starters/inertia-react/docs/getting-started.md#before-you-deploy), [host-owned notifications](../../docs/cookbook/adopt-in-existing-app.md#callbacks-the-application-supplies).
**Source:** [Account Kit config](../../starters/inertia-react/config/account_kit.ts), [public origin](../../starters/inertia-react/config/public_origin.ts), [session configuration](../../starters/inertia-react/config/session.ts), [SQLite configuration](../../starters/inertia-react/config/database.ts).
**Coverage:** [Public origin on application boot](../../starters/inertia-react/tests/functional/public_origin.spec.ts).

## Acceptance criteria

- Replace the local preview writer with a real email transport using `createMailNotifications`. The preview writer throws when the app loads it in production. Test account link delivery through the host's mailer before accepting users.
- Set `APP_URL` to the public HTTPS origin before boot. Keep `SESSION_DRIVER=database` with a persistent database. Change the SQLite path in `config/database.ts` before the first production migration. The starter's default `tmp/db.sqlite3` would resolve inside the compiled application and be lost when a subsequent build replaces that directory.
- Apply migrations to the selected persistent database. Configure proxy, CDN and hosting logs to redact path tokens on the four proof routes listed in the guide. Schedule `node ace masquerade:prune` and configure audit retention separately. The starter sets `retention: 'host-managed'`, which leaves its audit events in the database.
- Build with `pnpm build`. Start the configured compiled application with `pnpm start` from the generated build directory after preparing its environment and production dependencies. If boot rejects the mail or origin settings, correct that prerequisite before exposing the app.

## User flow

```mermaid
flowchart TD
    A["Open Before you deploy in the generated app"] --> B["Set the HTTPS origin, persistent database and real mail transport"]
    B --> C["Apply migrations, set up proof log redaction and schedule maintenance"]
    C --> D["Build and start the configured application"]
    D --> E{"Does the app start with the production configuration?"}
    E -->|No| F["Correct the reported settings before serving users"]
    F --> B
    E -->|Yes| G["Verify delivery and operate the app on the host"]
```

## Code flow

Scope: Host configuration, build, and the compiled server's configuration boundary. Mail delivery, scheduling and logging infrastructure belong to the adopter.

```mermaid
flowchart TD
    A["Host supplies transport, APP_URL, database path and SESSION_DRIVER"] --> B["package.json build runs node ace build"]
    B --> C["package.json start runs node bin/server.js in the build"]
    C --> D{"Do the environment and app configuration load?"}
    D -->|Rejected origin or retained preview writer| E["resolvePublicOrigin or createDevelopmentNotifications rejects startup"]
    D -->|Accepted| F["Account Kit uses host notify, and Lucid and session config use the persistent connection"]
    F --> G["Host schedules masquerade:prune and applies its audit retention policy"]
```

**Code references:** [Deployment guide](../../starters/inertia-react/docs/getting-started.md#before-you-deploy), [package scripts](../../starters/inertia-react/package.json), [server entry](../../starters/inertia-react/bin/server.ts), [environment validation](../../starters/inertia-react/start/env.ts), [public origin](../../starters/inertia-react/config/public_origin.ts), [production mailbox refusal](../../starters/inertia-react/config/development_mailbox.ts), [session config](../../starters/inertia-react/config/session.ts), [Masquerade retention](../../starters/inertia-react/config/masquerade.ts).
