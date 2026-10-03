import { type LevelWithSilent, type Logger, pino, stdSerializers } from 'pino'
import { scrubDeep, scrubTokens } from './scrub.ts'

export type { Logger }

export function createLogger(options: {
  service: 'web' | 'worker' | 'db'
  level?: LevelWithSilent
}): Logger {
  return pino({
    level: options.level ?? 'info',
    base: { service: options.service },
    timestamp: pino.stdTimeFunctions.isoTime,
    // A `token` query value (a reset link) is scrubbed from every field, from the message, and
    // from a logged error's message and stack (spec 0006).
    formatters: { log: (fields) => scrubDeep(fields) },
    serializers: {
      err: (error: Error) => scrubDeep(stdSerializers.err(error)),
    },
    hooks: {
      logMethod(args, method) {
        const scrubbed = args.map((arg) =>
          typeof arg === 'string' ? scrubTokens(arg) : arg,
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
