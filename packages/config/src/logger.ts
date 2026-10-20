import { type LevelWithSilent, type Logger, pino, stdSerializers } from 'pino'
import { scrubDeep, scrubText } from './scrub.ts'

export type { Logger }

// Fields of a database error that carry row values: a `pg` error's `detail` ("Failing row
// contains (...)") and `where`, and a Drizzle query error's `params` (#124).
const rowValueFields = new Set(['detail', 'where', 'params'])

function serializeError(error: Error): Record<string, unknown> {
  const fields = Object.entries(stdSerializers.err(error)).filter(
    ([key]) => !rowValueFields.has(key),
  )
  return scrubDeep(Object.fromEntries(fields))
}

export function createLogger(options: {
  service: 'web' | 'worker' | 'db'
  level?: LevelWithSilent
}): Logger {
  return pino({
    level: options.level ?? 'info',
    base: { service: options.service },
    timestamp: pino.stdTimeFunctions.isoTime,
    // A `token` query value (a reset link) is scrubbed from every field, from the message, and
    // from a logged error's message and stack (spec 0006), and so are a failed query's row values.
    formatters: { log: (fields) => scrubDeep(fields) },
    serializers: { err: serializeError },
    hooks: {
      logMethod(args, method) {
        const scrubbed = args.map((arg) =>
          typeof arg === 'string' ? scrubText(arg) : arg,
        )
        return method.apply(this, scrubbed as typeof args)
      },
    },
    redact: {
      paths: [
        'req.body',
        'req.headers.cookie',
        'req.headers.authorization',
        'res.headers["set-cookie"]',
        'password',
        'token',
        '*.password',
        '*.token',
      ],
      censor: '[redacted]',
    },
  })
}
