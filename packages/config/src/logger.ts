import { type LevelWithSilent, type Logger, pino, stdSerializers } from 'pino'
import { scrubDeep, scrubText } from './scrub.ts'

export type { Logger }

// Fields of a database error that carry row values: a `pg` error's `detail` ("Failing row
// contains (...)") and `where`, and a Drizzle query error's `params` (#124).
const rowValueFields = new Set(['detail', 'where', 'params'])

// At any depth, so an error nested in another (`aggregateErrors`) loses them too; a cycle stops
// at the object met again (issue 164).
function withoutRowValues(
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (!value || typeof value !== 'object') return value
  if (seen.has(value)) return '[circular]'
  seen.add(value)
  const kept = Array.isArray(value)
    ? value.map((v) => withoutRowValues(v, seen))
    : Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => !rowValueFields.has(key))
          .map(([key, v]) => [key, withoutRowValues(v, seen)]),
      )
  seen.delete(value)
  return kept
}

function serializeError(error: Error): Record<string, unknown> {
  return scrubDeep(
    withoutRowValues(stdSerializers.err(error)) as Record<string, unknown>,
  )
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
    // A password, token, secret, cookie or authorization field is redacted at any depth.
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
