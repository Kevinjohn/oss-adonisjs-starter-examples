# Masquerade with Account Kit

When Masquerade is combined with Account Kit, register its account blocker and apply it to routes that manage the signed-in account. The blocker refuses these sensitive actions while a mode is active, including edit mode.

## Register the blocker

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/kernel.ts -->
```ts
  accountKitBlocker: () =>
    import('@kevinjohn/adonisjs-masquerade/account-kit/account_blocker_middleware'),
```

<!-- prettier-ignore-end -->

Register this named middleware in the kernel so route groups can apply the Account Kit-aware blocker.

## Protect Account Kit routes

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/routes/account.ts -->
```ts
    router
      .group(() => {
        router.post('email-verification', [controllers.EmailVerifications, 'store'])
        router.get('settings/profile', [controllers.Profile, 'edit'])
        router.post('settings/profile', [controllers.Profile, 'update'])
        router.get('settings/password', [controllers.Passwords, 'edit'])
        router.post('settings/password', [controllers.Passwords, 'update'])
        router.get('settings/email', [controllers.EmailChanges, 'edit'])
        router.post('settings/email', [controllers.EmailChanges, 'store'])
        router.post('settings/email/cancel', [controllers.EmailChanges, 'cancel'])
      })
      .use([middleware.accountKitBlocker(), middleware.auth({ guards: ['web'] })])
```

<!-- prettier-ignore-end -->

Apply the blocker and raw `web` authentication to account settings and other Account Kit operations. The combined specs confirm that protected actions return 403 in view mode and that team creation is also refused in edit mode.

## Keep logout on the raw guard

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/routes/account.ts -->
```ts
    // Logout stays on the raw `web` guard, so an operator can still sign out while masquerading.
    router
      .post('logout', [controllers.Session, 'destroy'])
      .use([middleware.auth({ guards: ['web'] })])
```

<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/app/controllers/session_controller.ts -->
```ts
  async destroy({ auth, response }: HttpContext) {
    await kit.authentication.revokeCredential(
      auth.use('web').forRequest(),
      undefined,
      await auth.use('web').current()
    )
    return response.redirect().toRoute('session.create')
  }
```

<!-- prettier-ignore-end -->

Keep logout outside the blocker group. The native Account Kit guard is the raw `web` guard, so an operator can end their own session during masquerade.

## Preserve middleware order

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/start/kernel.ts -->
```ts
router.use([
  () => import('@adonisjs/core/bodyparser_middleware'),
  () => import('@adonisjs/session/session_middleware'),
  () => import('@adonisjs/auth/initialize_auth_middleware'),
  () => import('@kevinjohn/adonisjs-account-kit/middleware/stale_browser_session'),
  () => import('@kevinjohn/adonisjs-masquerade/masquerade_context_middleware'),
  () => import('#middleware/silent_auth_middleware'),
  () => import('#middleware/share_masquerade_status_middleware'),
  () => import('@adonisjs/shield/shield_middleware'),
  () => import('#middleware/initialize_bouncer_middleware'),
])
```

<!-- prettier-ignore-end -->

Account Kit's stale browser session middleware clears browser state when the raw guard rejects an existing sign-in. It runs before Masquerade context so effective authentication starts with the cleaned session. Configure the raw and effective guards together in [browser auth configuration](../../apps/hypermedia/config/auth.ts).

React and Vue use the same session guards and blocker as Hypermedia. The [API control routes](../../apps/api/start/masquerade_routes.ts) call `runtime.registerRoutes` on the Masquerade service with the raw bearer guard. Account management uses the raw guard and the API's `accountKitAccountBlocker` named middleware.

The integration tests exercise this recipe in [API](../../apps/api/tests/functional/masquerade_account_blocker.spec.ts), [Hypermedia](../../apps/hypermedia/tests/functional/masquerade_account_blocker.spec.ts), [React](../../apps/inertia-react/tests/functional/masquerade_account_blocker.spec.ts) and [Vue](../../apps/inertia-vue/tests/functional/masquerade_account_blocker.spec.ts).

## Configure the masquerade bar

When an operator acts as another account, the apps display the active session in one of three ways.

1. **Built-in bar.** [Hypermedia](../../apps/hypermedia/config/masquerade.ts) uses the package's
   default bar on authenticated HTML pages. The package inserts it automatically. Choose **Exit**
   to end the session and return to the accounts page.
