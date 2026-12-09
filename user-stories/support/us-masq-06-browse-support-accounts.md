# US-MASQ-06 — Browse accounts for support

As a configured support operator, I want to see candidate accounts and my current mode so that I can choose a target or return to an existing support session.

**Status:** Current in the Inertia React starter.
**Access:** Authenticated raw `web` account with a confirmed address. Idle candidate browsing also requires the account's email in `MASQUERADE_OPERATOR_EMAILS`.
**Entry:** Select **Masquerade** in the primary navigation, or open `GET /masquerade/accounts`.
**Documentation:** [Set up a support operator](../../starters/inertia-react/docs/getting-started.md#develop).
**Source:** [Masquerade routes](../../starters/inertia-react/start/masquerade_routes.ts), [accounts controller](../../starters/inertia-react/app/controllers/masquerade_accounts_controller.ts), [accounts page](../../starters/inertia-react/inertia/pages/masquerade/accounts.tsx).
**Coverage:** [Masquerade journeys](../../starters/inertia-react/tests/functional/masquerade.spec.ts).

## Acceptance criteria

- The list uses the operator's own session. A guest is sent to sign in, and an unconfirmed signed-in account is sent to the dashboard. Other account or authority failures can refuse access before the list is queried. An idle account outside the operator list sees **Your account is not a masquerade operator.**
- An idle operator sees up to 50 non-deleted accounts ordered by email. The query excludes configured operator addresses case-insensitively and soft-delete administrators. The empty list displays **There are no other accounts yet.** The page has no search or pagination.
- Browsing leaves the current mode unchanged. The list supplies candidates. The start submission independently checks whether the selected account may be used. **Access** and **Act as &lt;email&gt;** belong to [starting a support mode](us-masq-01-start-support-mode.md).
- While active, the page displays the target, view or edit access and expiry. **Open their dashboard** uses the effective target. If the displayed mode expires while the page is open, it offers **Refresh status** and retains **Stop masquerade**. A fresh read can report idle and show candidates again. [Stopping a support mode](us-masq-04-stop-support-mode.md) owns the submission.

## User flow

```mermaid
flowchart TD
    A["Open Masquerade"] --> B{"Signed in with a confirmed address?"}
    B -->|No| C["Go to sign-in or the dashboard"]
    B -->|Yes| D{"Is a support mode active?"}
    D -->|Yes| E["See the target, access and expiry"]
    E --> F["Open their dashboard or stop the mode"]
    E -->|Expires on screen| G["Refresh status or stop the mode"]
    G -->|Refresh| A
    D -->|No| H{"Configured operator?"}
    H -->|No| I["See the operator access message"]
    H -->|Yes| J["See candidate accounts or the empty list"]
    J --> K["Choose an account to start a mode"]
```

## Code flow

Scope: From the starter's raw browser route through the read-only Inertia response and the rendered controls. The start and stop stories own their form submissions.

```mermaid
flowchart TD
    A["GET /masquerade/accounts"] --> B{"Raw web authentication and verifiedAccount pass?"}
    B -->|No| C["Redirect to login or dashboard, or surface an account error"]
    B -->|Yes| D["MasqueradeAccountsController.index reads runtime.service.status"]
    D -->|Status failure| L["Return the status failure before rendering the chooser"]
    D -->|Status returned| E{"Status projects an active mode?"}
    E -->|Yes| F["Resolve target email with User.find and project the mode"]
    E -->|No| G{"isMasqueradeOperator allows candidate browsing?"}
    G -->|Yes| H["User.query filters candidates, orders by email and limits to 50"]
    G -->|No| I["Keep the empty candidate array"]
    F --> J["Render masquerade/accounts with private no-store response"]
    H --> J
    I --> J
    J --> K["MasqueradeAccounts shows active mode, expiry, a non-operator message or candidates"]
```

**Code references:** [Layout navigation](../../starters/inertia-react/inertia/layouts/app.tsx), [raw route and verification](../../starters/inertia-react/start/masquerade_routes.ts), [verified-account middleware](../../starters/inertia-react/app/middleware/verified_account_middleware.ts), [operator allowlist](../../starters/inertia-react/config/operators.ts), [soft-delete model](../../starters/inertia-react/app/models/user.ts), [accounts controller](../../starters/inertia-react/app/controllers/masquerade_accounts_controller.ts), [Inertia shared props](../../starters/inertia-react/app/middleware/inertia_middleware.ts), [React account controls and expiry timer](../../starters/inertia-react/inertia/pages/masquerade/accounts.tsx).
