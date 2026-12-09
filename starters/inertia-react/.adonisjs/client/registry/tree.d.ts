/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  masqueradeAccounts: {
    index: typeof routes['masquerade_accounts.index']
  }
  masqueradeForm: {
    index: typeof routes['masquerade_form.index']
    store: typeof routes['masquerade_form.store']
    destroy: typeof routes['masquerade_form.destroy']
  }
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
  emailChangeConfirmations: {
    edit: typeof routes['email_change_confirmations.edit']
    update: typeof routes['email_change_confirmations.update']
  }
  invitations: {
    edit: typeof routes['invitations.edit']
    update: typeof routes['invitations.update']
  }
  account: typeof routes['account']
  dashboard: typeof routes['dashboard']
  profile: {
    edit: typeof routes['profile.edit']
    update: typeof routes['profile.update']
  }
  emailChanges: {
    edit: typeof routes['email_changes.edit']
    store: typeof routes['email_changes.store']
  }
  pendingEmailChanges: {
    destroy: typeof routes['pending_email_changes.destroy']
  }
  passwords: {
    edit: typeof routes['passwords.edit']
    update: typeof routes['passwords.update']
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
  }
  userRestorations: {
    store: typeof routes['user_restorations.store']
  }
}
