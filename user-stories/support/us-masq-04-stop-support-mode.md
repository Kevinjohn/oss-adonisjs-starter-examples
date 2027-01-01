# US-MASQ-04 — Stop a support mode

As a configured support operator, I want to end the active mode so that subsequent business requests use my operator identity again.

**Status:** Current; source-reviewed, not runtime-tested here.
**Access:** Authenticated raw operator; the starter additionally requires a confirmed address. An API access token needs the `masquerade` ability. Business target credentials are not used to stop the mode.
**Entry:** Browser kits: `POST /masquerade/stop`; API: `POST /masquerade/stop` with the current `X-Masquerade-Context` from `GET /masquerade`.
**Documentation:** [Masquerade API walkthrough](../../apps/api/README.md#api).
**Source:** [Hypermedia stop form](../../apps/hypermedia/resources/views/pages/masquerade/accounts.edge), [Hypermedia controller](../../apps/hypermedia/app/controllers/masquerade_form_controller.ts), [API route mount](../../apps/api/start/routes/masquerade.ts).
**Coverage:** [API Masquerade tests](../../apps/api/tests/functional/masquerade.spec.ts), [browser Masquerade tests](../../apps/hypermedia/tests/browser/masquerade.spec.ts); links identify source behavior coverage, not runtime verification of these docs.

## Acceptance criteria

| Field   | Control                                                                | Required/default/conditions                                |
| ------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| Context | Hidden `_masqueradeContext` form value / `X-Masquerade-Context` header | Current token; browser form also uses the host CSRF token. |

- In the Inertia React starter, **Stop masquerade** in the banner or on the accounts page submits immediately. It has a separate rate-limit budget from start. The HTML flow goes back to the accounts page with a result and clears Inertia history on success.
- Browser route runs on the raw operator session. API control route authenticates with the raw API guard and applies its stop limiter.
- With a valid context and an idle or absent mode, the service returns idle without changing revision and records `control_noop` in the audit trail. JSON requests receive `200` with mode state. HTML forms flash completion and redirect. The audit outcome is not an additional response field.
- For an active mode, the service ends it and rotates context. An expired mode is cleared with an expired audit outcome instead of a normal stopped outcome. The accounts form redirects to `/masquerade/accounts`. The API returns `200` with mode state.
- Hypermedia’s **Exit** button and custom **Exit support view** button request JSON. Once the response confirms the operator is idle, the bar navigates to `/masquerade/accounts` without a completion flash.
- Both browser and API controls refuse missing or stale context, as business requests do. After a lost response, refresh `GET /masquerade` before another control action.
- Stopping support does not sign the operator out or issue the target's credential.

## User flow

```mermaid
flowchart TD
    A["Operator submits stop with current context"] --> B{"Raw credential and context accepted?"}
    B -->|No| C["Show or return refusal"]
    B -->|Yes| D{"Mode state?"}
    D -->|Active| E["End mode and rotate context"]
    D -->|Idle or absent| F["Keep idle revision and record control_noop"]
    D -->|Expired| G["Clear expired mode and record expired outcome"]
    E --> H{"Transport?"}
    F --> H
    G --> H
    H -->|HTML form| I["Flash completion and redirect to accounts page"]
    H -->|Hypermedia bar| M["Confirm idle in JSON and navigate to accounts"]
    H -->|API| J["Return 200 mode state"]
```

## Code flow

```mermaid
flowchart TD
    A["Browser raw web route and limiter"] --> S{"Inertia React starter?"}
    S -->|No| B["MasqueradeFormController.stop negotiates the request"]
    B -->|JSON| D
    S -->|Yes| V["verifiedAccount and named stop throttle"]
    V --> T["MasqueradeFormController.destroy negotiates the request"]
    T -->|HTML| F1["stopMasqueradeValidator and MasqueradeFormService.transition"]
    T -->|JSON| D
    F1 --> E
    C["API raw api route and limiter"] --> D["Package stop handler parses input"]
    B -->|HTML| E["service.stop authenticates actor, reads mode and requires expectedContext"]
    D --> E
    E --> F{"Context accepted and mode state?"}
    F -->|Refused| R["Return package error or flash refusal on the accounts page"]
    F -->|Idle or absent| G["Record control_noop; return unchanged idle mode"]
    F -->|Expired| H["Clear with expired audit outcome; return idle mode"]
    F -->|Active| I["Clear with stopped audit outcome; return rotated idle mode"]
    G --> J{"Calling adapter?"}
    H --> J
    I --> J
    J -->|Other browser form| K["Flash completion and redirect"]
    J -->|Starter form| K1["Flash completion and history clear; redirect to accounts"]
    J -->|JSON| L["Return 200 mode view"]
```

**Code references:** [Hypermedia routes](../../apps/hypermedia/start/routes/masquerade.ts), [Hypermedia form](../../apps/hypermedia/resources/views/pages/masquerade/accounts.edge), [Hypermedia controller](../../apps/hypermedia/app/controllers/masquerade_form_controller.ts), [Hypermedia limiter setup](../../apps/hypermedia/start/masquerade_limiter.ts), [API route factory setup](../../apps/api/start/routes/masquerade.ts), [API limiter setup](../../apps/api/start/masquerade_limiter.ts), [API tests](../../apps/api/tests/functional/masquerade.spec.ts), [Inertia React routes](../../apps/inertia-react/start/routes/masquerade.ts), [React controller](../../apps/inertia-react/app/controllers/masquerade_form_controller.ts), [Inertia Vue routes](../../apps/inertia-vue/start/routes/masquerade.ts), [Vue controller](../../apps/inertia-vue/app/controllers/masquerade_form_controller.ts), [starter routes and stop budget](../../starters/inertia-react/start/routes/masquerade.ts), [starter banner](../../starters/inertia-react/inertia/components/masquerade_banner.tsx), [starter form adapter](../../starters/inertia-react/app/controllers/masquerade_form_controller.ts), [starter transition service](../../starters/inertia-react/app/services/masquerade_form_service.ts).
