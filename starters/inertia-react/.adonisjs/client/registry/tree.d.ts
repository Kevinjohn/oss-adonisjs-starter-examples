/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  home: typeof routes['home']
  newAccount: {
    create: typeof routes['new_account.create']
    store: typeof routes['new_account.store']
  }
  session: {
    create: typeof routes['session.create']
    store: typeof routes['session.store']
    destroy: typeof routes['session.destroy']
  }
  passwordResets: {
    create: typeof routes['password_resets.create']
    store: typeof routes['password_resets.store']
    edit: typeof routes['password_resets.edit']
    update: typeof routes['password_resets.update']
  }
  emailVerifications: {
    edit: typeof routes['email_verifications.edit']
    update: typeof routes['email_verifications.update']
    store: typeof routes['email_verifications.store']
  }
  emailChanges: {
    confirm: typeof routes['email_changes.confirm']
    complete: typeof routes['email_changes.complete']
    edit: typeof routes['email_changes.edit']
    store: typeof routes['email_changes.store']
    cancel: typeof routes['email_changes.cancel']
  }
  account: typeof routes['account']
  dashboard: typeof routes['dashboard']
  profile: {
    edit: typeof routes['profile.edit']
    update: typeof routes['profile.update']
  }
  passwords: {
    edit: typeof routes['passwords.edit']
    update: typeof routes['passwords.update']
  }
  invitations: {
    edit: typeof routes['invitations.edit']
    update: typeof routes['invitations.update']
  }
  teams: {
    index: typeof routes['teams.index']
    store: typeof routes['teams.store']
    show: typeof routes['teams.show']
    update: typeof routes['teams.update']
  }
  teamInvitations: {
    store: typeof routes['team_invitations.store']
  }
  accountDeletion: {
    show: typeof routes['account_deletion.show']
    destroy: typeof routes['account_deletion.destroy']
  }
  deletedUsers: {
    index: typeof routes['deleted_users.index']
    restore: typeof routes['deleted_users.restore']
  }
  masquerade: {
    accounts: typeof routes['masquerade.accounts']
    status: typeof routes['masquerade.status']
    start: typeof routes['masquerade.start']
    stop: typeof routes['masquerade.stop']
  }
}