2. **Custom bar.** Restart Hypermedia from `apps/hypermedia` with
   `MASQUERADE_BAR_SOURCE=resources/masquerade_bar pnpm dev`. The app passes that folder to
   `bar.source`. Its [HTML, CSS and JavaScript](../../apps/hypermedia/resources/masquerade_bar)
   provide a neutral bar that inherits the app's light and dark theme variables. The `metaFiles`
   setting below includes the folder in production builds. Unset the variable and restart the app
   to restore the default bar.
3. **Automatic bar disabled.** [Inertia React](../../apps/inertia-react/config/masquerade.ts),
   [Inertia Vue](../../apps/inertia-vue/config/masquerade.ts) and the
   [React starter](../../starters/inertia-react/config/masquerade.ts) set `bar: false` because
   they render their own banners from shared props. The [API](../../apps/api/config/masquerade.ts)
   also disables the bar because it serves JSON.

![Default floating masquerade dock with a red glow pinned to the bottom of the Hypermedia dashboard.](../assets/masquerade-bar/default_bar.png)

_The default bar appears when `MASQUERADE_BAR_SOURCE` is unset._

![Custom ShadCN-styled floating dock masquerade bar in light mode using bar.source.](../assets/masquerade-bar/custom_bar_light.png)

_Custom `bar.source` override (`MASQUERADE_BAR_SOURCE=resources/masquerade_bar`) in light mode._

![Custom ShadCN-styled floating dock masquerade bar in dark mode inheriting app theme tokens.](../assets/masquerade-bar/custom_bar_dark.png)

_The same custom bar automatically adapts to dark mode via the app's CSS custom properties._

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/config/masquerade.ts -->
```ts
  bar: {
    describeTarget: ({ target, targetId }) =>
      target?.user.fullName || target?.user.email || `Account #${targetId}`,
    // The bar otherwise looks for a route named `masquerade.stop`, which this app does not have.
    stopUrl: '/masquerade/stop',
    redirectAfterStop: '/masquerade/accounts',
    ...(process.env.MASQUERADE_BAR_SOURCE ? { source: process.env.MASQUERADE_BAR_SOURCE } : {}),
  },
```

<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->

<!-- source: apps/hypermedia/adonisrc.ts -->
```ts
    {
      pattern: 'resources/masquerade_bar/**',
      reloadServer: false,
    },
```

<!-- prettier-ignore-end -->

<!-- prettier-ignore-start -->

<!-- source: apps/inertia-react/config/masquerade.ts -->
```ts
  // Turn off automatic HTML bar injection because this Inertia React app renders its own
  // framework-native MasqueradeBanner component from shared props.
  bar: false,
```

<!-- prettier-ignore-end -->

## Replay the schema

Each example creates the modes and events tables in separate migrations using the Masquerade v1
schema. Apply future schema changes through new migrations.

- API [modes](../../apps/api/database/migrations/1800000001003_create_masquerade_modes_table.ts)
  and [events](../../apps/api/database/migrations/1800000001004_create_masquerade_events_table.ts)
- Hypermedia [modes](../../apps/hypermedia/database/migrations/1792342558358_create_masquerade_modes_table.ts)
  and [events](../../apps/hypermedia/database/migrations/1792342558359_create_masquerade_events_table.ts)
- React [modes](../../apps/inertia-react/database/migrations/1792342558358_create_masquerade_modes_table.ts)
  and [events](../../apps/inertia-react/database/migrations/1792342558359_create_masquerade_events_table.ts)
- Vue [modes](../../apps/inertia-vue/database/migrations/1792342558358_create_masquerade_modes_table.ts)
  and [events](../../apps/inertia-vue/database/migrations/1792342558359_create_masquerade_events_table.ts)

## Upgrade idle-mode storage

Stop the old application and run `node ace migration:run` before starting these package versions.
Each app includes an append-only `allow_idle_masquerade_mode` migration. It makes
`masquerade_modes.mode_id` nullable and adds `ended_mode_fingerprint`. Idle rows retain a SHA-256
fingerprint of their retired mode ID before that ID is cleared. Active modes, context nonces and
revisions remain unchanged. Downgrading an existing idle row requires a
pre-upgrade backup; the migration refuses to recreate a retired mode ID.
