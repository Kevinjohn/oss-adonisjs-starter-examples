import env from '#start/env'
import app from '@adonisjs/core/services/app'
import { defineConfig, syncDestination, targets } from '@adonisjs/core/logger'

const proofPath =
  /((?:^|\/)(?:reset-password|verify-email|confirm-email|invitation)\/|(?:^|\/)api\/v1\/auth\/(?:[^/?#]+\/)+)[^/?#]+(?=$|[?#])/i

function redactProofUrl(value: unknown) {
  if (typeof value !== 'string') return '[Redacted]'

  return value.replace(proofPath, '$1[Redacted]').replace(/([?&]token=)[^&#]*/gi, '$1[Redacted]')
}

const loggerConfig = defineConfig({
  /**
   * Default logger name used by ctx.logger and app logger calls.
   */
  default: 'app',

  loggers: {
    app: {
      /**
       * Toggle this logger on/off.
       */
      enabled: true,

      /**
       * Logger name shown in log records.
       */
      name: app.appName,

      /**
       * Minimum level to output (trace, debug, info, warn, error, fatal).
       */
      level: env.get('LOG_LEVEL'),

      /** Keep one-time proof tokens out of URL fields in structured application logs. */
      redact: {
        paths: ['url', 'req.url', 'request.url'],
        censor: redactProofUrl,
      },

      /**
       * Use sync destination in non-production for immediate flush.
       */
      destination: !app.inProduction ? await syncDestination() : undefined,

      /**
       * Configure where logs are written.
       */
      transport: {
        targets: [targets.file({ destination: 1 })],
      },
    },
  },
})

/** Configures application logging and sensitive field redaction. */
export default loggerConfig

/**
 * Inferring types for the list of loggers you have configured
 * in your application.
 */
declare module '@adonisjs/core/types' {
  export interface LoggersList extends InferLoggers<typeof loggerConfig> {}
}
