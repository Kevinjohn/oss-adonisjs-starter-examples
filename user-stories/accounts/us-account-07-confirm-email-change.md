# US-ACCOUNT-07 — Confirm a pending email change

As the recipient of an email-change link, I want to confirm the requested address so that it becomes the account's confirmed email.

**Status:** Current; source-reviewed.
**Access:** Anyone holding a valid, unexpired, unused email-change token, unless the Account Kit blocker refuses the request during support mode; token pages and proof responses use no-store/no-referrer headers.
**Entry:** Browser kits: `GET/POST /confirm-email/:token`; API: `GET/POST /api/v1/auth/email-change/:token`.
**Browser-kit transport:** Hypermedia, React and Vue select `tokenPlacement: 'path'` and verify proof paths stay out of application logs. Account Kit v0.17.0 defaults to `#token=` links for managed `POST …/inspect`, `…/complete` or `…/accept` body-token routes. The host-owned landing routes and deployment redaction boundary are described in [the reference](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).
**Documentation:** [Hypermedia confirmation page](../../apps/hypermedia/resources/views/pages/auth/confirm_email_change.edge).
**Source:** [Hypermedia routes](../../apps/hypermedia/start/routes.ts), [API routes](../../apps/api/start/routes.ts).
**Coverage:** [Email profile functional tests](../../apps/api/tests/functional/account_profile_email.spec.ts); this link identifies source behavior coverage, not runtime verification of these docs.
**Verification:** Released-package browser suites exercise the email-change journey; see the [verification record](../REFERENCE.md#released-integration-verification) for API coverage and released-package limits.

## Acceptance criteria

- The link itself supplies the token; no editable form fields are required. The browser first shows whether the link can be used; the API exposes `confirmation: true` for a valid token.
- Completing a valid link changes the target account email and invalidates that account's sign-ins; sign in with the new address. The browser handler redirects without authenticating as the token's account. Inertia terminates the current raw web session on success; Hypermedia only redirects. API success returns the changed email and its verification state.
- An invalid, expired, or used token does not change the address. Browser GET renders an unusable-link page; API GET returns the invalid-token proof response; Hypermedia invalid POST redirects to sign-in with a request-new-link message, and Inertia's `complete` action catches `E_ACCOUNT_KIT_INVALID_TOKEN`, flashes “This link is invalid, already used, or expired.” and redirects to sign-in (`session.create`); API returns the invalid-token proof response.
- Invalid-page recovery: Hypermedia offers **Sign in**. React offers **Email settings** when signed in, otherwise **Sign in**. Vue always offers **Email settings** and **Sign in**.
- If a recognized delivery or post-commit follow-up fails after the email change is committed, the browser logs the failure and still reports the changed address; the API logs it and returns `{ changed: true }`.

- Delivery availability follows the [supplied proof-delivery boundary](../REFERENCE.md#proof-delivery-boundary): browser development links are in the app’s private mailbox, and the API records notices in private process memory and logs delivery metadata in development; no supplied adapter proves inbox delivery.
- The generated browser proof link places its token in the route path; deployment log handling is described in the [browser proof URL and host logging boundary](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).

## User flow

```mermaid
flowchart TD
    A["Open the confirmation link"] --> Z{"Account Kit blocker permits this request?"}
    Z -->|No, during support mode| Z1["Request is refused; end support mode, then reopen the link"]
    Z -->|Yes| B["See whether it can be used"]
    B --> C{"Link valid on opening?"}
    C -->|Browser: no| D["See an unusable-link page with the kit-specific recovery controls"]
    C -->|API: no| L["Receive invalid-token refusal"]
    C -->|Yes| E["Submit confirmation"]
    E --> F{"Link still valid when submitted?"}
    F -->|No| G["Hypermedia returns to sign-in; Inertia flashes invalid-link feedback and redirects to sign-in; API refuses the token"]
    F -->|Yes| H["See that the address changed; sign in with the new address"]
    H --> I{"Browser or API?"}
    I -->|Browser| J["Sign in without using the link to assume the account"]
    I -->|API| K["Receive the changed email and verification state"]
```

## Code flow

Scope: the implemented app routes and controllers delegate account persistence to the named Account Kit service, then reconcile the documented response.

```mermaid
flowchart TD
    A["Request confirmation route"] --> Z["Account Kit blocker"]
    Z -->|Allowed GET| B["Controller inspects with inspectEmailChange"]
    Z -->|Blocked during support mode| Z1["Refuse before token inspection or completion"]
    B --> C{"Token inspection passes?"}
    C -->|No| D["Browser renders invalid state; API sendProofFailure returns E_ACCOUNT_KIT_INVALID_EMAIL_TOKEN"]
    C -->|Yes| V["Show proof form or return valid inspection result"]
    Z -->|Allowed POST| E["POST handler calls completeEmailChange"]
    E --> F{"Completion outcome?"}
    F -->|Invalid POST token| J["Hypermedia redirects to sign-in; Inertia `complete` catches E_ACCOUNT_KIT_INVALID_TOKEN, flashes and redirects to session.create; API sendProofFailure returns E_ACCOUNT_KIT_INVALID_EMAIL_TOKEN"]
    F -->|Changed| G["Browser flashes success and redirects to sign-in; API returns email and verified"]
    F -->|Committed follow-up error| H["Browser logs and reports change; API reports failure and returns changed true"]
```

**Code references:** [Hypermedia routes](../../apps/hypermedia/start/routes.ts), [Hypermedia controller](../../apps/hypermedia/app/controllers/email_changes_controller.ts), [API routes](../../apps/api/start/routes.ts), [API controller](../../apps/api/app/controllers/email_changes_controller.ts), [Email profile functional tests](../../apps/api/tests/functional/account_profile_email.spec.ts), [Inertia React controller](../../apps/inertia-react/app/controllers/email_changes_controller.ts), [Inertia Vue controller](../../apps/inertia-vue/app/controllers/email_changes_controller.ts), [Hypermedia token page](../../apps/hypermedia/resources/views/pages/auth/confirm_email_change.edge), [React token page](../../apps/inertia-react/inertia/pages/auth/confirm_email_change.tsx), [Vue token page](../../apps/inertia-vue/inertia/pages/auth/confirm_email_change.vue).
