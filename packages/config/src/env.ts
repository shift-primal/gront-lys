import { z } from 'zod'

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ })

export const serverEnvSchema = z
  .object({
    APP_ENV: z.enum(['local', 'preview', 'production']),
    APP_URL: z.url(),
    DATABASE_URL: postgresUrl,
    DATABASE_URL_PLATFORM: postgresUrl,
    DATABASE_URL_UNPOOLED: postgresUrl,
    SENTRY_DSN: z
      .url()
      .optional()
      .or(z.literal('').transform(() => undefined)),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== 'local' && !env.SENTRY_DSN) {
      ctx.addIssue({
        code: 'custom',
        path: ['SENTRY_DSN'],
        message: 'required outside local',
      })
    }
    if (env.DATABASE_URL === env.DATABASE_URL_UNPOOLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message:
          'must be the pooled endpoint, not the same as DATABASE_URL_UNPOOLED',
      })
    }
    if (
      env.DATABASE_URL_PLATFORM === env.DATABASE_URL ||
      env.DATABASE_URL_PLATFORM === env.DATABASE_URL_UNPOOLED
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL_PLATFORM'],
        message:
          'must be the gront_lys_platform role, not the same as DATABASE_URL or DATABASE_URL_UNPOOLED',
      })
    }
  })

export type ServerEnv = z.infer<typeof serverEnvSchema>

export class EnvError extends Error {
  override name = 'EnvError'
}

export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined> = process.env,
): z.infer<T> {
  const result = schema.safeParse(source)
  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    )
    throw new EnvError(`Invalid environment:\n${lines.join('\n')}`)
  }
  return result.data
}
