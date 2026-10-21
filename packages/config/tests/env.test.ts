import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  authEnvSchema,
  clientIpEnvSchema,
  EnvError,
  emailEnvSchema,
  emailEventsEnvSchema,
  parseEnv,
  retentionEnvSchema,
  serverEnvSchema,
} from '../src/env.ts'

const pooled =
  'postgresql://app:s3cret-pw@ep-x-pooler.eu-central-1.aws.neon.tech/db?sslmode=verify-full'
const direct =
  'postgresql://app:s3cret-pw@ep-x.eu-central-1.aws.neon.tech/db?sslmode=verify-full'
const platform =
  'postgresql://platform:s3cret-pw@ep-x-pooler.eu-central-1.aws.neon.tech/db?sslmode=verify-full'

const production = {
  APP_ENV: 'production',
  APP_URL: 'https://grontlys.example.no',
  DATABASE_URL: pooled,
  DATABASE_URL_PLATFORM: platform,
  DATABASE_URL_UNPOOLED: direct,
  SENTRY_DSN: 'https://key@o1.ingest.de.sentry.io/1',
}

function parse(source: Record<string, string | undefined>) {
  return parseEnv(serverEnvSchema, source)
}

function errorOf(source: Record<string, string | undefined>): EnvError {
  try {
    parse(source)
  } catch (error) {
    if (error instanceof EnvError) return error
    throw error
  }
  throw new Error('expected parseEnv to throw')
}

describe('parseEnv with serverEnvSchema', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('accepts a complete production env and defaults LOG_LEVEL to info', () => {
    const env = parse(production)

    expect(env).toMatchObject({
      APP_ENV: 'production',
      DATABASE_URL: pooled,
      LOG_LEVEL: 'info',
    })
  })

  it('reads process.env when no source is given', () => {
    for (const [key, value] of Object.entries(production)) {
      vi.stubEnv(key, value)
    }
    vi.stubEnv('LOG_LEVEL', 'debug')

    expect(parseEnv(serverEnvSchema).LOG_LEVEL).toBe('debug')
  })

  it.each(['production', 'staging'])(
    'requires SENTRY_DSN when APP_ENV is %s',
    (appEnv) => {
      const error = errorOf({
        ...production,
        APP_ENV: appEnv,
        SENTRY_DSN: undefined,
      })

      expect(error.message).toContain(
        'SENTRY_DSN: required outside development',
      )
    },
  )

  it('treats an empty SENTRY_DSN as missing outside development', () => {
    const error = errorOf({ ...production, SENTRY_DSN: '' })

    expect(error.message).toContain('SENTRY_DSN')
  })

  it('lets development run without Sentry, turning an empty DSN into undefined', () => {
    const env = parse({ ...production, APP_ENV: 'development', SENTRY_DSN: '' })

    expect(env.SENTRY_DSN).toBeUndefined()
  })

  it('rejects the same URL for the app and owner connection', () => {
    const error = errorOf({ ...production, DATABASE_URL: direct })

    expect(error.message).toContain(
      'DATABASE_URL: must be the gront_lys_app role',
    )
  })

  it.each([
    ['DATABASE_URL', pooled],
    ['DATABASE_URL_UNPOOLED', direct],
  ])('rejects a platform URL equal to %s', (_, url) => {
    const error = errorOf({ ...production, DATABASE_URL_PLATFORM: url })

    expect(error.message).toContain(
      'DATABASE_URL_PLATFORM: must be the gront_lys_platform role',
    )
  })

  it('rejects a database URL that is not postgres', () => {
    const error = errorOf({
      ...production,
      DATABASE_URL: 'mysql://app:pw@db.example.com/app',
    })

    expect(error.message).toContain('DATABASE_URL')
  })

  it('rejects an unknown APP_ENV and an unknown LOG_LEVEL', () => {
    const error = errorOf({
      ...production,
      APP_ENV: 'preview',
      LOG_LEVEL: 'loud',
    })

    expect(error.message).toContain('APP_ENV')
    expect(error.message).toContain('LOG_LEVEL')
  })

  it('lists every bad variable in one error instead of stopping at the first', () => {
    const error = errorOf({})

    for (const key of [
      'APP_ENV',
      'APP_URL',
      'DATABASE_URL',
      'DATABASE_URL_PLATFORM',
      'DATABASE_URL_UNPOOLED',
    ]) {
      expect(error.message).toContain(`  ${key}:`)
    }
    expect(error.name).toBe('EnvError')
  })

  it('never puts a secret value into the error message', () => {
    const error = errorOf({
      ...production,
      DATABASE_URL: direct,
      SENTRY_DSN: undefined,
    })

    expect(error.message).not.toContain('s3cret-pw')
  })
})

