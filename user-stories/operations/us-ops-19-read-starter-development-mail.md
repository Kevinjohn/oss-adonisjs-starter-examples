# US-OPS-19 — Read a starter account email locally

As an app developer, I want to open a locally delivered account email so that I can try the account link without configuring an inbox.

**Status:** Operator, available in local development. The starter's preview adapter refuses production.
**Access:** Developer with filesystem access to the generated app's private development mailbox.
**Entry:** Trigger an account notification in the app, then open the newest relevant message in `tmp/mailbox/`.
**Documentation:** [Develop with the starter](../../starters/inertia-react/docs/getting-started.md#develop).
**Source:** [Account Kit notifications](../../starters/inertia-react/config/account_kit.ts), [development mailbox](../../starters/inertia-react/config/development_mailbox.ts).
**Coverage:** [Mailbox behavior](../../starters/inertia-react/tests/unit/test_mailbox.spec.ts) and [reset link journey](../../starters/inertia-react/tests/functional/reset_proof_journey.spec.ts).

## Acceptance criteria

- Account Kit's development adapter writes one text file per message under `tmp/mailbox/`. The preview shows its recipient, sender, subject and message contents. Select the newest message for the intended recipient and action. Tests use a separate `tmp/mailbox-test/` directory.
- Use the link from the message for the appropriate verification, password reset, email-change or invitation story. Opening the preview file alone does not consume any proof.
- The writer checks the directory's privacy before delivery. A rejected directory raises a delivery error. Correct the directory access and use the owning account flow to request or resend a link when that flow allows it.

## User flow

```mermaid
flowchart TD
    A["Trigger an account notification while developing locally"] --> B{"Did a matching private preview appear?"}
    B -->|Yes| C["Open the newest matching file in tmp/mailbox"]
    C --> D["Follow the account link in the browser"]
    B -->|No| E["Check delivery and mailbox access, then request again if allowed"]
```

## Code flow

Scope: The configured account notification adapter through the local file. The individual account or invitation story owns what happens when the link is opened.

```mermaid
flowchart TD
    A["An Account Kit action invokes the configured notify callback"] --> B["createDevelopmentNotifications wires createMailNotifications to DevelopmentMailbox"]
    B --> C["DevelopmentMailbox.sendLater captures the message fields"]
    C --> D{"preparePrivateMailbox accepts the owner-only directory?"}
    D -->|No| E["Raise an error to the calling notification action"]
    D -->|Yes| F["Write one private text file containing the delivered link"]
    F --> G["Developer opens the file and uses the link in the owning proof flow"]
```

**Code references:** [Account Kit notify and path links](../../starters/inertia-react/config/account_kit.ts), [private directory and file writer](../../starters/inertia-react/config/development_mailbox.ts), [reset request](../../starters/inertia-react/app/controllers/password_resets_controller.ts), [test mailbox reader](../../starters/inertia-react/tests/helpers/mailbox.ts), [complete a reset](../accounts/us-account-09-complete-password-reset.md), [adopt a production transport](us-ops-18-prepare-inertia-react-deployment.md).
