# Masquerade with Access Control

Team routes should resolve membership for the effective account, so an operator acting as a team member sees that account’s team pages and permissions. A team rename may opt into masquerade mutations, while invitations remain tied to the signed-in account and its raw membership.

## Resolve team membership for the effective account

The default guard is `web_effective`, so `middleware.auth()` authenticates as the masqueraded target when a mode is active. Then `scope` loads that account’s membership for `:scopeId` and refuses access if none exists; after masquerade stops, the operator needs their own membership.

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/routes/teams.ts -->
```ts
    // Teams send invitation email, so they need a confirmed address. `scope` runs after
    // authentication: it loads the membership of `:scopeId`, or refuses with
    // E_ACCESS_CONTROL_FORBIDDEN (403).
    router
      .group(() => {
        router.get('teams/:scopeId', [controllers.Teams, 'show']).as('teams.show')
        // An operator masquerading with Can edit may rename a team the target can write.
        router
          .post('teams/:scopeId', [controllers.Teams, 'update'])
          .as('teams.update')
          .use(allowMutation())
      })
      .use([middleware.auth(), middleware.verified(), middleware.scope()])
```

<!-- prettier-ignore-end -->

## Keep team permissions in force

`allowMutation()` permits the rename during an editable masquerade; it does not grant team permission. Access Control authorizes `team:write` before saving, so only editors and higher can rename.

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/app/controllers/teams_controller.ts -->
```ts
  /** Renaming needs `team:write`: editors and above. */
  async update({
    auth,
    bouncer,
    masqueradeAuditFields,
    params,
    request,
    response,
    session,
  }: HttpContext) {
    await bouncer.authorize('team:write')
    const { name } = await request.validateUsing(teamValidator)
    const user = auth.getUserOrFail()
    const auditEvent = withMasqueradeContext(
      {
        action: 'team.renamed',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'user', id: user.id },
        scope: { type: 'team', id: params.scopeId },
        subject: { type: 'team', id: params.scopeId },
        requestId: request.id(),
        metadata: { name },
      },
      await masqueradeAuditFields()
    )
    const team = await new TransactionManager(db).run(async (trx) => {
      const existing = await Team.query({ client: trx }).where('id', params.scopeId).firstOrFail()
      existing.name = name
      await existing.save()
      await auditLog.record(auditEvent, { client: trx })
      return existing
    })
    session.flash('success', 'Team renamed.')
    return response.redirect().toRoute('teams.show', { scopeId: team.id })
  }
```

<!-- prettier-ignore-end -->

## Keep invitations on the raw account

Invitation routes deliberately select the raw `web` guard and run the scope middleware against that account’s membership. Account Kit sends the invitation as that raw actor; `accountKitBlocker()` prevents invitation work while masquerading.

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/routes/teams.ts -->
```ts
    // Invitations manage the signed-in account and use its raw membership.
    router
      .post('teams/:scopeId/invitations', [controllers.TeamInvitations, 'store'])
      .as('team_invitations.store')
      .use([
        middleware.accountKitBlocker(),
        middleware.auth({ guards: ['web'] }),
        middleware.verified(),
        middleware.scope(),
      ])
```

<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/app/controllers/team_invitations_controller.ts -->
```ts
    const actor = auth.getUserOrFail()
    const { email, role } = await request.validateUsing(teamInvitationValidator)
    try {
      await kit.invitations.send({ actorId: actor.id, email, role, scope: String(params.scopeId) })
```

<!-- prettier-ignore-end -->

The Hypermedia, Inertia React and Inertia Vue apps use session-based effective guards. Their team rename and deleted-account restore forms send the context token the page was rendered with as `_masqueradeContext`: the Hypermedia [form component](../../apps/hypermedia/resources/views/components/form/index.edge) renders `masqueradeContextField()`, and the Inertia pages render a [hidden field](../../apps/inertia-react/inertia/components/masquerade_context_field.tsx). A missing token (`428`) or one from before masquerade started or stopped (`409`) refuses the write, and the [exception handler](../../apps/hypermedia/app/exceptions/handler.ts) explains why in a flash message. A missing token sends the browser back to the page. A stale token sends it to the dashboard, because the page may belong to an account the current mode cannot open. The old input is never replayed. The API combined example uses bearer-token authentication: its scoped team reads and renames require the token's `masquerade` ability and current context, read from `GET /masquerade` and refreshed after mode changes, in `X-Masquerade-Context` on `PATCH` renames.

The integration tests exercise this recipe in [API](../../apps/api/tests/functional/masquerade_access_control.spec.ts), [Hypermedia](../../apps/hypermedia/tests/functional/masquerade_access_control.spec.ts), [React](../../apps/inertia-react/tests/functional/masquerade_access_control.spec.ts) and [Vue](../../apps/inertia-vue/tests/functional/masquerade_access_control.spec.ts).
