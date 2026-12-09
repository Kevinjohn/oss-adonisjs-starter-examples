# US-MASQ-01 — Start a support mode

As a configured support operator, I want to start a time-limited mode for an eligible account so that I can inspect it without acquiring its credentials.

**Status:** Current when the configured actor and target policies allow it; source-reviewed, not runtime-tested here.
**Access:** Raw signed-in actor must be listed by `MASQUERADE_OPERATOR_EMAILS`; the target must be a different non-operator with an active, unrestricted native account. The Inertia React starter also requires a confirmed raw session and excludes soft-delete administrators from acting as targets. The API additionally requires an admitted target. The combined API example uses its raw bearer `api` guard; its access tokens also need the `masquerade` ability.
**Entry:** Browser kits: open `/masquerade/accounts` and choose `Act as <email>`; API: read `GET /masquerade`, then `POST /masquerade/start` with its current context.
**Documentation:** [Masquerade browser/API walkthrough](../../docs/cookbook/masquerade-with-access-control.md), [API request example](../../apps/api/README.md#api).
**Source:** [Hypermedia target list](../../apps/hypermedia/app/controllers/masquerade_accounts_controller.ts), [form transition](../../apps/hypermedia/app/controllers/masquerade_form_controller.ts), [API control mount](../../apps/api/start/masquerade_routes.ts), [policy config](../../apps/api/config/masquerade.ts).
**Coverage:** [API Masquerade tests](../../apps/api/tests/functional/masquerade.spec.ts), [browser Masquerade tests](../../apps/hypermedia/tests/browser/masquerade.spec.ts).

## Acceptance criteria

| Kit                    | Field or key                | Control                                                  | Required/default/conditions                                                                                                                                                          |
| ---------------------- | --------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hypermedia, React, Vue | Target account (`targetId`) | Hidden value paired with visible `Act as <email>` button | Required; chooser lists up to 50 accounts ordered by email, excluding configured operators; a host with more accounts should add search or pagination; server rejects actor's own ID |
| Hypermedia, React, Vue | Access (`access`)           | Select                                                   | `View only` (`view`) default; `Can edit` (`edit`) accepted only when `canEdit` returns literal `true`                                                                                |
| Hypermedia, React, Vue | `_masqueradeContext`        | Hidden field                                             | Current token rendered with the form; Shield CSRF also applies                                                                                                                       |
| API                    | `targetId`                  | JSON value                                               | Required string or safe integer; canonical nonempty string, at most 255 characters, cannot equal actor ID                                                                            |
| API                    | `reason`                    | JSON value                                               | Optional in this kit; absent/null/blank stores null, otherwise trimmed and normalized to 1–500 Unicode code points and at most 2,000 bytes                                           |
| API                    | `durationSeconds`           | JSON number                                              | Optional; defaults to configured duration; package default is 900 seconds; integer 60 through configured maximum (default max 3600)                                                  |
| API                    | `access`                    | JSON enum                                                | Optional; `view` default or `edit`; edit requires `canEdit` to return literal `true`                                                                                                 |
| API                    | `X-Masquerade-Context`      | Request header                                           | Current token from status; API token must have the `masquerade` ability                                                                                                              |

- In the starter, select **Masquerade** to [browse candidate accounts](us-masq-06-browse-support-accounts.md). The starter gives start and stop separate operator budgets. A successful **Act as &lt;email&gt;** submission opens the dashboard with the effective target and clears Inertia history. A control refusal handled by the HTML adapter returns to the accounts page with feedback. Authentication and throttling can refuse the request before the adapter runs.
- API control body is limited to 8 KiB and accepts JSON or URL-encoded form fields; multipart and unknown keys are refused. URL form duration must be a canonical safe integer string; explicit JSON `null` is invalid.
- Browser form exposes no reason or duration field; its duration is service-configured. All kits retain the actor's own credential and return a fresh context after successful start.
- All kits refuse self-targets, operator targets, and inactive or restricted native accounts. Browser `canMasquerade` requires the configured operator pair; API `canMasquerade` also requires `AccountAdmission.isAdmitted(target.id)`.
- The `view` access is the default. A requested `edit` is accepted only when `canEdit` returns literal `true`; denied edit requests fail instead of silently becoming view. API token control requires the `masquerade` ability and a current context.

## User flow

```mermaid
flowchart TD
    A["Operator opens account list or reads API status"] --> B["Select eligible target and requested access"]
    B --> C["Submit start with current context"]
    C --> D{"Actor, target, and requested access accepted?"}
    D -->|No| E["See refusal; operator remains authenticated as self"]
    D -->|Yes| F["See active target and fixed access; use the new context on the next control request"]
```

## Code flow

Scope: browser form and API route-factory paths converge on the shared start service. Control routes authenticate the raw operator; business guards resolve effective identity on later requests.

```mermaid
flowchart TD
    A["GET /masquerade/accounts"] --> B["MasqueradeAccountsController.index uses raw web guard and filters configured operators"]
    C["Browser POST /masquerade/start"] --> R{"Inertia React starter?"}
    R -->|No| D["MasqueradeFormController.start and parseStartForm"]
    R -->|Yes| T["Raw web auth, verifiedAccount and named start throttle"]
    T --> U["MasqueradeFormController.store negotiates the request"]
    U -->|HTML| V["startMasqueradeValidator and MasqueradeFormService.transition"]
    U -->|JSON| F
    V --> G
    E["API route factory mounts POST /masquerade/start on raw api guard"] --> F["Package start handler passes parsed input or invalid marker to service"]
    D --> G["runtime.service.start"]
    F --> G
    G --> H{"Actor, target, context, and requested access pass policy?"}
    H -->|No| I["Return or flash refusal without changing active identity"]
    H -->|Yes| J["Persist active mode and rotate context"]
    J --> L{"Response transport?"}
    L -->|Starter form| M["Flash history clear and redirect to the dashboard"]
    L -->|Other forms or JSON| K["Browser form redirects or package returns mode state"]
```

**Code references:** [Hypermedia routes](../../apps/hypermedia/start/masquerade_routes.ts), [Hypermedia target list](../../apps/hypermedia/app/controllers/masquerade_accounts_controller.ts), [Hypermedia form](../../apps/hypermedia/resources/views/pages/masquerade/accounts.edge), [React page](../../apps/inertia-react/inertia/pages/masquerade/accounts.tsx), [Vue page](../../apps/inertia-vue/inertia/pages/masquerade/accounts.vue), [API routes](../../apps/api/start/masquerade_routes.ts), [API config](../../apps/api/config/masquerade.ts), [API route tests](../../apps/api/tests/functional/masquerade.spec.ts), [browser tests](../../apps/hypermedia/tests/browser/masquerade.spec.ts), [starter routes and start budget](../../starters/inertia-react/start/masquerade_routes.ts), [starter form adapter](../../starters/inertia-react/app/controllers/masquerade_form_controller.ts), [starter transition service](../../starters/inertia-react/app/services/masquerade_form_service.ts), [starter throttle coverage](../../starters/inertia-react/tests/functional/masquerade.spec.ts).
