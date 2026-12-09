/* eslint-disable prettier/prettier */
import type { AdonisEndpoint } from '@tuyau/core/types'
import type { Registry } from './schema.d.ts'
import type { ApiDefinition } from './tree.d.ts'

export type { Route, Path } from './schema.d.ts'

const placeholder: any = {}

const routes = {
  'masquerade_accounts.index': {
    methods: ["GET","HEAD"],
    pattern: '/masquerade/accounts',
    tokens: [[0,"masquerade"],[0,"accounts"]],
    types: placeholder as Registry['masquerade_accounts.index']['types'],
  },
  'masquerade_form.index': {
    methods: ["GET","HEAD"],
    pattern: '/masquerade',
    tokens: [[0,"masquerade"]],
    types: placeholder as Registry['masquerade_form.index']['types'],
  },
  'masquerade_form.store': {
    methods: ["POST"],
    pattern: '/masquerade/start',
    tokens: [[0,"masquerade"],[0,"start"]],
    types: placeholder as Registry['masquerade_form.store']['types'],
  },
  'masquerade_form.destroy': {
    methods: ["POST"],
    pattern: '/masquerade/stop',
    tokens: [[0,"masquerade"],[0,"stop"]],
    types: placeholder as Registry['masquerade_form.destroy']['types'],
  },
  'home': {
    methods: ["GET","HEAD"],
    pattern: '/',
    tokens: [[0,"/"]],
    types: placeholder as Registry['home']['types'],
  },
  'new_account.create': {
    methods: ["GET","HEAD"],
    pattern: '/signup',
    tokens: [[0,"signup"]],
    types: placeholder as Registry['new_account.create']['types'],
  },
  'new_account.store': {
    methods: ["POST"],
    pattern: '/signup',
    tokens: [[0,"signup"]],
    types: placeholder as Registry['new_account.store']['types'],
  },
  'session.create': {
    methods: ["GET","HEAD"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['session.create']['types'],
  },
  'session.store': {
    methods: ["POST"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['session.store']['types'],
  },
  'password_resets.create': {
    methods: ["GET","HEAD"],
    pattern: '/forgot-password',
    tokens: [[0,"forgot-password"]],
    types: placeholder as Registry['password_resets.create']['types'],
  },
  'password_resets.store': {
    methods: ["POST"],
    pattern: '/forgot-password',
    tokens: [[0,"forgot-password"]],
    types: placeholder as Registry['password_resets.store']['types'],
  },
  'password_resets.edit': {
    methods: ["GET","HEAD"],
    pattern: '/reset-password/:token',
    tokens: [[0,"reset-password"],[1,"token"]],
    types: placeholder as Registry['password_resets.edit']['types'],
  },
  'password_resets.update': {
    methods: ["POST"],
    pattern: '/reset-password/:token',
    tokens: [[0,"reset-password"],[1,"token"]],
    types: placeholder as Registry['password_resets.update']['types'],
  },
  'email_verifications.edit': {
    methods: ["GET","HEAD"],
    pattern: '/verify-email/:token',
    tokens: [[0,"verify-email"],[1,"token"]],
    types: placeholder as Registry['email_verifications.edit']['types'],
  },
  'email_verifications.update': {
    methods: ["POST"],
    pattern: '/verify-email/:token',
    tokens: [[0,"verify-email"],[1,"token"]],
    types: placeholder as Registry['email_verifications.update']['types'],
  },
  'email_change_confirmations.edit': {
    methods: ["GET","HEAD"],
    pattern: '/confirm-email/:token',
    tokens: [[0,"confirm-email"],[1,"token"]],
    types: placeholder as Registry['email_change_confirmations.edit']['types'],
  },
  'email_change_confirmations.update': {
    methods: ["POST"],
    pattern: '/confirm-email/:token',
    tokens: [[0,"confirm-email"],[1,"token"]],
    types: placeholder as Registry['email_change_confirmations.update']['types'],
  },
  'invitations.edit': {
    methods: ["GET","HEAD"],
    pattern: '/invitation/:token',
    tokens: [[0,"invitation"],[1,"token"]],
    types: placeholder as Registry['invitations.edit']['types'],
  },
  'invitations.update': {
    methods: ["POST"],
    pattern: '/invitation/:token',
    tokens: [[0,"invitation"],[1,"token"]],
    types: placeholder as Registry['invitations.update']['types'],
  },
  'account': {
    methods: ["GET","HEAD"],
    pattern: '/account',
    tokens: [[0,"account"]],
    types: placeholder as Registry['account']['types'],
  },
  'dashboard': {
    methods: ["GET","HEAD"],
    pattern: '/dashboard',
    tokens: [[0,"dashboard"]],
    types: placeholder as Registry['dashboard']['types'],
  },
  'email_verifications.store': {
    methods: ["POST"],
    pattern: '/email-verification',
    tokens: [[0,"email-verification"]],
    types: placeholder as Registry['email_verifications.store']['types'],
  },
  'profile.edit': {
    methods: ["GET","HEAD"],
    pattern: '/settings/profile',
    tokens: [[0,"settings"],[0,"profile"]],
    types: placeholder as Registry['profile.edit']['types'],
  },
  'profile.update': {
    methods: ["POST"],
    pattern: '/settings/profile',
    tokens: [[0,"settings"],[0,"profile"]],
    types: placeholder as Registry['profile.update']['types'],
  },
  'email_changes.edit': {
    methods: ["GET","HEAD"],
    pattern: '/settings/email',
    tokens: [[0,"settings"],[0,"email"]],
    types: placeholder as Registry['email_changes.edit']['types'],
  },
  'email_changes.store': {
    methods: ["POST"],
    pattern: '/settings/email',
    tokens: [[0,"settings"],[0,"email"]],
    types: placeholder as Registry['email_changes.store']['types'],
  },
  'pending_email_changes.destroy': {
    methods: ["POST"],
    pattern: '/settings/email/cancel',
    tokens: [[0,"settings"],[0,"email"],[0,"cancel"]],
    types: placeholder as Registry['pending_email_changes.destroy']['types'],
  },
  'passwords.edit': {
    methods: ["GET","HEAD"],
    pattern: '/settings/password',
    tokens: [[0,"settings"],[0,"password"]],
    types: placeholder as Registry['passwords.edit']['types'],
  },
  'passwords.update': {
    methods: ["POST"],
    pattern: '/settings/password',
    tokens: [[0,"settings"],[0,"password"]],
    types: placeholder as Registry['passwords.update']['types'],
  },
  'session.destroy': {
    methods: ["POST"],
    pattern: '/logout',
    tokens: [[0,"logout"]],
    types: placeholder as Registry['session.destroy']['types'],
  },
  'teams.index': {
    methods: ["GET","HEAD"],
    pattern: '/teams',
    tokens: [[0,"teams"]],
    types: placeholder as Registry['teams.index']['types'],
  },
  'teams.store': {
    methods: ["POST"],
    pattern: '/teams',
    tokens: [[0,"teams"]],
    types: placeholder as Registry['teams.store']['types'],
  },
  'teams.show': {
    methods: ["GET","HEAD"],
    pattern: '/teams/:scopeId',
    tokens: [[0,"teams"],[1,"scopeId"]],
    types: placeholder as Registry['teams.show']['types'],
  },
  'teams.update': {
    methods: ["PUT","PATCH"],
    pattern: '/teams/:scopeId',
    tokens: [[0,"teams"],[1,"scopeId"]],
    types: placeholder as Registry['teams.update']['types'],
  },
  'team_invitations.store': {
    methods: ["POST"],
    pattern: '/teams/:scopeId/invitations',
    tokens: [[0,"teams"],[1,"scopeId"],[0,"invitations"]],
    types: placeholder as Registry['team_invitations.store']['types'],
  },
  'account_deletion.show': {
    methods: ["GET","HEAD"],
    pattern: '/account/delete',
    tokens: [[0,"account"],[0,"delete"]],
    types: placeholder as Registry['account_deletion.show']['types'],
  },
  'account_deletion.destroy': {
    methods: ["POST"],
    pattern: '/account/delete',
    tokens: [[0,"account"],[0,"delete"]],
    types: placeholder as Registry['account_deletion.destroy']['types'],
  },
  'deleted_users.index': {
    methods: ["GET","HEAD"],
    pattern: '/admin/deleted-users',
    tokens: [[0,"admin"],[0,"deleted-users"]],
    types: placeholder as Registry['deleted_users.index']['types'],
  },
  'user_restorations.store': {
    methods: ["POST"],
    pattern: '/admin/deleted-users/:id/restore',
    tokens: [[0,"admin"],[0,"deleted-users"],[1,"id"],[0,"restore"]],
    types: placeholder as Registry['user_restorations.store']['types'],
  },
} as const satisfies Record<string, AdonisEndpoint>

export { routes }

export const registry = {
  routes,
  $tree: {} as ApiDefinition,
}

declare module '@tuyau/core/types' {
  export interface UserRegistry {
    routes: typeof routes
    $tree: ApiDefinition
  }
}
