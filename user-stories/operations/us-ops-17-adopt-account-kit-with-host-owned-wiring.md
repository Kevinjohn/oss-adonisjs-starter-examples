# US-OPS-17 — Adopt Account Kit with host-owned wiring

As an AdonisJS app operator, I want to wire Account Kit through my app's own guards, configuration, controllers and routes so that account behavior fits the application's existing policies and integrations.

**Status:** Operator; source-reviewed, not runtime-tested here.
**Access:** App operator with Account Kit and the selected companion packages installed, a migrated users table, and authority to change authentication, provider, middleware and route configuration.
**Entry:** Follow the existing-app adoption guide's [application-owned wiring path](../../docs/cookbook/adopt-in-existing-app.md#guided-setup-or-application-owned-wiring) after installing the package set the app needs. Do not apply guided setup over host-owned `config/account_kit.ts` or routes.
**Documentation:** [Browser sessions and API bearer tokens](../../docs/cookbook/adopt-in-existing-app.md#browser-sessions-and-api-bearer-tokens), [provider order](../../docs/cookbook/adopt-in-existing-app.md#provider-order-in-adonisrcts), [middleware order](../../docs/cookbook/adopt-in-existing-app.md#middleware-order-in-startkernelts), [application callbacks](../../docs/cookbook/adopt-in-existing-app.md#callbacks-the-application-supplies), and [package checks](../../docs/cookbook/adopt-in-existing-app.md#verify-each-package).
**Source:** [Account Kit configuration](../../apps/api/config/account_kit.ts), [API authentication guards](../../apps/api/config/auth.ts), [API public routes](../../apps/api/start/routes/public.ts), and [API controllers calling Account Kit](../../apps/api/app/controllers/session_controller.ts).
**Coverage:** [Existing-app invitation recipe test](../../apps/api/tests/recipes/invitations_existing_app.spec.ts), [API auth strategy tests](../../apps/api/tests/functional/account_signup_login.spec.ts), and [starter package checks](../../src/starter_test.ts).

## Acceptance criteria

- Keep the host app's account model, routes and policy decisions in host-owned modules. Configure Account Kit with `defineConfig`, the host's user adapter, selected features, `authentication.strategy` and named `guard`, environment-backed URL and limiter settings, and notification handling.
- Select authentication for the client that will consume it: browser apps use `accountKitSessionGuard` and a server-side session store; an API may use `tokensGuard` and access-token settings. A bearer-token configuration does not create browser session/CSRF behavior. A successful authentication setup does not itself protect arbitrary host routes.
- Keep callback responsibilities in the host: `authentication.canAccess` decides whether an account may sign in; `notify` delivers account messages; `authorize` supplies host policy for invitation management and `onInvitationAccepted` applies host membership or role changes in the acceptance transaction without rerunning the inviter’s original permission check; deletion, credential-change and export callbacks handle the host state they own. Access Control callbacks apply when the host selects that package. Keep `notify`, `authentication.canAccess` and `exportAccountData` in config. The provider registry accepts only the callback keys listed in the [adoption guide](../../docs/cookbook/adopt-in-existing-app.md#callbacks-the-application-supplies).
- Register providers in dependency order and middleware in the required route stack. Add host-owned controllers and routes for the operations enabled in configuration, and apply the host's authentication, authorization, CSRF/origin and validation policy at those boundaries.
- Configure only needed companion packages. The existing-app guide covers optional Access Control, Masquerade, Confirm Action with Password, Account Admission, Lucid Soft Delete and Origin Guard wiring; each selected package retains its own providers, middleware, callbacks or checks.
- Run `node ace account-kit:doctor`, and the selected companion checks such as `node ace access-control:doctor` or `node ace masquerade:routes --verify`. Resolve configuration or route findings before using the integration. A successful check does not verify callback policy or prove a real sign-in, email delivery or credential revocation journey.

## Controls and results

- Host-owned configuration values: selected guard and strategy; enabled services; user adapter and registration mapping; URL origins and destinations; limiter secret; notification transport; and the application callbacks relevant to enabled features. Exact package types and optional callback registration are described in [Callbacks the application supplies](../../docs/cookbook/adopt-in-existing-app.md#callbacks-the-application-supplies).
- Host-owned code: account controllers and routes, route middleware, provider registrations and package configuration. Browser consumers receive server-managed session credentials; API consumers receive bearer tokens according to the host's chosen response contract.
- Doctor and route-verification commands report package configuration or route review problems. Correct host wiring, then repeat applicable checks and exercise the app's own sign-in and account journeys.

## User flow

```mermaid
flowchart TD
    A["Review the app's users model, authentication and route policy"] --> B["Install Account Kit and only the needed companions"]
    B --> C["Choose browser session or API bearer integration"]
    C --> D["Wire host config, callbacks, providers, middleware, controllers and routes"]
    D --> E{"Package and route checks pass?"}
    E -->|No| F["Read findings; correct host-owned wiring"]
    F --> D
    E -->|Yes| G["Exercise the app's sign-in and enabled account journeys"]
    G --> H{"Host policies and integrations work?"}
    H -->|No| F
    H -->|Yes| I["Use Account Kit through the app's reviewed routes"]
```

## Code flow

Scope: the examples show distinct browser-session and API-bearer paths. The API app can switch strategies for its tests; the browser apps keep their own named session guard and controllers.

```mermaid
flowchart TD
    A["Host chooses its client integration"] --> B["Browser config/auth.ts defines accountKitSessionGuard and sessionUserProvider"]
    B --> C["Browser config/account_kit.ts selects strategy session and guard web"]
    C --> B1["Browser provider order and session, Shield and auth middleware"]
    B1 --> D["Browser routes mount SessionController.store"]
    D --> E["kit.authentication.login uses auth.use('web').forRequest()"]
    E --> F["Host returns a session response"]
    A --> G["API config/auth.ts defines tokensGuard and accessTokenUserProvider"]
    G --> H["API config/account_kit.ts selects access_tokens and guard api"]
    H --> I["adonisrc.ts and start/kernel.ts register providers and middleware"]
    I --> J["API start/routes/public.ts mounts AccessTokensController.store"]
    J --> K["accountKit.authentication.login uses accessTokenGuard()"]
    K --> L["Host returns a bearer-token response"]
    F --> M["Package checks and host journeys verify separate guarantees"]
    L --> M
```

**Code references:** [API Account Kit config](../../apps/api/config/account_kit.ts) (`defineConfig`, `createLucidAdapter`, host callbacks), [API auth config](../../apps/api/config/auth.ts) (`tokensGuard`, `accessTokenUserProvider`), [API provider order](../../apps/api/adonisrc.ts), [API middleware order](../../apps/api/start/kernel.ts), [API public routes](../../apps/api/start/routes/public.ts), [API bearer controller](../../apps/api/app/controllers/access_tokens_controller.ts), [browser Account Kit config](../../apps/inertia-react/config/account_kit.ts), [browser auth config](../../apps/inertia-react/config/auth.ts) (`accountKitSessionGuard`), [browser routes](../../apps/inertia-react/start/routes/public.ts), [browser session controller](../../apps/inertia-react/app/controllers/session_controller.ts), [starter routes](../../starters/inertia-react/start/routes/public.ts), [starter browser controller](../../starters/inertia-react/app/controllers/session_controller.ts), [existing-app recipe](../../apps/api/tests/recipes/invitations_existing_app.spec.ts), and [adoption guide](../../docs/cookbook/adopt-in-existing-app.md).
