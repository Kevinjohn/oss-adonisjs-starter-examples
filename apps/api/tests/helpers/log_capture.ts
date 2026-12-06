import logger from '@adonisjs/core/services/logger'

/** Capture serialized output from the application logger and its request children. */
export function captureApplicationLogs() {
  const pino = logger.use('app').pino
  const key = Object.getOwnPropertySymbols(pino).find(
    (symbol) => symbol.description === 'pino.stream'
  )
  if (!key) throw new Error('The application logger has no Pino destination')
  const stream = (pino as unknown as Record<symbol, { write(value: string): unknown }>)[key]
  const write = stream.write
  const messages: string[] = []
  stream.write = function (value: string) {
    messages.push(value)
    return write.call(this, value)
  }
  return {
    messages,
    restore: () => {
      stream.write = write
    },
  }
}
