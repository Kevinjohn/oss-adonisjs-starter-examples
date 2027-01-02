# US-MASQ-05 — Read the support mode status

As a signed-in account, I want to read the current support mode status so that I can see whether a mode is active; a support operator uses it before starting or stopping one.

**Status:** Current in the browser kits, Inertia React starter and API access-token example. The response is read from `@kevinjohn/adonisjs-masquerade` 0.15.4 `src/http/masquerade_controller.ts`, `src/service.ts`, `src/mode_projection.ts` and `src/types.ts`.
**Access:** Authenticated raw `web` session in browser kits or an admitted API actor with a raw `api` bearer token carrying the `masquerade` ability. The API ability check belongs to the configured Account Kit authority, which the status service calls after raw route authentication. The starter also requires a confirmed raw `web` account. Reading status does not require operator membership.
**Entry:** `GET /masquerade` in browser and API kits (route name `masquerade_form.status` in the browser examples, `masquerade.status` in the API example and `masquerade_form.index` in the starter). The operator page at `/masquerade/accounts` reads the same status through the Masquerade service.
**Documentation:** [Masquerade with Access Control](../../docs/cookbook/masquerade-with-access-control.md).
**Source:** [Hypermedia Masquerade routes](../../apps/hypermedia/start/masquerade_routes.ts), [Hypermedia form controller](../../apps/hypermedia/app/controllers/masquerade_form_controller.ts), [Hypermedia accounts controller](../../apps/hypermedia/app/controllers/masquerade_accounts_controller.ts), [Hypermedia exception handler](../../apps/hypermedia/app/exceptions/handler.ts); `@kevinjohn/adonisjs-masquerade` 0.15.4 `src/http/masquerade_controller.ts`, `src/service.ts`, `src/mode_projection.ts`, `src/types.ts`, `src/context_token.ts`, `src/errors.ts`.
**Coverage:** [API Masquerade tests](../../apps/api/tests/functional/masquerade.spec.ts) read `GET /masquerade` on the API kit; the [Hypermedia functional test](../../apps/hypermedia/tests/functional/masquerade.spec.ts) reads `GET /masquerade` as a non-operator customer and takes `contextToken` from the JSON response. The [starter masquerade suite](../../starters/inertia-react/tests/functional/masquerade.spec.ts) covers chooser mode state and transitions. The direct starter status endpoint is source-reviewed.
**Verification:** API and Hypermedia status journeys run in their app acceptance suites; see the [released integration verification record](../REFERENCE.md#released-integration-verification).

## Acceptance criteria

- There are no input fields. Browser callers use the raw session; API callers use the raw bearer credential.
- The API checks Account Admission on the raw bearer actor before Masquerade context middleware and named route authentication. Revoked admission returns HTTP 403 `E_ACCOUNT_KIT_ADMISSION_REQUIRED` before any mode read or change.
- The browser examples inherit the package status handler. The Inertia React starter calls it from `MasqueradeFormController.index` after raw authentication and `verifiedAccount`. The API route factory mounts the package controller directly.
- The package controller answers HTTP 200 with a JSON body, with `Cache-Control: no-store` and `Vary: Accept, X-Masquerade-Context` (`@kevinjohn/adonisjs-masquerade` 0.15.4 `src/http/masquerade_controller.ts`).
- For an absent, idle or expired mode the body is `{ "isMasquerading": false, "contextToken": "<token>" }`.
- With an active mode the body also has `targetId` (the target account ID), `access` (`"view"` or `"edit"`), `startedAt` and `expiresAt` (strings), plus `isMasquerading: true` and `contextToken` (`@kevinjohn/adonisjs-masquerade` 0.15.4 `src/mode_projection.ts`, `src/types.ts`).
- `contextToken` has the form `<revision>.<hex>`, is derived from the mode row or, when none exists, from the actor, and is the value the start and stop forms submit as the expected context (`@kevinjohn/adonisjs-masquerade` 0.15.4 `src/context_token.ts`). The 0.15.4 `ModeView` keeps the same fields; status projects an expired active row as idle with that row's context token and does not clear it.
- The service reads the mode without writing changes. The request can fail with `E_MASQUERADE_UNAVAILABLE` if the matched guard is not raw or the stored mode cannot be read or advanced. The kit delegates to `super.handle`. The error's own `handle` method (`@kevinjohn/adonisjs-masquerade` 0.15.4 `src/errors.ts`) responds with HTTP 503 with `Cache-Control: no-store`, `Vary: Accept, X-Masquerade-Context` and the JSON body `{ "errors": [{ "code": "E_MASQUERADE_UNAVAILABLE", "message": "Masquerade is unavailable" }] }`. In 0.15.4 a wrong-guard wiring error has its own subtype but keeps this public code and response. When the request has an i18n instance, the message is its `errors.E_MASQUERADE_UNAVAILABLE` translation with that English fallback.
- The kit's accounts page renders the same mode state, including the context token its start and stop forms submit; see [US-MASQ-01](us-masq-01-start-support-mode.md) and [US-MASQ-04](us-masq-04-stop-support-mode.md).
- The API kit exposes the same path through the package route factory with its raw bearer guard, as used in the start and stop stories.

## User flow

```mermaid
flowchart TD
    A["Signed-in account opens GET /masquerade"] --> T{"Browser kit or API?"}
    T -->|Browser| B{"Session accepted?"}
    B -->|No| C["Sign in to the browser kit"]
    B -->|Yes| S{"Starter with unconfirmed address?"}
    S -->|Yes| V["Return to the dashboard with a confirmation message"]
    S -->|No| R{"Can status be read?"}
    T -->|API| H{"Bearer actor admitted?"}
    H -->|No| I["Receive authentication or Account Admission refusal"]
    H -->|Yes| F{"Token has the masquerade ability?"}
    F -->|Yes| R
    F -->|No| G["Request is refused; use a token with the required ability"]
    R -->|No| N["Receive the status error"]
    R -->|Yes| D["Receive the current support mode status"]
    D --> E["Support operator decides whether to start or stop a mode"]
```

## Code flow

Scope: browser and API route authentication through the shared package status action and its response.

```mermaid
flowchart TD
    A["GET /masquerade"] --> T{"App transport"}
    T -->|Hypermedia| B["Authenticate raw web session in Hypermedia"]
    T -->|Inertia React| X["Authenticate raw web session in React"]
    T -->|Inertia Vue| Y["Authenticate raw web session in Vue"]
    T -->|React starter| V{"Raw web authentication passes?"}
    V -->|No| VG["AuthMiddleware redirects to login"]
    V -->|Yes| VA{"verifiedAccount accepts the raw account?"}
    VA -->|Unconfirmed| VD["Flash confirmation requirement and redirect to dashboard"]
    VA -->|Other refusal| C
    VA -->|Allowed| V1["MasqueradeFormController.index delegates to super.status"]
    V1 --> D
    B --> W{"Browser auth accepted?"}
    X --> W
    Y --> W
    W -->|No| C["No status returned"]
    W -->|Yes| D["Package MasqueradeController.status via inherited browser action or API mount"]
    T -->|API| H{"Actor admission middleware accepts raw api bearer?"}
    H -->|No| I["Refuse before reading or changing the mode"]
    H -->|Yes| R["Context middleware defers to raw route auth"]
    R --> Q{"Named auth accepts raw api guard?"}
    Q -->|No| C
    Q -->|Yes| D
    D -->|Guard is not raw| F["503 JSON error E_MASQUERADE_UNAVAILABLE"]
    D -->|"Raw guard"| S["service.status calls the configured authority to authenticate the actor"]
    S -->|API token lacks configured masquerade ability| P["Account Kit authority refuses with E_MASQUERADE_NOT_ALLOWED"]
    S -->|Accepted| M["Read actor mode and check its revision"]
    M -->|Unavailable| F
    M -->|Usable or absent| J["Project ModeView, treating an expired row as idle"]
    J --> E["Package returns 200 JSON with contextToken and mode state"]
```

**Code references:** [API actor admission middleware](../../apps/api/app/middleware/account_kit_actor_admission_middleware.ts), [API kernel order](../../apps/api/start/kernel.ts), [Hypermedia routes](../../apps/hypermedia/start/masquerade_routes.ts), [React routes](../../apps/inertia-react/start/masquerade_routes.ts), [Vue routes](../../apps/inertia-vue/start/masquerade_routes.ts), [Hypermedia form controller](../../apps/hypermedia/app/controllers/masquerade_form_controller.ts), [Hypermedia accounts controller](../../apps/hypermedia/app/controllers/masquerade_accounts_controller.ts), [API routes](../../apps/api/start/masquerade_routes.ts), [API authority configuration](../../apps/api/config/masquerade.ts#L14), [Masquerade Account Kit authority](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.4/src/account_kit/authority.ts), [Masquerade 0.15.4 status controller](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.15.4/src/http/masquerade_controller.ts), [starter status route](../../starters/inertia-react/start/masquerade_routes.ts), [starter status delegation](../../starters/inertia-react/app/controllers/masquerade_form_controller.ts), [verified account gate](../../starters/inertia-react/app/middleware/verified_account_middleware.ts).
