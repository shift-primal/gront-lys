# packages/config (`@gront-lys/config`)

## Overview

Shared setup every process uses: the env schema, the logger, the Sentry privacy settings, and the base `tsconfig`.

## Key files

| File | Owns |
|---|---|
| `src/env.ts` | `serverEnvSchema` (Zod), `authEnvSchema` (web; includes `clientIpEnvSchema`, whose `CLIENT_IP_HEADER` is `x-real-ip` or, behind Cloudflare's proxy, `cf-connecting-ip`), `emailEnvSchema` (worker; one shape per `EMAIL_TRANSPORT`: `outbox`, `disabled`, or `mailjet` with `EMAIL_FROM` and the API pair; refuses `outbox` in production), `emailOnEnvSchema` (web; only whether `EMAIL_TRANSPORT` is `disabled`, unset counting as disabled), `emailEventsEnvSchema` (web; `MAILJET_WEBHOOK_SECRET`, 32 characters or more, or unset), `retentionEnvSchema` (worker; `RETENTION_MODE` `off`, `report` (default) or `apply`, spec 0024), and `parseEnv`, which throws `EnvError` listing every bad var |
| `src/logger.ts` | `createLogger`: pino JSON to stdout, redacts bodies, cookies, auth headers, passwords, tokens, scrubs `token` query values from every field, and drops a database error's row values (`detail`, `where`, `params`) |
| `src/sentry.ts` | `sentryDataCollection`: stack traces only, no personal data; `scrubSentry` for `beforeSend` and `beforeBreadcrumb` |
| `src/scrub.ts` | `scrubText`, `scrubDeep`: replace a `token` query value (a reset link), an invite link's `#t=` fragment and a failed query's `params:` values with `[redacted]` |
| `tsconfig.base.json` | Strict base (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `.ts` import extensions) |

## Conventions

- A new env var goes into `serverEnvSchema` (or `authEnvSchema` or `emailEnvSchema` when one process alone reads it) and the root `.env.schema` in the same change (secrets marked `@sensitive`, read from Bitwarden Secrets Manager with `bitwarden()`); see spec 0012 and `docs/runbooks/secrets-manager.md`.
- Loosening the logger redaction or the Sentry data settings needs a stated reason; both protect personal data. Sentry feedback events skip `beforeSend`, so the one sender of them (the problem report, spec 0031) scrubs its text with `scrubText` itself.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
