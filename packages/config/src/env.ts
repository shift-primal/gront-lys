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

// The web app signs people in (spec 0006). BETTER_AUTH_SECRET signs cookies and tokens and seeds
// the throttle's keyed hashes; BETTER_AUTH_URL is the public origin used in links.
// Plain http only on the local machine: cookies and reset links assume https everywhere else.
const localHosts: readonly string[] = ['localhost', '127.0.0.1', '[::1]']

export const authEnvSchema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }).refine(
    (url) => {
      const { protocol, hostname } = new URL(url)
      return protocol === 'https:' || localHosts.includes(hostname)
    },
    { message: 'must use https unless the host is localhost' },
  ),
})

export type AuthEnv = z.infer<typeof authEnvSchema>

// The worker sends email (spec 0006, AC-15): to files in dev and test, nowhere in production
// until #9 adds SES. Production refuses `outbox`, so a deploy never writes mail to disk.
export const emailEnvSchema = z
  .object({
    NODE_ENV: z.string().optional(),
    EMAIL_TRANSPORT: z.enum(['outbox', 'disabled']),
    OUTBOX_DIR: z.string().min(1).default('.outbox'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.EMAIL_TRANSPORT === 'outbox') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_TRANSPORT'],
        message: 'outbox is for dev and test, not production',
      })
    }
  })

export type EmailEnv = z.infer<typeof emailEnvSchema>
