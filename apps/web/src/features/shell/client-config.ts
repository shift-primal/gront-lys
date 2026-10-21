import { createIsomorphicFn } from '@tanstack/react-start'

// What the browser needs from the server's environment, read at runtime so one image serves
// every environment (spec 0012, AC-9). The root route renders it as a JSON script tag; the
// client reads that tag back before Sentry starts and on every later navigation.
export type ClientConfig = {
  readonly sentryDsn?: string
  readonly environment: string
  readonly release?: string
  // `APP_URL`'s origin, so absolute links (canonical, social card) read the same on the server
  // and after hydration, whatever host the page was opened on (spec 0027).
  readonly origin?: string
}

export const CLIENT_CONFIG_ID = 'client-config'

// JSON in a script tag ends at the first `</script>`, so `<` is escaped; `>` and `&` too, to be safe.
export function serializeClientConfig(config: ClientConfig): string {
  return JSON.stringify(config)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
}

export function parseClientConfig(
  text: string | null | undefined,
): ClientConfig {
  try {
    const value: unknown = JSON.parse(text ?? '')
    if (typeof value !== 'object' || value === null) throw new Error()
    const { sentryDsn, environment, release, origin } = value as Record<
      string,
      unknown
    >
    return {
      sentryDsn: typeof sentryDsn === 'string' ? sentryDsn : undefined,
      environment:
        typeof environment === 'string' ? environment : 'development',
      release: typeof release === 'string' ? release : undefined,
      origin: typeof origin === 'string' ? origin : undefined,
    }
  } catch {
    return { environment: 'development' }
  }
}

export function readClientConfig(document: Document): ClientConfig {
  return parseClientConfig(
    document.getElementById(CLIENT_CONFIG_ID)?.textContent,
  )
}

const nonEmpty = (value: string | undefined) => value || undefined

export const getClientConfig = createIsomorphicFn()
  .server(
    (): ClientConfig => ({
      sentryDsn: nonEmpty(process.env.SENTRY_DSN),
      environment: process.env.APP_ENV ?? 'development',
      release: nonEmpty(process.env.RAILWAY_GIT_COMMIT_SHA),
      origin: appOrigin(),
    }),
  )
  .client((): ClientConfig => readClientConfig(document))

// `APP_URL`'s origin on the server; the boot check has already validated it.
export function appOrigin(): string | undefined {
  try {
    return new URL(process.env.APP_URL ?? '').origin
  } catch {
    return undefined
  }
}