describe('authEnvSchema (spec 0006)', () => {
  const secret = 'a'.repeat(32)

  it('accepts a 32 character secret and an http or https origin', () => {
    expect(
      parseEnv(authEnvSchema, {
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: 'http://localhost:3000',
      }),
    ).toEqual({
      BETTER_AUTH_SECRET: secret,
      BETTER_AUTH_URL: 'http://localhost:3000',
      CLIENT_IP_HEADER: 'x-real-ip',
    })
  })

  it('reads the client IP from x-real-ip unless told cf-connecting-ip (spec 0012, AC-25)', () => {
    const header = (CLIENT_IP_HEADER?: string) =>
      parseEnv(clientIpEnvSchema, { CLIENT_IP_HEADER }).CLIENT_IP_HEADER
    expect(header(undefined)).toBe('x-real-ip')
    expect(header('cf-connecting-ip')).toBe('cf-connecting-ip')
    expect(() => header('x-forwarded-for')).toThrow(/CLIENT_IP_HEADER/)
    expect(() =>
      parseEnv(authEnvSchema, {
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: 'https://app.example.no',
        CLIENT_IP_HEADER: 'x-forwarded-for',
      }),
    ).toThrow(/CLIENT_IP_HEADER/)
  })

  it('accepts https anywhere, and plain http only on localhost', () => {
    const parse = (url: string) => () =>
      parseEnv(authEnvSchema, {
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: url,
      })
    expect(parse('https://app.example.no')).not.toThrow()
    expect(parse('http://127.0.0.1:3000')).not.toThrow()
    expect(parse('http://app.example.no')).toThrow(/https/)
  })

  it('refuses a path or a trailing slash, which links would drop or double (issue 161)', () => {
    const parse = (url: string) => () =>
      parseEnv(authEnvSchema, {
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: url,
      })
    expect(parse('https://app.example.no/app')).toThrow(/bare origin/)
    expect(parse('https://app.example.no/')).toThrow(/bare origin/)
  })

  it('refuses a short secret and a missing url', () => {
    expect(() =>
      parseEnv(authEnvSchema, { BETTER_AUTH_SECRET: 'short' }),
    ).toThrow(/BETTER_AUTH_SECRET[\s\S]*BETTER_AUTH_URL/)
  })
})

describe('emailEnvSchema (spec 0006, AC-15; spec 0009, AC-7)', () => {
  it('defaults OUTBOX_DIR to .outbox', () => {
    expect(parseEnv(emailEnvSchema, { EMAIL_TRANSPORT: 'outbox' })).toEqual({
      EMAIL_TRANSPORT: 'outbox',
      OUTBOX_DIR: '.outbox',
    })
  })

  it('refuses mailjet without a sender and the API pair', () => {
    expect(() =>
      parseEnv(emailEnvSchema, { EMAIL_TRANSPORT: 'mailjet' }),
    ).toThrow(/EMAIL_FROM[\s\S]*MAILJET_API_KEY[\s\S]*MAILJET_API_SECRET/)
    expect(() =>
      parseEnv(emailEnvSchema, {
        EMAIL_TRANSPORT: 'mailjet',
        EMAIL_FROM: 'ikke-svar@example.no',
        MAILJET_API_KEY: 'k',
        MAILJET_API_SECRET: 's',
      }),
    ).toThrow(/EMAIL_FROM: must look like/)
  })

  it('reads the sender as a name and an address for mailjet', () => {
    expect(
      parseEnv(emailEnvSchema, {
        APP_ENV: 'production',
        EMAIL_TRANSPORT: 'mailjet',
        EMAIL_FROM: 'Grønt Lys <ikke-svar@example.no>',
        MAILJET_API_KEY: 'k',
        MAILJET_API_SECRET: 's',
      }),
    ).toMatchObject({
      EMAIL_FROM: { name: 'Grønt Lys', email: 'ikke-svar@example.no' },
    })
  })

  it('refuses a transport it does not know', () => {
    expect(() => parseEnv(emailEnvSchema, { EMAIL_TRANSPORT: 'ses' })).toThrow(
      /EMAIL_TRANSPORT/,
    )
  })

  it('refuses outbox in production and accepts disabled there', () => {
    expect(() =>
      parseEnv(emailEnvSchema, {
        APP_ENV: 'production',
        EMAIL_TRANSPORT: 'outbox',
      }),
    ).toThrow(/EMAIL_TRANSPORT: outbox is for development and tests/)
    expect(
      parseEnv(emailEnvSchema, {
        APP_ENV: 'production',
        EMAIL_TRANSPORT: 'disabled',
      }).EMAIL_TRANSPORT,
    ).toBe('disabled')
  })
})

describe('emailEventsEnvSchema (spec 0009, AC-7)', () => {
  it('leaves the secret unset when it is missing or empty, so the route answers 404', () => {
    expect(parseEnv(emailEventsEnvSchema, {}).MAILJET_WEBHOOK_SECRET).toBe(
      undefined,
    )
    expect(
      parseEnv(emailEventsEnvSchema, { MAILJET_WEBHOOK_SECRET: '' })
        .MAILJET_WEBHOOK_SECRET,
    ).toBe(undefined)
  })

  it('refuses a secret shorter than 32 characters', () => {
    expect(() =>
      parseEnv(emailEventsEnvSchema, { MAILJET_WEBHOOK_SECRET: 'short' }),
    ).toThrow(/MAILJET_WEBHOOK_SECRET/)
    const secret = 'x'.repeat(32)
    expect(
      parseEnv(emailEventsEnvSchema, { MAILJET_WEBHOOK_SECRET: secret })
        .MAILJET_WEBHOOK_SECRET,
    ).toBe(secret)
  })
})

describe('retentionEnvSchema (spec 0024, AC-5)', () => {
  it('only reports when unset, and takes the three modes', () => {
    expect(parseEnv(retentionEnvSchema, {}).RETENTION_MODE).toBe('report')
    for (const mode of ['off', 'report', 'apply'] as const) {
      expect(
        parseEnv(retentionEnvSchema, { RETENTION_MODE: mode }).RETENTION_MODE,
      ).toBe(mode)
    }
  })

  it('refuses anything else', () => {
    expect(() =>
      parseEnv(retentionEnvSchema, { RETENTION_MODE: 'yes' }),
    ).toThrow(EnvError)
  })
})
