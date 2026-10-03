import { type LevelWithSilent, type Logger, pino } from 'pino'
import { scrubDeep } from './scrub.ts'

export type { Logger }

export function createLogger(options: {
  service: 'web' | 'worker' | 'db'
  level?: LevelWithSilent
}): Logger {
  return pino({
    level: options.level ?? 'info',
    base: { service: options.service },
    timestamp: pino.stdTimeFunctions.isoTime,
    // A `token` query value (a reset link) is scrubbed from every field (spec 0006).
    formatters: { log: (fields) => scrubDeep(fields) },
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
