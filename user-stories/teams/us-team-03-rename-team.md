# US-TEAM-03 — Rename a team

As a team editor, I want to change a team name so that members see the updated name.

**Status:** Current; source-reviewed, not runtime-tested here.
**Access:** Browser requires a verified raw sign-in and an effective member with `team:write`. The API combined example requires admitted membership and `team:write`; it uses `api_effective` with a current context header on unsafe requests. The API test harness can exercise a raw-`web` session branch, which is not a supported mixed-transport host configuration. During support mode, target permission and edit-mode mutation policy apply.
**Entry:** Browser examples: `POST /teams/:scopeId`. Inertia React starter: **Rename team** uses `teams.update` (`PUT` or `PATCH /teams/:scopeId`). API: `PUT` or `PATCH /api/v1/teams/:scopeId`.
**Documentation:** [Masquerade and team scope guide](../../docs/cookbook/masquerade-with-access-control.md#keep-team-permissions-in-force).
**Source:** [Hypermedia team routes](../../apps/hypermedia/start/routes/teams.ts), [API team routes](../../apps/api/start/routes/teams.ts).
**Coverage:** [Team functional tests](../../apps/api/tests/functional/teams.spec.ts); this link identifies source behavior coverage, not runtime verification of these docs.

## Acceptance criteria

| Field                                        | Control                                                                       | Required/default/conditions                                                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Team name (visible label) / `name` (API key) | Text input / JSON string                                                      | Required; defaults to the current team name in browser forms; trimmed; 1–100 characters.                                                      |
| Support context                              | Hidden `_masqueradeContext` field / `X-Masquerade-Context` for API token mode | Every kit requires the current context on unsafe requests, including while idle. The browser form sends the token its page was rendered with. |
| CSRF                                         | Host form token                                                               | Required by the browser Shield middleware for the form submission.                                                                            |

- The route resolves the member scope before the controller. The controller requires `team:write`, validates the name, loads the team, then saves it.
- A successful browser rename flashes “Team renamed.” and redirects to the team page; API returns `id` and updated `name`.
- Missing membership, unavailable `team:write`, invalid name, or denied support-mode mutation prevents the save. During support mode, the operator's permission alone is insufficient: the request must be marked mutable, the edit policy applies, and the effective target must have permission.
- A browser rename with a missing (428) or stale (409) context token keeps the stored name. A missing token returns to the page with **This page was out of date, so your change was not saved. Review the page and try again.** A stale token, for example after masquerade started or stopped in another tab, opens the dashboard with **This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.** The user reopens the page and submits again.

- In the starter, the form appears when `teams/show` receives `canWrite`. The update route validates the team ID and name before checking `team:write`. A saved rename flashes **Team renamed.** and returns to the team page with HTTP 303.

## User flow

```mermaid
flowchart TD
    A["Member submits a new team name"] --> B["Route authenticates and scopes membership"]
    B --> C{"Member, permission, and support policy allow write?"}
    C -->|No| D["Refuse request and keep the stored name"]
    C -->|Yes| E["Validate trimmed name from 1 to 100 characters"]
    E --> F["Save the updated team name"]
    F --> G{"Browser or API?"}
    G -->|Browser| H["Flash rename confirmation and redirect to team"]
    G -->|API| I["Return team id and updated name"]
```

## Code flow

```mermaid
flowchart TD
    A["Router middleware masqueradeContext"] --> B["Team route auth, eligibility, and scope middleware"]
    B --> C["Update route carries allowMutation marker"]
    C --> S{"Inertia React starter?"}
    S -->|Yes| V["TeamsController.update validates scopeId and name"]
    V --> W["Authorize team:write; find and save the team"]
    W --> X["Flash Team renamed and return 303 to teams.show"]
    S -->|Other apps| D["TeamsController.update"]
    D --> E["bouncer.authorize team:write"]
    E --> F["teamValidator"]
    F --> G["Team.findOrFail and team.save"]
    G --> H["Browser redirect / API response"]
```

**Code references:** [Hypermedia team route and middleware](../../apps/hypermedia/start/routes/teams.ts), [Hypermedia controller](../../apps/hypermedia/app/controllers/teams_controller.ts), [Hypermedia validator](../../apps/hypermedia/app/validators/team.ts), [API team route and middleware](../../apps/api/start/routes/teams.ts), [API controller](../../apps/api/app/controllers/teams_controller.ts), [API validator](../../apps/api/app/validators/account_kit.ts), [Masquerade access-control guide](../../docs/cookbook/masquerade-with-access-control.md), [Team functional tests](../../apps/api/tests/functional/teams.spec.ts), [Inertia React controller](../../apps/inertia-react/app/controllers/teams_controller.ts), [Inertia Vue controller](../../apps/inertia-vue/app/controllers/teams_controller.ts), [starter scoped update route](../../starters/inertia-react/start/routes/teams.ts), [starter rename form](../../starters/inertia-react/inertia/pages/teams/show.tsx), [starter controller](../../starters/inertia-react/app/controllers/teams_controller.ts), [starter rename validator](../../starters/inertia-react/app/validators/team.ts), [starter team tests](../../starters/inertia-react/tests/functional/teams.spec.ts), [starter Masquerade policy](../../starters/inertia-react/config/masquerade.ts), [starter context middleware](../../starters/inertia-react/start/kernel.ts).
