import env from '#start/env'
import { defineConfig } from '@kevinjohn/adonisjs-account-admission'
import { fromAdmissionNotification } from '@kevinjohn/adonisjs-audit-log/adapters'
import { admissionAuthorize } from '#services/account_kit_authorization'

// Comma-separated, for example `example.com,example.org`; unset leaves the domain requirement off.
const domains = (env.get('ACCOUNT_KIT_ADMISSION_DOMAINS') ?? '')
  .split(',')
  .map((domain) => domain.trim())
  .filter(Boolean)

export default defineConfig({
  ...(domains.length > 0 ? { domains: { allowed: domains } } : {}),
  invitation: { required: true },
  approval: { required: true, authorize: admissionAuthorize },
  onEvent: async (notification) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAdmissionNotification(notification))
  },
})
