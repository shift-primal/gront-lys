# Verify: Transactional email · spec 0009 · updated 2026-10-05
_Steps derived from spec 0009 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

This covers milestone 5 (events and retention) and the live checks you owe once the product domain exists (milestone 6). Run the live ones after [the Mailjet runbook](../../runbooks/email-mailjet.md), steps 1 to 6; its step 7 walks through them.

## Commands
- [x] `pnpm exec vitest run packages/core/tests/email` → every row of the transition table moves or refuses as the spec says; a bounce after `delivered` keeps `delivered_at`; bounce then sent stays `bounced` → AC-6
- [x] `pnpm exec vitest run apps/web/tests/features/email apps/web/tests/routes/api/email` → 401 before any db work, 404 with no secret, 413 over 256 KB, 500 on a db error, 200 for garbage and for a mixed array, and a Sentry warning on spam → AC-6, AC-7
- [x] `pnpm test` with the Neon test branch vars set → `packages/db/tests/email.int.test.ts` applies events on the platform role, refuses a wrong `MessageID` and an unknown id, and deletes a 91 day old row while keeping an 89 day old one → AC-6, AC-8
- [x] `pnpm exec vitest run apps/worker/tests/tasks/auth-cleanup.test.ts` → `auth_cleanup` deletes old deliveries on the platform role with `keepDays` 90 and logs `deliveriesDeleted` → AC-8

## Manual (dev server)
- [x] Set `MAILJET_WEBHOOK_SECRET` (32 characters or more) for `pnpm dev`, request a reset, and copy the delivery id from the outbox `.json`. Then `curl -u mailjet:<secret> -H 'content-type: application/json' -d '{"event":"sent","time":<unix seconds>,"CustomID":"<id>"}' localhost:3000/api/email/events` → 200, and the row is `delivered` with `delivered_at` set → AC-6
- [x] The same POST with a wrong password → 401, and the row is unchanged → AC-6
- [x] Without `MAILJET_WEBHOOK_SECRET`, the same POST → 404 → AC-7
- [x] Set `MAILJET_WEBHOOK_SECRET=short` and start the web app → it refuses to boot and names `MAILJET_WEBHOOK_SECRET` → AC-7
- [x] After the steps above, the web log lines for `email_events`, `email_event_refused` and `email_complained` carry ids, kinds and codes only, with no `@` → AC-8

## Value sourcing
- [x] Event `MessageID` as a 17 digit JSON number (for example `19421777835146490`) matches the stored `provider_message_id` exactly; the same event with a different id is refused as `id_mismatch` → AC-6
- [x] `delivered_at` comes from the event `time` (Unix seconds), not from the request time; `updated_at` is the request time → AC-6
- [x] `bounce_hard` is true only when `hard_bounce` is the JSON value `true`; `problem` is `<error_related_to>:<error>`, and Mailjet's `comment` text never lands in the row → AC-6, AC-8
- [x] The cleanup cut off is the job's `now` minus 90 days, compared with `queued_at`, whatever the row's status → AC-8

## Live (owed until the product domain exists)
- [ ] Production on `mailjet`: a POST to `https://<app host>/api/email/events` with no password → 401 (not 404) → AC-6, AC-7
- [ ] A real reset to a Gmail address → in the inbox, not spam; Show original says SPF, DKIM (domain `<domain>`) and DMARC pass; the row goes `sent` with a `provider_message_id`, then `delivered` from Mailjet's `sent` event → AC-2, AC-4, AC-6, AC-11
- [ ] An emailed invite on a test school to an Outlook address → in the inbox, not junk, naming the school; the school page shows "E-post sendt", then "E-post levert" → AC-4, AC-12, AC-14
- [ ] An emailed invite to a mailbox that does not exist → the row ends `bounced` with `bounce_hard` true and a `problem` code; the school page shows "E-posten kom ikke fram"; no Sentry event → AC-6, AC-14
- [ ] Coolify logs for both apps around these checks → delivery ids, templates and codes only: no `@`, no subject, no link → AC-8

## Acceptance-criteria coverage
- AC-6: the core, handler, route and integration commands, the first two manual steps, and the first three value sourcing steps
- AC-7 (the events route part): the 404 and boot steps
- AC-8: the cleanup command and value sourcing step, and the log check
- AC-11 and the live sending path (AC-2, AC-4, AC-12, AC-14 in production): the live steps
