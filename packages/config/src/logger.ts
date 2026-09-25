import { type LevelWithSilent, type Logger, pino } from 'pino'

export type { Logger }

export function createLogger(options: {
  service: 'web' | 'worker' | 'db'
  level?: LevelWithSilent
}): Logger {
  return pino({
    level: options.level ?? 'info',
    base: { service: options.service },
    timestamp: pino.stdTimeFunctions.isoTime,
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
