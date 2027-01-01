# US-ACCOUNT-08 — Request a password reset

As a person who may own an account, I want to request a password-reset link so that I can recover access without revealing whether an address is registered.

**Status:** Current; source-reviewed.
**Access:** Public recovery form or API endpoint; browser routes apply guest plus account blocker; the API public route applies its account blocker without guest middleware.
**Entry:** Browser kits: `POST /forgot-password`; API: `POST /api/v1/auth/password-reset`.
**Browser-kit transport:** Hypermedia, React and Vue select `tokenPlacement: 'path'` and verify proof paths stay out of application logs. Account Kit v0.18.2 retains the default `#token=` links for managed `POST …/inspect`, `…/complete` or `…/accept` body-token routes. The host-owned landing routes and deployment redaction boundary are described in [the reference](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).
**Documentation:** [Hypermedia recovery form](../../apps/hypermedia/resources/views/pages/auth/forgot_password.edge).
**Source:** [Hypermedia routes](../../apps/hypermedia/start/routes/public.ts), [API routes](../../apps/api/start/routes/public.ts).
**Coverage:** [Password-reset functional tests](../../apps/api/tests/functional/account_password_reset.spec.ts); this link identifies source behavior coverage, not runtime verification of these docs.
**Verification:** Released-package browser suites exercise reset requests and generated-link use; see the [verification record](../REFERENCE.md#released-integration-verification) for API coverage and released-package limits.

## Acceptance criteria

| Field | Control                   | Required/default/conditions                                         |
| ----- | ------------------------- | ------------------------------------------------------------------- |
| Email | Email input / JSON string | Required; trimmed, lowercased, valid email; maximum 254 characters. |

- A valid request gives the same public acknowledgement whether or not the address has an account. The browser flashes, “If an account exists for that address, we have sent a reset link.” The API returns `202` with “If the account exists, instructions will be sent.”
- Browser delivery failure is logged but keeps the same acknowledgement. The API logs recognized delivery/post-commit failure while keeping the accepted response, so clients cannot use the result to enumerate accounts.
- Invalid email input is returned as validation feedback; it does not start a recovery request.

- Delivery availability follows the [supplied proof-delivery boundary](../REFERENCE.md#proof-delivery-boundary): browser development links are in the app’s private mailbox, and the API records notices in private process memory and logs delivery metadata in development; no supplied adapter proves inbox delivery.
- When browser delivery is enabled, its generated reset link places the token in the route path; deployment log handling is described in the [browser proof URL and host logging boundary](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).

## User flow

```mermaid
flowchart TD
    A["Enter an email address on the recovery form"] --> B["Submit the request"]
    B --> C{"Is the address valid?"}
    C -->|No| D["See field validation feedback"]
    C -->|Yes| E["The app attempts recovery when an account applies"]
    E --> F{"Browser or API?"}
    F -->|Browser| G["See the same non-enumerating acknowledgement even after recognized delivery failure"]
    F -->|API| H["Receive the same 202 acknowledgement even after recognized committed failure"]
```

## Code flow

Scope: the implemented app routes and controllers delegate account persistence to the named Account Kit service, then reconcile the documented response.

```mermaid
flowchart TD
    A["POST /forgot-password or POST /api/v1/auth/password-reset"] --> B["PasswordResetsController.store / request"]
    B --> C["forgotPasswordValidator / recoveryRequestValidator"]
    C --> D["kit.passwordReset.request / accountKit.passwordReset.request"]
    D --> E{"Recognized delivery or post-commit failure?"}
    E -->|No| F["Return the same generic browser flash or API 202 body"]
    E -->|Yes| G["Browser logs delivery failure; API runCommittedFollowUp logs it; both keep generic acknowledgement"]
```

**Code references:** [Hypermedia route](../../apps/hypermedia/start/routes/public.ts), [Hypermedia controller](../../apps/hypermedia/app/controllers/password_resets_controller.ts), [Hypermedia form validator](../../apps/hypermedia/app/validators/account.ts), [API route](../../apps/api/start/routes/public.ts), [API controller](../../apps/api/app/controllers/password_resets_controller.ts), [API validator](../../apps/api/app/validators/account_kit.ts), [Committed-failure handling](../../apps/api/app/services/committed_failure_diagnostic.ts), [Password-reset functional tests](../../apps/api/tests/functional/account_password_reset.spec.ts), [Inertia React controller](../../apps/inertia-react/app/controllers/password_resets_controller.ts), [Inertia Vue controller](../../apps/inertia-vue/app/controllers/password_resets_controller.ts).
