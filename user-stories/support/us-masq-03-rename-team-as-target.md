# US-MASQ-03 — Rename a team during support

As a configured support operator, I want to rename a team through an allowed target identity so that the write follows the target's actual team permission and the host's support policy.

**Status:** Current; source-reviewed, not runtime-tested here.
**Access:** Browser uses the effective session target and enforces the context token its form was rendered with; target needs `team:write`, active mode must be edit, and the route must allow mutations. The API combined example uses access tokens, `api_effective`, and enforces current context on unsafe requests. Its test harness can exercise a raw-`web` session branch; this is not a supported mixed-transport host configuration.
**Entry:** Browser examples: `POST /teams/:scopeId`. Inertia React starter: **Rename team** uses `teams.update` (`PUT` or `PATCH /teams/:scopeId`). API: `PUT` or `PATCH /api/v1/teams/:scopeId`.
**Documentation:** [Masquerade and team scope guide](../../docs/cookbook/masquerade-with-access-control.md#keep-team-permissions-in-force).
**Source:** [Hypermedia team routes](../../apps/hypermedia/start/routes/teams.ts), [API team routes](../../apps/api/start/routes/teams.ts).
**Coverage:** [Masquerade access-control tests](../../apps/api/tests/functional/masquerade_access_control.spec.ts); this link identifies source behavior coverage, not runtime verification of these docs.

## Acceptance criteria

| Field                                        | Control                                                           | Required/default/conditions                                                                                                                                                       |
| -------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Team name (visible label) / `name` (API key) | Text input / JSON string                                          | Required; trimmed; 1–100 characters; browser field starts with the current team name. No API input default is supplied.                                                           |
| Support context                              | Hidden `_masqueradeContext` field / `X-Masquerade-Context` header | Browser forms and API access-token routes require the current context on unsafe requests, including while idle; the test-only API session branch skips this effective-mode check. |
| Team scope                                   | Route ID and server-loaded membership                             | Caller must belong to the team and have `team:write` under the applicable guard.                                                                                                  |

- The route resolves authentication, account eligibility, and team scope before `TeamsController.update` runs. The controller authorizes `team:write`, validates the name, loads the team, and saves it.
- Browser effective identity is the target during support mode. The API combined example uses `api_effective`; a test-only session branch uses raw `web` and does not represent a supported mixed-transport host configuration.
- During browser support, a missing (428) or stale (409) context token refuses the rename before any other check. A missing token returns the browser to the page with **This page was out of date, so your change was not saved. Review the page and try again.** A stale token opens the dashboard with **This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.** The operator's own account may not be able to open the team page. Otherwise the active mode must be edit, the route must carry the `allowMutation` marker, and the effective target must have `team:write`.
- API access-token team requests enforce current context on unsafe methods, including while idle; a mismatch is refused. During active token support, edit access, the route marker, and target permission are also required. The test-only API session branch uses raw `web` and skips effective-mode context and mutation checks; it still requires the raw account to pass admission, scope and `team:write`. A denied mutation policy, missing permission or invalid name prevents the save.
- Browser redirects to the team page with confirmation; API returns the renamed team ID and name.

- In the starter, the form appears when `teams/show` receives `canWrite`. The update route validates the team ID and name before checking `team:write`. A saved rename flashes **Team renamed.** and returns to the team page with HTTP 303.

## User flow

```mermaid
flowchart TD
    A["Operator submits team name"] --> B{"Selected route guard?"}
    B -->|Browser effective session| C{"Current context valid?"}
    C -->|No| R["Refuse; explain in a flash on the page (missing) or the dashboard (stale)"]
    C -->|Yes| G
    B -->|API access token effective| D{"Current context valid?"}
    B -->|API test harness session| E["Use raw web account; skip effective-mode checks"]
    D -->|No| F["Refuse unsafe request"]
    D -->|Yes| G["Resolve effective target"]
    G --> H{"Edit mode and mutable route allowed?"}
    H -->|No| F
    H -->|Yes| I["Check selected account eligibility, scope and team:write"]
    E --> I
    I --> J{"Account and permission accepted?"}
    J -->|No| F
    J -->|Yes| K["Validate name; save and return transport-specific result"]
```

## Code flow

```mermaid
flowchart TD
    A["masqueradeContext inspects selected route guard"] --> B{"Effective guard?"}
    B -->|API test harness only: raw web| C["Skip effective-mode context and mutation policy"]
    B -->|Yes| D{"Browser form or API token?"}
    D -->|Browser| E["Require current unsafe context; refuse a mismatch with a flash message"]
    D -->|API token| F["Require current unsafe context; refuse mismatch"]
    E --> G["For active mode, enforce edit access and allowMutation marker"]
    F --> G
    C --> H["Route auth, eligibility and scope middleware"]
    G --> H
    H --> S{"Inertia React starter?"}
    S -->|Yes| V["TeamsController.update validates scopeId and name"]
    V --> W["Authorize team:write on the effective target and save"]
    W --> X["Flash Team renamed and return 303 to teams.show"]
    S -->|Other apps| I["TeamsController.update authorizes team:write"]
    I --> J["Validate name, load team and save"]
    J --> K["Browser redirect or API response"]
```

**Code references:** [Hypermedia routes and allowMutation marker](../../apps/hypermedia/start/routes/teams.ts), [Hypermedia Masquerade config](../../apps/hypermedia/config/masquerade.ts), [Hypermedia context middleware](../../apps/hypermedia/start/kernel.ts), [Hypermedia team controller](../../apps/hypermedia/app/controllers/teams_controller.ts), [API routes and teamGuard](../../apps/api/start/routes/teams.ts), [API Masquerade config](../../apps/api/config/masquerade.ts), [API context middleware](../../apps/api/start/kernel.ts), [API auth strategy](../../apps/api/app/services/auth_strategy.ts), [API team controller](../../apps/api/app/controllers/teams_controller.ts), [Masquerade access-control tests](../../apps/api/tests/functional/masquerade_access_control.spec.ts), [Inertia React route/controller](../../apps/inertia-react/start/routes/teams.ts), [React Masquerade config](../../apps/inertia-react/config/masquerade.ts), [React controller](../../apps/inertia-react/app/controllers/teams_controller.ts), [Inertia Vue route/controller](../../apps/inertia-vue/start/routes/teams.ts), [Vue Masquerade config](../../apps/inertia-vue/config/masquerade.ts), [Vue controller](../../apps/inertia-vue/app/controllers/teams_controller.ts), [starter scoped update route](../../starters/inertia-react/start/routes/teams.ts), [starter rename form](../../starters/inertia-react/inertia/pages/teams/show.tsx), [starter controller](../../starters/inertia-react/app/controllers/teams_controller.ts), [starter rename validator](../../starters/inertia-react/app/validators/team.ts), [starter team tests](../../starters/inertia-react/tests/functional/teams.spec.ts), [starter Masquerade policy](../../starters/inertia-react/config/masquerade.ts), [starter context middleware](../../starters/inertia-react/start/kernel.ts).
