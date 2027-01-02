import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'notes.index': { paramsTuple?: []; params?: {} }
    'notes.store': { paramsTuple?: []; params?: {} }
    'reading_items.index': { paramsTuple?: []; params?: {} }
    'reading_items.store': { paramsTuple?: []; params?: {} }
    'secure_notes.edit': { paramsTuple?: []; params?: {} }
    'secure_notes.confirm': { paramsTuple?: []; params?: {} }
    'secure_notes.update': { paramsTuple?: []; params?: {} }
    'email_verifications.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'email_verifications.update': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'password_resets.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'password_resets.update': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'email_changes.confirm': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'email_changes.complete': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'invitations.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'invitations.update': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'new_account.store': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'session.store': { paramsTuple?: []; params?: {} }
    'password_resets.create': { paramsTuple?: []; params?: {} }
    'password_resets.store': { paramsTuple?: []; params?: {} }
    'dashboard.show': { paramsTuple?: []; params?: {} }
    'email_verifications.store': { paramsTuple?: []; params?: {} }
    'profile.edit': { paramsTuple?: []; params?: {} }
    'profile.update': { paramsTuple?: []; params?: {} }
    'passwords.edit': { paramsTuple?: []; params?: {} }
    'passwords.update': { paramsTuple?: []; params?: {} }
    'email_changes.edit': { paramsTuple?: []; params?: {} }
    'email_changes.store': { paramsTuple?: []; params?: {} }
    'email_changes.cancel': { paramsTuple?: []; params?: {} }
    'dashboard.protected': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'teams.index': { paramsTuple?: []; params?: {} }
    'teams.store': { paramsTuple?: []; params?: {} }
    'teams.show': { paramsTuple: [ParamValue]; params: {'scopeId': ParamValue} }
    'teams.update': { paramsTuple: [ParamValue]; params: {'scopeId': ParamValue} }
    'team_invitations.store': { paramsTuple: [ParamValue]; params: {'scopeId': ParamValue} }
    'account_deletion.show': { paramsTuple?: []; params?: {} }
    'account_deletion.destroy': { paramsTuple?: []; params?: {} }
    'deleted_users.index': { paramsTuple?: []; params?: {} }
    'deleted_users.restore': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'masquerade_accounts.index': { paramsTuple?: []; params?: {} }
    'masquerade_form.status': { paramsTuple?: []; params?: {} }
    'masquerade_form.start': { paramsTuple?: []; params?: {} }
    'masquerade_form.stop': { paramsTuple?: []; params?: {} }
  }
  GET: {
    'notes.index': { paramsTuple?: []; params?: {} }
    'reading_items.index': { paramsTuple?: []; params?: {} }
    'secure_notes.edit': { paramsTuple?: []; params?: {} }
    'email_verifications.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'password_resets.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'email_changes.confirm': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'invitations.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'password_resets.create': { paramsTuple?: []; params?: {} }
    'dashboard.show': { paramsTuple?: []; params?: {} }
    'profile.edit': { paramsTuple?: []; params?: {} }
    'passwords.edit': { paramsTuple?: []; params?: {} }
    'email_changes.edit': { paramsTuple?: []; params?: {} }
    'dashboard.protected': { paramsTuple?: []; params?: {} }
    'teams.index': { paramsTuple?: []; params?: {} }
    'teams.show': { paramsTuple: [ParamValue]; params: {'scopeId': ParamValue} }
    'account_deletion.show': { paramsTuple?: []; params?: {} }
    'deleted_users.index': { paramsTuple?: []; params?: {} }
    'masquerade_accounts.index': { paramsTuple?: []; params?: {} }
    'masquerade_form.status': { paramsTuple?: []; params?: {} }
  }
  HEAD: {
    'notes.index': { paramsTuple?: []; params?: {} }
    'reading_items.index': { paramsTuple?: []; params?: {} }
    'secure_notes.edit': { paramsTuple?: []; params?: {} }
    'email_verifications.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'password_resets.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'email_changes.confirm': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'invitations.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'password_resets.create': { paramsTuple?: []; params?: {} }
    'dashboard.show': { paramsTuple?: []; params?: {} }
    'profile.edit': { paramsTuple?: []; params?: {} }
    'passwords.edit': { paramsTuple?: []; params?: {} }
    'email_changes.edit': { paramsTuple?: []; params?: {} }
    'dashboard.protected': { paramsTuple?: []; params?: {} }
    'teams.index': { paramsTuple?: []; params?: {} }
    'teams.show': { paramsTuple: [ParamValue]; params: {'scopeId': ParamValue} }
    'account_deletion.show': { paramsTuple?: []; params?: {} }
    'deleted_users.index': { paramsTuple?: []; params?: {} }
    'masquerade_accounts.index': { paramsTuple?: []; params?: {} }
    'masquerade_form.status': { paramsTuple?: []; params?: {} }
  }
  POST: {
    'notes.store': { paramsTuple?: []; params?: {} }
    'reading_items.store': { paramsTuple?: []; params?: {} }
    'secure_notes.confirm': { paramsTuple?: []; params?: {} }
    'secure_notes.update': { paramsTuple?: []; params?: {} }
    'email_verifications.update': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'password_resets.update': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'email_changes.complete': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'invitations.update': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'new_account.store': { paramsTuple?: []; params?: {} }
    'session.store': { paramsTuple?: []; params?: {} }
    'password_resets.store': { paramsTuple?: []; params?: {} }
    'email_verifications.store': { paramsTuple?: []; params?: {} }
    'profile.update': { paramsTuple?: []; params?: {} }
    'passwords.update': { paramsTuple?: []; params?: {} }
    'email_changes.store': { paramsTuple?: []; params?: {} }
    'email_changes.cancel': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'teams.store': { paramsTuple?: []; params?: {} }
    'teams.update': { paramsTuple: [ParamValue]; params: {'scopeId': ParamValue} }
    'team_invitations.store': { paramsTuple: [ParamValue]; params: {'scopeId': ParamValue} }
    'account_deletion.destroy': { paramsTuple?: []; params?: {} }
    'deleted_users.restore': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'masquerade_form.start': { paramsTuple?: []; params?: {} }
    'masquerade_form.stop': { paramsTuple?: []; params?: {} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}