// Runs `node ace masquerade:routes --verify` with the routes reviewed to stay outside the effective
// guard. A new route outside the effective guard fails until you review it and add it here; an
// entry for a route that no longer exists fails too.

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const reviewedOutsideEffectiveGuard = [
  // Public pages and sign-in: no account is acting yet.
  'root GET,HEAD /',
  'root GET,HEAD /signup',
  'root POST /signup',
  'root GET,HEAD /login',
  'root POST /login',
  'root GET,HEAD /forgot-password',
  'root POST /forgot-password',

  // Proof links work for whoever holds the link; Account Kit's blocker refuses them while masquerading.
  'root GET,HEAD /reset-password/:token',
  'root POST /reset-password/:token',
  'root GET,HEAD /verify-email/:token',
  'root POST /verify-email/:token',
  'root GET,HEAD /confirm-email/:token',
  'root POST /confirm-email/:token',
  'root GET,HEAD /invitation/:token',
  'root POST /invitation/:token',

  // The signed-in account manages itself on the raw `web` guard, behind Account Kit's blocker.
  'root POST /email-verification',
  'root GET,HEAD /settings/profile',
  'root POST /settings/profile',
  'root GET,HEAD /settings/email',
  'root POST /settings/email',
  'root POST /settings/email/cancel',
  'root GET,HEAD /settings/password',
  'root POST /settings/password',
  'root GET,HEAD /account/delete',
  'root POST /account/delete',
  'root GET,HEAD /admin/deleted-users',
  'root POST /admin/deleted-users/:id/restore',

  // Teams and invitations belong to the raw account, never to the account being viewed.
  'root GET,HEAD /teams',
  'root POST /teams',
  'root POST /teams/:scopeId/invitations',

  // Operator controls: an operator signs out and picks a target as themselves.
  'root POST /logout',
  'root GET,HEAD /masquerade/accounts',
  // The host's resourceful actions are reviewed here because the package recognizes its own names.
  'root GET,HEAD /masquerade',
  'root POST /masquerade/start',
  'root POST /masquerade/stop',
]

const result = spawnSync(
  process.execPath,
  [
    'ace',
    'masquerade:routes',
    '--verify',
    ...reviewedOutsideEffectiveGuard.flatMap((route) => ['--allow-outside-effective', route]),
  ],
  { cwd: fileURLToPath(new URL('../', import.meta.url)), stdio: 'inherit' }
)

process.exitCode = result.status ?? 1
