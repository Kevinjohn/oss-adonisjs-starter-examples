import { defineConfig } from '@kevinjohn/adonisjs-audit-log'

export default defineConfig({
  tableName: 'audit_events',
  defaultRetentionDays: 90,
})
