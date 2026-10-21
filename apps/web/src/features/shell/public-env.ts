import {
  type PublicEnv,
  parseEnv,
  publicEnvSchema,
} from '@gront-lys/config/env'

// Server only. The env a page or route shows outside the process (Sentry for the browser, the
// public origin, the deployed commit), through its schema rather than raw `process.env`, so it
// reads exactly what boot checked (issue 164). Read per call: a test may stub a value.
export function publicEnv(): PublicEnv {
  return parseEnv(publicEnvSchema)
}
