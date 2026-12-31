# Decision gaps

## Reconciled source decisions

- Standalone app and starter verification require complete test results. A successful command exit is insufficient when the Japa summary is missing or incomplete; suites with no passing cases, failures, skipped cases or pending cases are rejected. This operator contract is recorded in [US-OPS-05](operations/us-ops-05-test-kit.md), [US-OPS-08](operations/us-ops-08-validate-contribution.md) and [US-OPS-15](operations/us-ops-15-verify-inertia-react-starter.md). The source and regression tests are linked from the [catalogue source baseline](REFERENCE.md#source-baseline-and-scope).
- The [root README](../README.md) records ownership and release guidance: cookbook and app changes belong in Starter Examples, while package implementation and package checks belong in their respective repositories.
- [Masquerade with Access Control](../docs/cookbook/masquerade-with-access-control.md) documents the implemented effective-account team routes, target permission checks, editable rename marker, and raw-actor invitation boundary. [Soft-delete with Account Kit](../docs/cookbook/soft-delete-with-account-kit.md) documents self-deletion and configured admin recovery.

## Email-change transport difference

The browser kits expose an explicit pending-change cancellation form and route; see [US-ACCOUNT-06](accounts/us-account-06-cancel-email-change.md). The API has no dedicated cancellation route. Its current profile PATCH can cancel a pending address by supplying the confirmed current address, as described in [US-ACCOUNT-05](accounts/us-account-05-request-email-change.md). The repository does not record a target requiring a separate API cancellation endpoint, so the catalogue records the existing route difference without treating endpoint parity as an agreed feature.

## Admission decision credential check

The earlier descriptions in [US-API-17](api/us-api-17-approve-admission.md), [US-API-18](api/us-api-18-reject-admission.md) and [US-API-19](api/us-api-19-revoke-admission.md) said the controller passed a raw actor ID to the package. At the pinned source baseline, `readAdmissionActor({ auth, session })` supplies the raw account ID together with a callback that revalidates the live session or access-token credential under the Account Admission transaction's locks. The catalogue now records that actual handoff and the owner-policy, self-decision and transition checks. This was a documentation correction; no conflicting accepted product target was found.

No other mismatch between a current capability and an explicit accepted product target was identified in the reviewed app routes, cookbook contracts, and repository ownership guidance.

## Inertia React starter boundaries

- The [starter README](../starters/inertia-react/README.md) defines a clean account and team app. Notes, secure notes, reading list, demo seeding and the API-specific journeys remain documented in their runnable examples. The starter has no entry for those actions, no demo fixtures, and no operator email default.
- The starter's account configuration, controller routes and migrations are host-owned. Its setup preview verifies the inline guard provider and reports conflicts on those files. Applying guided setup to the starter is outside the [documented adoption path](../docs/cookbook/adopt-in-existing-app.md#guided-setup-or-application-owned-wiring). The existing-app guided story applies when the inspected app can adopt the generated wiring.
- The operator chooser's 50-row list is the current starter behavior. The final start policy can refuse a candidate. The starter supplies no search or pagination contract.
- A freshly generated app uses a private development mailbox. A production mailer, persistent database, host log redaction and audit retention are [deployment responsibilities](operations/us-ops-18-prepare-inertia-react-deployment.md). The fresh-scaffold smoke test exercises the starter's configured suites.

## Remaining unverified details

- The catalogue records command output and exit codes where the operator stories quote them. The verification matrix reports the current command results.

## Browser journey boundaries

- Password changes revoke other sign-ins. The browser examples expose no separate sign-out-everywhere control.
- Secure-note save is the sole example action that spends a step-up confirmation. The browser journeys test binding to distinct drafts of that action and rejection of a spent confirmation after history navigation.
- The browser team forms assign roles through invitations. The linked journeys follow the owner and an invited editor so they can exercise deletion and restore without breaking the sole-owner constraint.
