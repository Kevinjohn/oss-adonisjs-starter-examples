# US-API-01 — Sign out the raw account

As an authenticated account holder, I want to end my current session or token so that this credential can no longer authenticate requests.

**Status:** Current under the stated kit and configuration conditions; source-reviewed availability.
**Access:** Raw authenticated account; logout stays reachable during masquerade. Browser kits use raw web sessions; API selects session or access-token strategy.
**Entry:** Browser kits and Inertia React starter: **Log out** submits `POST /logout`; API: `POST /api/v1/account/logout`.
**Documentation:** [API app instructions](../../apps/api/README.md#api).
**Coverage:** [Starter logout during masquerade](../../starters/inertia-react/tests/functional/masquerade.spec.ts).
**Source:** [API routes](../../apps/api/start/routes/account.ts), [API SessionController](../../apps/api/app/controllers/session_controller.ts).

## Acceptance criteria

- In the Inertia React starter, **Log out** stays visible in the signed-in header while acting as a target. The successful action restores the login screen and clears Inertia history through the shared flash flag.

- There is no operation-specific editable input. Cookie-authenticated clients retain normal host CSRF requirements.
- Browser controllers call `authentication.revokeCredential` with their session guard and current managed sign-in, then redirect to sign-in. The adapter signs out raw `web`, clears the session and regenerates its ID. API session logout ends raw `web`, clears and regenerates session, then returns “Logged out successfully”.
- API token logout deletes only the authenticated raw user's current access-token identifier when present; it does not mint or delete the target's credential. It returns the same message.
- Logout is outside the Account Kit blocker group. Authentication still applies; a database/guard failure propagates rather than promising that the credential ended.

## User flow

```mermaid
flowchart TD
    A["Account holder submits logout using own credential"] --> B{"Selected transport?"}
    B -->|Browser or API session| C["End raw session"]
    B -->|API token| D["Delete current actor token"]
    C --> E["Redirect to sign-in or receive logged-out message"]
    D --> E
```

## Code flow

Scope: Browser and API logout through Account Kit, including the starter’s signed-in form and redirected history handling.

```mermaid
flowchart TD
    A["Authenticated logout route selects controller"] --> C{"Transport"}
    C -->|Starter browser| S["AppLayout posts session.destroy with Shield and raw web auth"]
    S --> R
    C -->|Other browser apps| R["SessionController.destroy passes raw web guard current() and forRequest() to Account Kit revokeCredential"]
    R --> F["Terminate raw web, flash history clear and redirect"]
    F -->|Starter| I["InertiaMiddleware.share clears history on the redirected response"]
    C -->|API session| D["SessionController.destroy calls revokeCredential with raw web terminate adapter"]
    C -->|API token| E["AccessTokensController.destroy calls revokeCredential with current raw token delete adapter"]
    D --> G["Return logged-out JSON message"]
    E --> G
```

**Code references:** [API routes](../../apps/api/start/routes/account.ts), [API SessionController](../../apps/api/app/controllers/session_controller.ts), [AccessTokensController](../../apps/api/app/controllers/access_tokens_controller.ts), [Browser SessionController](../../apps/hypermedia/app/controllers/session_controller.ts), [API strategy](../../apps/api/app/services/auth_strategy.ts), [Starter form](../../starters/inertia-react/inertia/layouts/app.tsx), [starter raw route](../../starters/inertia-react/start/routes/account.ts), [starter sign-out controller](../../starters/inertia-react/app/controllers/session_controller.ts), [starter history flag consumer](../../starters/inertia-react/app/middleware/inertia_middleware.ts).
