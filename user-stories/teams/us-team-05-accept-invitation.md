# US-TEAM-05 — Accept a team invitation

As an invitation recipient, I want to accept a valid invitation so that I can create my account and join the intended team with the role chosen by the inviter.

**Status:** Current; source-reviewed.
**Access:** Public invitation link with valid, unexpired, unused token; the invited email is supplied by the invitation record. The Account Kit blocker refuses the route during support mode; end support mode and reopen the link.
**Entry:** Browser kits: `GET/POST /invitation/:token`; API: `GET/POST /api/v1/auth/invitations/:token`.
**Browser-kit transport:** Hypermedia, React and Vue select `tokenPlacement: 'path'` and verify proof paths stay out of application logs. Account Kit v0.18.2 retains the default `#token=` links for managed `POST …/inspect`, `…/complete` or `…/accept` body-token routes. The host-owned landing routes and deployment redaction boundary are described in [the reference](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).
**Documentation:** [Hypermedia invitation page](../../apps/hypermedia/start/routes/public.ts).
**Source:** [Hypermedia routes](../../apps/hypermedia/start/routes/public.ts), [API routes](../../apps/api/start/routes/public.ts).
**Coverage:** [Invitation functional tests](../../apps/api/tests/functional/account_invitations.spec.ts); this link identifies source behavior coverage, not runtime verification of these docs.
**Verification:** Released-package browser suites exercise invitation links and acceptance; see the [verification record](../REFERENCE.md#released-integration-verification) for API coverage and released-package limits.

## Acceptance criteria

| Field                                                            | Control                      | Required/default/conditions                                                                             |
| ---------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| Full name (visible label; API key `fullName`)                    | Text input / JSON string     | Optional; trimmed; maximum 255 characters.                                                              |
| Password (visible label; API key `password`)                     | Password input / JSON string | Required; 8–256 characters.                                                                             |
| Confirm password (visible label; API key `passwordConfirmation`) | Password input / JSON string | Required; must match Password.                                                                          |
| Token                                                            | Link / URL parameter         | Required; valid, unexpired, unused; invited email is displayed from the invitation and is not editable. |

- Browser inspects the invitation before rendering the form. API `GET` returns invitation details for a valid token; proof responses use no-store/no-referrer headers.
- Valid acceptance creates the invited account and team membership with the role attached to the invitation. Browser redirects to sign-in; API returns `201` with user ID, email, and verification state.
- Invalid, expired, used, or concurrently consumed token does not create a second account or membership. Browser GET inspection renders an unusable-invitation page; API GET returns invalid-token proof failure; Hypermedia invalid POST redirects to sign-in, while Inertia POST follows the proof-recovery fallback and flashes invalid-link feedback; API returns `E_ACCOUNT_KIT_INVALID_TOKEN` proof failure.
- Invalid-page recovery: Hypermedia shows the unavailable invitation with no recovery control on that page; React and Vue offer **Sign in**.
- If a recognized delivery or post-commit failure follows committed acceptance, the browser logs it and still reports the account ready; API logs it and returns `202` with `accepted: true`.

- Delivery availability follows the [supplied proof-delivery boundary](../REFERENCE.md#proof-delivery-boundary): browser development links are in the app’s private mailbox, and the API records notices in private process memory and logs delivery metadata in development; no supplied adapter proves inbox delivery.
- The generated browser invitation link places its token in the route path; deployment log handling is described in the [browser proof URL and host logging boundary](../REFERENCE.md#browser-proof-url-and-host-logging-boundary).

- In the Inertia React starter, inspection keeps the browser’s signed-in identity. After a successful completion, including a recognized follow-up failure after commit, the starter revokes the browser’s prior managed sign-in when present and returns to the **Sign in** page. This applies even when the proof belongs to a different account. See the [starter proof session flow](../REFERENCE.md#inertia-react-starter-proof-completion).

## User flow

```mermaid
flowchart TD
    A["Open the invitation link"] --> Z{"Account Kit blocker permits this request?"}
    Z -->|No, during support mode| Z1["Request is refused; end support mode, then reopen the link"]
    Z -->|Yes| B["See whether it is available and which address it is for"]
    B --> C{"Invitation valid on opening?"}
    C -->|Browser: no| D["See unavailable invitation; Inertia offers Sign in, Hypermedia has no page recovery control"]
    C -->|API: no| K["Receive invalid-token refusal"]
    C -->|Yes| E["Enter optional name and matching password fields"]
    E --> F["Submit invitation acceptance"]
    F --> G{"Invitation still valid when submitted?"}
    G -->|No| H["Hypermedia returns to sign-in; Inertia uses invalid-link recovery; API refuses the token"]
    G -->|Yes| I["See that the account is ready and sign in"]
```

## Code flow

```mermaid
flowchart TD
    A["Request invitation route"] --> Z["Account Kit blocker"]
    Z -->|Allowed GET| B["Controller inspects with invitations.inspect"]
    Z -->|Blocked during support mode| Z1["Refuse before invitation inspection or acceptance"]
    B --> C{"Valid invitation?"}
    C -->|No| D["Render unavailable form / sendProofFailure E_ACCOUNT_KIT_INVALID_TOKEN"]
    C -->|Yes| V["Show proof form or return valid inspection result"]
    Z -->|Allowed POST| E["POST handler validates optional name, password, and confirmation"]
    E --> S{"Starter browser?"}
    S -->|Yes| P["Capture ProofSession.current before calling Account Kit"]
    P --> F["kit.invitations.accept / accountKit.invitations.accept"]
    S -->|Other kits| F
    F --> G{"Result?"}
    G -->|User created| Q{"Calling transport?"}
    G -->|Delivery or post-commit error after commit| SF["Keep the committed change and log the follow-up failure"]
    SF --> Q
    Q -->|Starter browser| SR
    Q -->|Browser examples| H["Redirect to sign-in"]
    Q -->|API| I["API returns 201 account fields or 202 accepted true after follow-up failure"]
    G -->|Invalid POST token| Q2{"Starter browser?"}
    Q2 -->|Other kits| J["Hypermedia redirects to sign-in; Inertia flashes and redirects to proof.fallback; API sendProofFailure returns E_ACCOUNT_KIT_INVALID_TOKEN"]
    Q2 -->|Yes| ST["ExceptionHandler.handle flashes and redirects to the safe fallback"]
    SR["Revoke captured ProofSession, flash history clear and redirect to session.create"]
```

**Code references:** [Hypermedia invitation routes](../../apps/hypermedia/start/routes/public.ts), [Hypermedia controller](../../apps/hypermedia/app/controllers/invitations_controller.ts), [Hypermedia validator](../../apps/hypermedia/app/validators/team.ts), [API invitation routes](../../apps/api/start/routes/public.ts), [API controller](../../apps/api/app/controllers/invitations_controller.ts), [API validator](../../apps/api/app/validators/account_kit.ts), [Proof response headers](../../apps/api/app/services/http_responses.ts), [Invitation functional tests](../../apps/api/tests/functional/account_invitations.spec.ts), [Inertia React controller](../../apps/inertia-react/app/controllers/invitations_controller.ts), [Inertia Vue controller](../../apps/inertia-vue/app/controllers/invitations_controller.ts), [Hypermedia token page](../../apps/hypermedia/resources/views/pages/auth/accept_invitation.edge), [React token page](../../apps/inertia-react/inertia/pages/auth/accept_invitation.tsx), [Vue token page](../../apps/inertia-vue/inertia/pages/auth/accept_invitation.vue), [Inertia invalid-proof fallback](../../apps/inertia-react/app/services/token_page_headers.ts), [React exception handler](../../apps/inertia-react/app/exceptions/handler.ts), [Vue exception handler](../../apps/inertia-vue/app/exceptions/handler.ts), [starter proof route](../../starters/inertia-react/start/routes/public.ts), [starter controller](../../starters/inertia-react/app/controllers/invitations_controller.ts), [prior sign-in handling](../../starters/inertia-react/app/services/proof_session.ts), [starter proof recovery](../../starters/inertia-react/app/exceptions/handler.ts), [starter functional coverage](../../starters/inertia-react/tests/functional/invitations.spec.ts).
