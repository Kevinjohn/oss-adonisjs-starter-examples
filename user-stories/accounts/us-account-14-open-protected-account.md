# US-ACCOUNT-14 — Open the protected account page

As a signed-in account owner, I want to open the protected account page so that I can access the application area reserved for confirmed accounts.

**Status:** Current in Hypermedia, Inertia React and Inertia Vue; source-reviewed, not runtime-tested here.
**Access:** Default effective session authentication, followed by the verified-account middleware’s check of the raw registered web session. During support mode Masquerade evaluates target eligibility separately.
**Entry:** `GET /account` in all three browser kits; Hypermedia offers **Open the protected account page** on its confirmed-account dashboard. React and Vue expose the route without that dashboard link.
**Documentation:** [Hypermedia protected page](../../apps/hypermedia/resources/views/pages/account.edge), [dashboard journey](us-account-12-open-account-dashboard.md).
**Source:** [Hypermedia route](../../apps/hypermedia/start/routes/account.ts), [React route](../../apps/inertia-react/start/routes/account.ts), [Vue route](../../apps/inertia-vue/start/routes/account.ts).
**Coverage:** [Hypermedia account journey](../../apps/hypermedia/tests/browser/account_journey.spec.ts), [React account journeys](../../apps/inertia-react/tests/browser/account_journeys.spec.ts), [Vue account journeys](../../apps/inertia-vue/tests/browser/account_journeys.spec.ts).

## Acceptance criteria

- No editable fields are required. Open `/account`; dashboard access alone does not establish permission for this page.
- Authentication resolves the default effective session account. A valid confirmed account sees **Protected account page** in Hypermedia or **Your account is confirmed** in React/Vue.
- The verified-account middleware calls `authentication.requireActive` with the raw web user ID, session handle and revision from `ctx.auth.use('web').current()`. It restores the effective guard before continuing. An unconfirmed account is redirected to the dashboard with email-confirmation feedback; unauthenticated requests follow the authentication response. Other authentication failures are not converted into a successful page render.
- Hypermedia offers **Back to dashboard** on the protected page. The Inertia pages display the protected content within their application layout.

## User flow

```mermaid
flowchart TD
    A["Open /account; Hypermedia also links from the confirmed dashboard"] --> B{"Authenticated account accepted?"}
    B -->|No| C["Follow sign-in or authentication refusal"]
    B -->|Yes| D{"Signed-in account email confirmed?"}
    D -->|No| E["Return to dashboard with confirmation feedback"]
    D -->|Yes| F["See the protected account page for the effective account"]
    F --> G["Hypermedia offers Back to dashboard"]
```

## Code flow

```mermaid
flowchart TD
    A["GET /account"] --> B["auth middleware uses default effective session guard"]
    B --> C["VerifiedAccountMiddleware.handle calls kit.authentication.requireActive with raw web guard current()"]
    C --> D{"requireActive outcome?"}
    D -->|E_ACCOUNT_KIT_UNVERIFIED_EMAIL| E["Flash confirmation feedback; redirect dashboard"]
    D -->|Other failure| F["Propagate authentication failure"]
    D -->|Active account| R["Restore effective guard"]
    R --> G{"Kit?"}
    G -->|Hypermedia| H["DashboardController.protected renders pages/account"]
    G -->|React| I["Route renderInertia renders account"]
    G -->|Vue| J["AccountController.show renders account"]
```

**Code references:** [Hypermedia route](../../apps/hypermedia/start/routes/account.ts), [Hypermedia verified middleware](../../apps/hypermedia/app/middleware/verified_account_middleware.ts), [Hypermedia controller](../../apps/hypermedia/app/controllers/dashboard_controller.ts), [Hypermedia view](../../apps/hypermedia/resources/views/pages/account.edge), [React route](../../apps/inertia-react/start/routes/account.ts), [React verified middleware](../../apps/inertia-react/app/middleware/verified_account_middleware.ts), [React page](../../apps/inertia-react/inertia/pages/account.tsx), [Vue route](../../apps/inertia-vue/start/routes/account.ts), [Vue verified middleware](../../apps/inertia-vue/app/middleware/verified_account_middleware.ts), [Vue controller](../../apps/inertia-vue/app/controllers/account_controller.ts), [Vue page](../../apps/inertia-vue/inertia/pages/account.vue).
