# apps/worker

## Overview

The background process. It boots, checks the database, and runs Graphile Worker with the `send_email` task and the daily `auth_cleanup` (spec 0006) and `retention` ([spec 0024](../../docs/specs/0024-redaction-retention/index.md)) crons; Playwright PDF rendering arrives with #33. Shipped as the `worker` Docker image.

## Stack

Node 24, bundled with esbuild (`build.mjs`) to `dist/`, run in dev with `tsx --watch`. `@sentry/node`, Graphile Worker 0.18, `node-mailjet` 6 (Send API v3.1); emails render through `@gront-lys/email`. Later: Playwright Chromium.

## Key files

| File | Owns |
|---|---|
| `src/instrument.ts` | Parses env (server, email and `RETENTION_MODE`) and inits Sentry; must stay the first import in `index.ts` |
| `src/index.ts` | Boot, connection and RLS role checks, the Graphile runner (`taskList` and `crontab`), graceful shutdown on SIGTERM/SIGINT |
| `src/tasks/` | One file per task: `send-email.ts`, `auth-cleanup.ts` (its last step prunes the school logs through `pruneAuditLog`, changes past five years and reads past one, spec 0016, AC-9; `account_event` goes after one year), `retention.ts` (pseudonymises leavers and purges closed schools whose five years are over, on the owner pool; `RETENTION_MODE` `apply`, `report` (counts only, a dry run) or `off`) |
| `src/email/` | `transport.ts` (the `EmailTransport` port, the outbox (`.json` plus `.html`) for dev and test, `disabledTransport`, and the `RetryableSendError` and `RejectedSendError` classes), `mailjet.ts` (`mailjetTransport`, [spec 0009](../../docs/specs/0009-transactional-email/index.md)) |
| `build.mjs` | esbuild bundle |

## Commands

```bash
pnpm dev:worker                      # from root
pnpm --filter worker build
```

## Conventions

- The worker uses the direct connection (`DATABASE_URL_UNPOOLED`) only for Graphile Worker and the `retention` task, which must reach closed schools as the owner; ordinary queries use the pooled client.
- Tasks are idempotent and use Graphile's `jobKey` where a duplicate would be wrong. Heavy tasks run on named serial queues (`pdf`). Database backups are not a worker task: they run as the `backup` cron service in production (`ops/backup/`, [runbook](../../docs/runbooks/backups.md)).
- Every cron task sends a Sentry Crons check in to its own monitor (`cronCheckIn` in `src/index.ts`: `auth-cleanup`, `retention`).
- `send_email` owns its `email_delivery` row on the platform role: it skips a row that is no longer `queued`, makes an invite's token right before sending, and ends the row `sent` or `failed`. A transport never touches the database; it throws `RetryableSendError` (Graphile retries) or `RejectedSendError` (final), carrying codes only, never an address or Mailjet's own text. A job has 8 attempts (about half an hour); on the last one any error ends the row `attempts_exhausted`, an off origin link ends it at once as `link_refused`, both reported to Sentry, and a failure to save `sent` after the mail went is retried and logged (`email_sent_not_saved`), never thrown, so a mail is never sent twice.
- A school job carries its `schoolId` in the payload and runs through `withSchoolJob`. A cron that touches every school lists ids with `listSchoolIds` on the platform db, then queues one job per school.

## Gotchas

- `src/index.ts` opts out of Biome's import sorting (the `biome-ignore-all` line) so `instrument.ts` stays first. Keep that line.
- A runner that stops on its own exits the process with 1 and reports to Sentry, so Railway restarts it; a job's final failure is reported by ids only (`job:failed`). Shutdown has a 25 second hard exit.
- Keep shutdown graceful: close pools and flush Sentry before exiting, or Railway restarts lose in flight work. The image starts `varlock run -- node`, and varlock passes SIGTERM on.
- Give Graphile's logger only its message, never its metadata: that can hold a job's payload, such as an email address.
- Graphile cron has no time zones; schedules are in UTC.
- The worker never migrates. `db:setup` (web's Railway pre deploy, `pnpm dev`) applies the migrations and Graphile's schema; at boot the worker waits for the newest migration it was built with (`waitForMigration`, spec 0012 AC-11).
- The Docker build compiles Paraglide before bundling, since emails use its messages.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
