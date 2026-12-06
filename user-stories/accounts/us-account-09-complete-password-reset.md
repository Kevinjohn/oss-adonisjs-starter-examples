# US-ACCOUNT-09 — Complete a password reset

As the recipient of a reset link, I want to choose a new password so that I can sign in with a replacement credential.

**Status:** Current; source-reviewed.
**Access:** Anyone holding a valid, unexpired, unused reset token, unless the Account Kit blocker refuses the request during support mode; API proof responses and browser token page use no-store/no-referrer headers.
**Entry:** Browser kits: `GET/POST /reset-password/:token`; API: `GET/POST /api/v1/auth/password-reset/:token`.
**Browser-kit transport:** Hypermedia, React and Vue select `tokenPlacement: 'path'` and verify proof paths stay out of application logs. Account Kit v0.17.0 defaults to `#token=` links for managed `POST …/inspect`, `…/complete` or `…/accept` body-token routes. The host-owned landing routes and deployment redaction boundary are described in [the reference](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).
**Documentation:** [Hypermedia reset form](../../apps/hypermedia/resources/views/pages/auth/reset_password.edge).
**Source:** [Hypermedia routes](../../apps/hypermedia/start/routes.ts), [API routes](../../apps/api/start/routes.ts).
**Coverage:** [Password-reset functional tests](../../apps/api/tests/functional/account_password_reset.spec.ts); this link identifies source behavior coverage, not runtime verification of these docs.
**Verification:** Released-package browser suites exercise password-reset links and completion; see the [verification record](../REFERENCE.md#released-integration-verification) for API coverage and released-package limits.

## Acceptance criteria

| Field                                                                                     | Control                                              | Required/default/conditions               |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------- |
| New password (`password`)                                                                 | Password input in all browser kits / API JSON string | Required; 8–256 characters.               |
| Confirm password (Hypermedia) / Confirm new password (React, Vue), `passwordConfirmation` | Password input / API JSON string                     | Required; must match `password`.          |
| Token                                                                                     | Link / URL parameter                                 | Required; valid, unexpired, unused token. |

- The browser inspects the link before showing the form. API clients can inspect it with `GET`; a valid token returns `valid: true`.
- A valid token and matching password replace the credential. Browser redirects to sign-in; API returns `202` with a password-reset acknowledgement. Recognized delivery or post-commit failures after the reset are logged and do not report the reset as uncommitted.
- Invalid or expired tokens do not reset the password. Browser GET renders an unusable-link page; API GET returns the invalid-token proof response. Hypermedia offers **Request a new link**. React offers **Sign out** when signed in; otherwise **Request a new link** and **Sign in**. Vue always offers **Request a new link** and **Sign in**. Hypermedia invalid POST redirects to forgot-password; Inertia invalid POST follows the proof-recovery fallback: the token-page handler redirects to its safe fallback and flashes invalid-link feedback. API returns the invalid-token proof response. Password and confirmation validation errors do not change the credential.
- The API limits reset completion requests through `accountPublicLimit('password-reset')`.
- Inertia terminates the current raw web session after a successful reset when signed in; Hypermedia redirects to sign-in without terminating it. The proof does not sign the browser in as the token owner.

- Delivery availability follows the [supplied proof-delivery boundary](../REFERENCE.md#proof-delivery-boundary): browser development links are in the app’s private mailbox, and the API records notices in private process memory and logs delivery metadata in development; no supplied adapter proves inbox delivery.
- The generated browser reset link places its token in the route path; deployment log handling is described in the [browser proof URL and host logging boundary](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).

## User flow

```mermaid
flowchart TD
    A["Open reset link"] --> Z{"Account Kit blocker permits this request?"}
    Z -->|No, during support mode| Z1["Request is refused; end support mode, then reopen the link"]
    Z -->|Yes| B["See whether it can be used"]
    B --> C{"Link valid on opening?"}
    C -->|Browser: no| D["See unusable-link page: Hypermedia new link; React signed-in Sign out or guest new link/Sign in; Vue new link/Sign in"]
    C -->|API: no| L["Receive invalid-token refusal"]
    C -->|Yes| E["Enter and submit a new password and confirmation"]
    E --> F{"Link still valid when submitted?"}
    F -->|No| G["Browser shows invalid-link recovery; API returns invalid-token refusal"]
    F -->|Yes| H["See reset confirmation and sign in with the new password"]
    H --> I{"Browser or API?"}
    I -->|Browser| J["Sign in with the replacement password"]
    I -->|API| K["Receive the reset acknowledgement"]
```

## Code flow

Scope: the implemented app routes and controllers delegate account persistence to the named Account Kit service, then reconcile the documented response.

```mermaid
flowchart TD
    A["Request reset route"] --> Z["Account Kit blocker"]
    Z -->|Allowed GET| B["Controller inspects with passwordReset.inspect"]
    Z -->|Blocked during support mode| Z1["Refuse before token inspection or reset"]
    B --> C{"Valid token?"}
    C -->|No| D["GET renders unusable state or API sendProofFailure returns E_ACCOUNT_KIT_INVALID_PASSWORD_TOKEN"]
    C -->|Yes| V["Show proof form or return valid inspection result"]
    Z -->|Allowed POST| E["POST handler validates password and confirmation"]
    E --> F["passwordReset.reset"]
    F --> G{"Completion result?"}
    G -->|Invalid POST token| J["Hypermedia redirects to forgot-password; Inertia flashes and redirects to proof.fallback; API sendProofFailure returns E_ACCOUNT_KIT_INVALID_PASSWORD_TOKEN"]
    G -->|Password changed| H["Invalidate prior credentials; redirect browser to sign-in or return API 202"]
    G -->|Recognized committed follow-up failure| I["Log failure; password remains changed; return the same success-shaped completion outcome"]
```

**Code references:** [Hypermedia routes](../../apps/hypermedia/start/routes.ts), [Hypermedia controller](../../apps/hypermedia/app/controllers/password_resets_controller.ts), [Hypermedia validator](../../apps/hypermedia/app/validators/account.ts), [API routes](../../apps/api/start/routes.ts), [API controller](../../apps/api/app/controllers/password_resets_controller.ts), [API validator](../../apps/api/app/validators/account_kit.ts), [Proof response headers](../../apps/api/app/services/http_responses.ts), [Password-reset functional tests](../../apps/api/tests/functional/account_password_reset.spec.ts), [Inertia React controller](../../apps/inertia-react/app/controllers/password_resets_controller.ts), [Inertia Vue controller](../../apps/inertia-vue/app/controllers/password_resets_controller.ts), [Hypermedia token page](../../apps/hypermedia/resources/views/pages/auth/reset_password.edge), [React token page](../../apps/inertia-react/inertia/pages/auth/reset_password.tsx), [Vue token page](../../apps/inertia-vue/inertia/pages/auth/reset_password.vue), [Inertia invalid-proof fallback](../../apps/inertia-react/app/services/token_page_headers.ts), [React exception handler](../../apps/inertia-react/app/exceptions/handler.ts), [Vue exception handler](../../apps/inertia-vue/app/exceptions/handler.ts).
