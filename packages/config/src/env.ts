import { z } from 'zod'

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ })

// What the web process shows outside itself: the browser's Sentry config and release, the
// public origin, and the deployed commit `/api/health` names. Part of the server env, so boot
// checks it with the rest; read alone where a page or route needs it (issue 164).
const publicEnvShape = {
  APP_ENV: z.enum(['development', 'staging', 'production']),
  APP_URL: z.url(),
  SENTRY_DSN: z
    .url()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Railway's own: the deployed commit, Sentry's release (spec 0012, AC-9).
  RAILWAY_GIT_COMMIT_SHA: z
    .string()
    .optional()
    .transform((value) => value || undefined),
}

export const publicEnvSchema = z.object(publicEnvShape)

export type PublicEnv = z.infer<typeof publicEnvSchema>

export const serverEnvSchema = z
  .object({
    ...publicEnvShape,
    DATABASE_URL: postgresUrl,
    DATABASE_URL_PLATFORM: postgresUrl,
    DATABASE_URL_UNPOOLED: postgresUrl,
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== 'development' && !env.SENTRY_DSN) {
      ctx.addIssue({
        code: 'custom',
        path: ['SENTRY_DSN'],
        message: 'required outside development',
      })
    }
    if (env.DATABASE_URL === env.DATABASE_URL_UNPOOLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message:
          'must be the gront_lys_app role, not the same as DATABASE_URL_UNPOOLED',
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

// The request header that carries the client IP for the sign in throttle and the account events
// (spec 0012, AC-25). Railway's edge sets `x-real-ip`; behind Cloudflare's proxy that is
// Cloudflare's own address and the client is in `cf-connecting-ip`. Set per environment, by
// whether its domain is proxied by Cloudflare (docs/runbooks/bootstrap-environment.md, step 8).
export const clientIpEnvSchema = z.object({
  CLIENT_IP_HEADER: z
    .enum(['x-real-ip', 'cf-connecting-ip'])
    .default('x-real-ip'),
})

export type ClientIpEnv = z.infer<typeof clientIpEnvSchema>

export const authEnvSchema = z.object({
  ...clientIpEnvSchema.shape,
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z
    .url({ protocol: /^https?$/ })
    .refine(
      (url) => {
        const { protocol, hostname } = new URL(url)
        return protocol === 'https:' || localHosts.includes(hostname)
      },
      { message: 'must use https unless the host is localhost' },
    )
    // Links are built on it as `${origin}/path`, and invite links drop any path (issue 161).
    .refine((url) => new URL(url).origin === url, {
      message: 'must be a bare origin, with no path or trailing slash',
    }),
})

export type AuthEnv = z.infer<typeof authEnvSchema>

// The worker's nightly retention (spec 0024): `apply` pseudonymises leavers and purges closed
// schools once their five years are over, `report` only logs what it would do, `off` skips it.
// Production stays on `report` until the owner turns it on (spec 0024, AC-8).
export const retentionEnvSchema = z.object({
  RETENTION_MODE: z.enum(['off', 'report', 'apply']).default('report'),
})

export type RetentionEnv = z.infer<typeof retentionEnvSchema>

// The sender: `Grønt Lys <ikke-svar@<product domain>>`, a display name and an address.
const emailFrom = z
  .string()
  .regex(/^[^<>]+ <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>$/, {
    message: 'must look like "Grønt Lys <ikke-svar@example.no>"',
  })
  .transform((value) => {
    const at = value.lastIndexOf('<')
    return { name: value.slice(0, at).trim(), email: value.slice(at + 1, -1) }
  })

// The worker sends email (spec 0006; spec 0009, AC-7): to files in development and tests,
// nowhere in staging and in production until the product domain exists, then through Mailjet.
// Production refuses `outbox`, so a deploy never writes mail to disk (spec 0012, AC-7); `mailjet`
// refuses to boot without its sender and API pair.
export const emailEnvSchema = z
  .discriminatedUnion('EMAIL_TRANSPORT', [
    z.object({
      APP_ENV: z.string().optional(),
      EMAIL_TRANSPORT: z.literal('outbox'),
      OUTBOX_DIR: z.string().min(1).default('.outbox'),
    }),
    z.object({
      APP_ENV: z.string().optional(),
      EMAIL_TRANSPORT: z.literal('disabled'),
    }),
    z.object({
      APP_ENV: z.string().optional(),
      EMAIL_TRANSPORT: z.literal('mailjet'),
      EMAIL_FROM: emailFrom,
      MAILJET_API_KEY: z.string().min(1),
      MAILJET_API_SECRET: z.string().min(1),
    }),
  ])
  .superRefine((env, ctx) => {
    if (env.APP_ENV === 'production' && env.EMAIL_TRANSPORT === 'outbox') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_TRANSPORT'],
        message: 'outbox is for development and tests, not production',
      })
    }
  })

export type EmailEnv = z.infer<typeof emailEnvSchema>

// The web app takes Mailjet's events (spec 0009, AC-6, AC-7): basic auth `mailjet:<secret>`.
// Without the secret the route answers 404, so development and staging take no events.
export const emailEventsEnvSchema = z.object({
  MAILJET_WEBHOOK_SECRET: z
    .string()
    .min(32)
    .optional()
    .or(z.literal('').transform(() => undefined)),
})

export type EmailEventsEnv = z.infer<typeof emailEventsEnvSchema>

// The web app only needs to know whether email is on at all, to show or disable the buttons
// that queue one (spec 0010, AC-12). The worker owns the transport's own settings. Unset means
// off, so an environment with no mail never offers them.
export const emailOnEnvSchema = z.object({
  EMAIL_TRANSPORT: z
    .enum(['outbox', 'disabled', 'mailjet'])
    .optional()
    .or(z.literal('').transform(() => undefined))
    .transform((value) => value ?? 'disabled'),
})

export type EmailOnEnv = z.infer<typeof emailOnEnvSchema>
