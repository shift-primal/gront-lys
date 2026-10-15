# 0009. Transactional email: Mailjet, React Email templates, a delivery record per email, and emailed leader invites

**Date**: 2026-10-04
**Status**: Accepted

## Summary

The app gets real outgoing email. The worker sends through Mailjet (a French email service with an EU parent company, data kept in the EU). Each email is an HTML part plus a plain text part, built with React Email from bokmål Paraglide strings. Every email gets one `email_delivery` row that follows it from queued to delivered, bounced, complained or failed, through Mailjet's webhook (a callback Mailjet sends to us). The row holds no address and no body. This replaces the Amazon SES choice in spec 0001, so AWS never joins the stack.

There are two templates: the password reset (spec 0006) and the first faglig leder invite from the admin area (spec 0008). For an emailed invite, the worker makes the invite token itself, right before sending. That way the raw token is never written to the job table, which keeps spec 0008's rule. The copy link from spec 0008 stays as a fallback. Accepting an emailed link marks the address as verified. Production stays on `disabled` until you have a product domain; the build ships now, proven by tests, and the live checks wait for the domain.

## Requirements

**User stories**:
- As a person who forgot a password, I want the reset email to land in my inbox, look trustworthy, and work in any mail app, so that I can get back in between lessons.
- As the system admin, I want to send a new school's faglig leder their invite by email, and still copy a link when email fails, so that onboarding works without me carrying links by hand.
- As an invited faglig leder, I want an invite email that clearly names my school and works in any mail app, so that I trust it and can start right away.
- As the operator, I want to see what happened to every email (sent, delivered, bounced, complained, failed) without keeping anyone's address twice, so that a lost invite can be explained and a failing setup is caught.
- As a later feature (#11, #30), I want to queue a typed email in one call and read its delivery row, so that invites and notices need no email plumbing of their own.

**Acceptance criteria**:
- **AC-1** (queue): `queueEmail(db, { deliveryId, to, template, fields, userId?, schoolId? })` in `packages/db` checks the input against that template's schema. Then, in one transaction (a savepoint when the caller is already in one) on the caller's role (app or platform), it inserts an `email_delivery` row (`status` `queued`, the template, `user_id`, `school_id`) and queues one `send_email` job whose payload is `{ deliveryId, to, template, fields }`. If either step fails (including a `deliveryId` that already exists), neither exists and `queueEmail` throws. The reset flow (spec 0006, AC-7) queues through it on the app role with `userId` set and `schoolId` empty. The leader invite queues through it on the platform role, inside the admin transaction (AC-12).
- **AC-2** (render): Every email has an HTML part and a plain text part, rendered by `renderEmail` in `packages/email` with React Email. Every string comes from Paraglide (`nb`). The HTML has `lang="nb"` and an inbox preview line. It shows a header (the logo image when `hasLogo` is true, else "Grønt Lys" as text in the brand teal), the body text, one button, the same link written out in full below the button, and a footer that starts "Ikke svar på denne e-posten." (the rest is per template, see *Value sourcing*). It uses one light design: every text and background pair reaches 4.5 to 1, and the button uses dark text on teal as in the app. It loads nothing from outside the email except the logo, and nothing with a per recipient address or query string.
- **AC-3** (content rule): A template takes only its named, typed fields: a link, a school name, or (for later templates) person names. No template takes free text or anything from a case. The reset template takes `link` only. The `leader_invite` template takes `schoolName` only; its link is never a field, because the worker makes it (AC-13). The worker refuses a link that is not on the app's own origin (unchanged from spec 0006).
- **AC-4** (send): With `EMAIL_TRANSPORT=mailjet`, the worker sends one message through Mailjet's Send API v3.1 from `EMAIL_FROM` (`Grønt Lys <ikke-svar@<product domain>>`), with no Reply-To, open and click tracking turned off on the message, and `CustomID` set to the delivery id. Mailjet has accepted it only when the answer is 2xx and the message's own `Status` is `success`. The row then becomes `sent` with `sent_at` and `provider_message_id` (`String(MessageID)`). If the row is no longer `queued` by then (an event got there first), the update changes nothing, and that is logged, not thrown.
- **AC-5** (retry and failure): A send gets at most 5 attempts. A network error, a timeout, a 429, a 5xx, or a message error with a rate or daily cap code throws, and Graphile tries again. Any other refusal (a 4xx, or a 2xx whose message `Status` is `error`) ends the row as `failed` with `fail_reason` `provider_rejected`, and the job completes without trying again. A retryable error on the last attempt (`helpers.job.attempts >= helpers.job.max_attempts`) ends it as `failed` with `attempts_exhausted` instead of throwing. `provider_rejected` and `attempts_exhausted` each send a Sentry error carrying the delivery id, the template and the reason as tags, never the address. A job whose row is no longer `queued`, or no longer exists, completes without sending.
- **AC-6** (events): `POST /api/email/events` with the right basic auth secret takes one Mailjet event or an array of them. Mailjet's `sent` sets `delivered`. `bounce` sets `bounced` with `bounce_hard` and `problem`. `blocked` sets `bounced` with `problem`. `spam` sets `complained` and sends a Sentry warning (delivery id and template only). `open`, `click` and `unsub` are ignored. An event changes a row only when its `CustomID` names an existing row whose `provider_message_id` is empty or equal to `String(MessageID)` (an event with no `MessageID` matches on `CustomID` alone), and only along the allowed moves in *State transitions*. A bounce after `delivered` still sets `bounced`. Each event in an array is handled on its own. The route answers 200 when every event was applied or refused for a data reason (unknown id, id mismatch, refused move, malformed event; logged, the malformed ones also to Sentry). It answers 500 when the database or anything else failed, so Mailjet sends the batch again; applying it again is harmless. A missing or wrong secret answers 401 before any database read.
- **AC-7** (environments): `EMAIL_TRANSPORT` is `outbox`, `disabled` or `mailjet`.
  - `outbox` (dev, test): writes one `.json` file (`deliveryId`, `to`, `template`, `subject`, `text`, `html`) and a `.html` file with the same name stem beside it (readers such as the e2e helper read only `*.json`), and the row becomes `sent` with no `provider_message_id`.
  - `disabled` (PR previews, and production until the product domain exists): sends nothing, logs "email transport disabled" with the delivery id only, and the row ends as `failed` with `transport_disabled`, with no Sentry event.
  - Production refuses to boot with `outbox`. `mailjet` refuses to boot without `EMAIL_FROM`, `MAILJET_API_KEY` and `MAILJET_API_SECRET`. The web app answers 404 on `/api/email/events` when `MAILJET_WEBHOOK_SECRET` is unset.
- **AC-8** (privacy and retention): `email_delivery` holds no address, no subject and no body. Logs and Sentry events from sending and from the events route carry delivery ids, templates and codes only. The daily `auth_cleanup` cron deletes `email_delivery` rows whose `queued_at` is more than 90 days old, whatever their status, on the platform role, and logs how many went. The 7 day cleanup of failed `send_email` jobs (spec 0006) stays.
- **AC-9** (access): `email_delivery` has forced RLS. The app role and the platform role may only insert a row in its first state (`queued`, nothing sent, no provider fields). The app role cannot read, change or delete one. The platform role reads, updates and deletes rows. The worker and the events route write through the platform role. Both roles may call `app_queue_send_email`.
- **AC-10** (preview): `pnpm email:preview` compiles the Paraglide messages, then starts React Email's preview server on port 3002, showing every template with the sample data in `packages/email/src/preview-data.ts`.
- **AC-11** (setup on record): `docs/runbooks/email-mailjet.md` lists every step to go live: the Mailjet account and DPA (data processing agreement), the sending domain with its SPF, DKIM and DMARC records (`p=quarantine` with `rua` reports), account level tracking off, the event callback URL with basic auth for `sent`, `bounce`, `blocked` and `spam`, the API key, the Secrets Manager keys, and the live checks.
- **AC-12** (invite by email): The admin invite form (spec 0008 AC-7, AC-8) gets two buttons: "Send invitasjon på e-post" (the main one) and "Lag lenke i stedet". A waiting invite (spec 0008 AC-9) gets "Send på e-post igjen", "Kopier ny lenke" and "Trekk tilbake". Every rule and refusal of spec 0008 still applies, and the `platform_event` kinds stay the same (`leader_invited`, `invite_resent`). Email, in the admin transaction: it sets `member_invite.delivery_id` to a new delivery id and calls `queueEmail` with template `leader_invite`, `to` = the invite email, `fields.schoolName` = the school's display name, `userId` = the invitee's account and `schoolId`. On a first invite (no live token yet) it also writes a throwaway token hash (32 random bytes, never shown) and a 7 day expiry, so the row is live. On "Send på e-post igjen" it leaves the current hash and expiry alone, so the link the person already has keeps working until the worker replaces it (AC-13). The page then says "Invitasjonen er lagt i kø til <email>." and shows no link. Link: works as spec 0008 does today, and sets `delivery_id` to null. Withdraw also sets `delivery_id` to null.
- **AC-13** (the worker makes the invite link): For a `leader_invite` job, after the queued check and before rendering, the worker makes a token with `newInviteToken()` and calls `member_invite_issue_for_email(deliveryId, inviteTokenHash(token), inviteExpiresAt(now))` on the platform role (`now` from the task's `deps.now`, taken once per attempt). The function sets the hash and expiry only on the invite whose `delivery_id` is this delivery, that still has a live token, whose member is still `invited`, and whose school is not closed, and it answers whether it did. When it did, the worker renders the link `inviteLink(APP_URL, token)` and sends. When it did not (the invite was replaced by a link, withdrawn, accepted, or the school closed), the row ends `failed` with `invite_superseded`, nothing is sent, and there is no Sentry event. Each attempt makes a new token, so only the last one sent works. With `disabled`, the worker makes no token. The raw token is never written to the database, a job, a log or Sentry.
- **AC-14** (delivery status in the admin area): Wherever spec 0008 AC-4 shows a waiting invite ("Invitert") that has not expired, and the invite's `delivery_id` names an `email_delivery` row that still exists, the admin area also shows that email's status (otherwise no words at all): "E-post i kø" (`queued`), "E-post sendt" (`sent`), "E-post levert" (`delivered`), "E-posten kom ikke fram" (`bounced`), "Merket som søppelpost" (`complained`), "E-post er slått av. Kopier en lenke i stedet." (`failed` with `transport_disabled`), or "E-posten kunne ikke sendes" (`provider_rejected` or `attempts_exhausted`). It shows no `problem` codes, only these words. (`invite_superseded` never shows: by then the invite no longer points at that delivery.)
- **AC-15** (verified address): Accepting an invite (spec 0008 AC-11, AC-12) whose `member_invite.delivery_id` was set when it was deleted also sets `user.email_verified` to true, in the same transaction (on the app role, which may update `user`). An account already verified stays so. A refused accept rolls back, so nothing is set. Accepting a copied link leaves it as it is (spec 0008).

## Decision

**Chosen option**: Option 2: Mailjet behind the existing `EmailTransport` port, React Email templates, and one `email_delivery` row per email.

Send through Mailjet from the worker, render with React Email in a new `packages/email`, and track each email in `email_delivery`, updated by Mailjet's events over a basic auth webhook. This replaces spec 0001's Amazon SES line. For the leader invite, the worker makes the token just before sending (runner up: encrypt the link in the job), so spec 0008's "never in a job" rule holds as written. The admin offers email first and the copy link as a fallback.

**Implementation skills**: `react-email` (`resend/react-email`, `.claude/skills/react-email/`) · `email-best-practices` (`resend/email-best-practices`, `.claude/skills/email-best-practices/`) · `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`) · `varlock` (`dmno-dev/varlock`, `.claude/skills/varlock/`)

The `react-email` skill shows Resend for sending; ignore that part. Here, sending goes through Mailjet.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Where the code goes**:
- `packages/email` (new, spec 0001 named it): the React Email templates (`src/templates/password-reset.tsx`, `src/templates/leader-invite.tsx`), a shared `Layout`, `renderEmail(payload, { appUrl, link? })` returning `{ subject, html, text }` (for `leader_invite`, `link` is the one the worker just made), `hasLogo`, the email colours, and the preview script. It imports Paraglide messages; it imports no db and no app code.
- `packages/core/src/email/delivery.ts`: the pure move rule `applyDeliveryEvent(row, event) → Result<Change, 'unknown_move' | 'id_mismatch'>` and the Mailjet event to status mapping. No I/O.
- `packages/db`: the `email_delivery` schema and migration, `queueEmail`, the payload schemas in `src/jobs.ts`, and the platform side helpers `markSent`, `markFailed`, `applyEvent`, `deleteOldDeliveries` and `issueInviteForEmail` (calls `member_invite_issue_for_email`). In `src/provisioning.ts`, `inviteLeader` and `resendLeaderInvite` take `delivery: { kind: 'email', deliveryId } | { kind: 'link', tokenHash }` (the server function makes the id or the token) and call `queueEmail` themselves, inside their transaction. `inviteLeader`'s insert values and its `onConflictDoUpdate` set both write `deliveryId` (null for a link) and, for email, the throwaway hash only when no live token exists. `withdrawLeaderInvite` clears `delivery_id`. `leaderRows` left joins `email_delivery` on `member_invite.delivery_id`, selecting only `status` and `fail_reason` (never `problem`); `LeaderRow` and the invited `LeaderState` in core (`tenancy/invite.ts`) gain `inviteEmail?: { status, failReason? }`, and `leaderState` drops it once the invite has expired. In `src/invite.ts`, `acceptInvite` adds `deliveryId` to its delete's `.returning` and sets `email_verified`. In `src/auth.ts`, `cleanupAuth` also clears `delivery_id`. `newInviteToken`, `inviteTokenHash` and `inviteLink` move from `apps/web/src/features/invite/token.ts` to `packages/db/src/invite-token.ts`, so the web and the worker share one token format.
- `apps/web/src/features/admin/`: the two invite buttons, the three waiting invite actions, the "lagt i kø" notice, and the delivery status words (AC-12, AC-14).
- `apps/worker/src/tasks/send-email.ts`: for `leader_invite`, makes the token and calls `issueInviteForEmail` before rendering (AC-13).
- `apps/worker/src/email/transport.ts`: `mailjetTransport` (node-mailjet) beside `outboxTransport` and `disabledTransport`. The port becomes `send(message) → Promise<{ kind: 'sent', providerMessageId?: string } | { kind: 'disabled' }>`, and the task writes the row from that result (the transport never touches the db). `apps/worker/src/email/render.ts` goes, replaced by `packages/email`.

**How `queueEmail` keeps row and job together**: `db.transaction(async (tx) => { insert the row (no `.returning()`, since the app role cannot select); then `select app_queue_send_email(<payload>)` on the same `tx` })`. The definer function runs on the same connection, so Graphile's `add_job` commits or rolls back with the row (fine under PgBouncer transaction mode). Called on a `tx` (the admin invite), `db.transaction` becomes a savepoint, so the row and job still commit or roll back with the whole admin write. In `sendResetPassword` the call stays inside the existing `later()` callback: `queueEmail` first, then `record(reset_requested)`, as today.

**Order of writes for an emailed invite** (inside spec 0008's admin transaction, after its checks under the school lock): the member and `member_invite` writes as today, with the new `delivery_id` (and the throwaway hash on a first invite only); then `queueEmail`, inside `inviteLeader` or `resendLeaderInvite`; then `platform_event`. The `email_delivery` insert leaves `queued_at` and `updated_at` to their database default (the one place `now()` in SQL is fine: a new row has no edge time to carry). Withdraw nulls `token_hash`, `expires_at` and `delivery_id` in one update. In the worker, `issueInviteForEmail` commits on its own before the send, so a token that reaches Mailjet always matches the stored hash.
- `apps/web/src/routes/api/email/events.ts`: the events route, a plain server route like `/api/health` (spec 0001 allows provider webhooks there).

**Data model** (`email_delivery`, new; signed off in the design conversation):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid PK | no | passed in by the caller (`randomUUID()` at the edge), carried in the job and sent as Mailjet's `CustomID` |
| `template` | text | no | check in (`password_reset`, `leader_invite`); each later template is added by its feature's migration |
| `school_id` | uuid FK → `school.id` | yes | null for account emails (reset); the school for an invite; on delete cascade |
| `user_id` | uuid FK → `user.id` | yes | the account the email is for; on delete cascade |
| `status` | text | no | check in (`queued`, `sent`, `delivered`, `bounced`, `complained`, `failed`), default `queued` |
| `queued_at` | timestamptz | no | default `now()` |
| `sent_at` | timestamptz | yes | when Mailjet (or the outbox) took it |
| `delivered_at` | timestamptz | yes | from the `sent` event's `time` |
| `updated_at` | timestamptz | no | time of the latest status change |
| `provider_message_id` | text | yes | Mailjet's `MessageID`, unique |
| `bounce_hard` | boolean | yes | set only on `bounced` from a `bounce` event |
| `problem` | text | yes | Mailjet's `error_related_to` and `error` joined as `<related>:<error>` (for example `recipient:user unknown`, `preblocked`); codes only, never diagnostic text |
| `fail_reason` | text | yes | check in (`provider_rejected`, `attempts_exhausted`, `transport_disabled`, `invite_superseded`) |

Constraints: `(status = 'failed') = (fail_reason is not null)`; `bounce_hard is null or status = 'bounced'`; `status = 'queued' or sent_at is not null or status = 'failed'`. Indexes: unique `provider_message_id`; `queued_at` (cleanup); `user_id`; `school_id`. Relationships: `school` 1:N `email_delivery`, `user` 1:N `email_delivery`, both optional.

`member_invite` (spec 0008), one new column:

| Column | Type | Null | Notes |
|---|---|---|---|
| `delivery_id` | uuid | yes | the `email_delivery` that carries this invite's live token; null when the live token was copied by hand, or after a withdraw. No FK (ids only, like `created_by_user_id`): the invite row is deleted on accept, and delivery rows are deleted after 90 days, so neither side may block the other |

The link goes from the invite to the delivery, not the other way round, because accept deletes the invite row while the delivery row must stay for its 90 days. No CHECK ties `delivery_id` to a live token, on purpose: the daily `auth_cleanup` nulls old tokens, and a revert to old code would withdraw without clearing `delivery_id`; a check would make both fail. A stale `delivery_id` on a dead invite is harmless, because `member_invite_issue_for_email` requires a live token. Still, `cleanupAuth` (`packages/db/src/auth.ts`) and `withdrawLeaderInvite` clear `delivery_id` in the same update that nulls the token, to keep rows tidy. Unique index on `delivery_id` where not null. Grant: the platform role's column UPDATE grant gains `delivery_id`. The platform insert and update policies need no change.

`member_invite_issue_for_email(p_delivery_id uuid, p_token_hash text, p_expires_at timestamptz) returns boolean`: `SECURITY DEFINER`, owned by the owner, `set search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC`, EXECUTE to `gront_lys_platform` only. It runs one `update member_invite i set token_hash = p_token_hash, expires_at = p_expires_at where i.delivery_id = p_delivery_id and i.token_hash is not null`, and also requires that the member (`i.school_id`, `i.member_id`) is `invited` and the school is not `closed`. It answers whether a row changed. It is built like `member_invite_lookup` (migration 0016): it reaches the forced RLS table because the owner role bypasses RLS, and an integration test proves that, as it does for the lookup. The `member_invite_touch` trigger still fires on its update. It does not look at the member's role, so #11 reuses it for teacher and office invites.

**State transitions** (decided by `applyDeliveryEvent` in core and by the worker):

| From | To | Trigger |
|---|---|---|
| `queued` | `sent` | the worker after Mailjet accepts, or the outbox writes |
| `queued` | `failed` | the worker: `provider_rejected`, `attempts_exhausted`, `transport_disabled`, `invite_superseded` |
| `queued`, `sent`, `failed` | `delivered` | a Mailjet `sent` event (a provider event outranks our own `failed`: it proves Mailjet took the message, for example after a crash between sending and saving) |
| `queued`, `sent`, `delivered`, `failed` | `bounced` | a Mailjet `bounce` or `blocked` event (a bounce can arrive after the receiving server first took the mail; `delivered_at` stays as history) |
| `queued`, `sent`, `delivered`, `failed` | `complained` | a Mailjet `spam` event |
| anything else | (no change) | refused as `unknown_move`, answered 200, logged |

What every provider event move also writes, in the same update:
- `sent_at = coalesce(sent_at, <event time>)`, and `provider_message_id` when it is empty.
- `fail_reason = null` when the row leaves `failed` (the check constraint needs it).
- `delivered_at` only on `sent`; never touched by `bounce`, `blocked` or `spam`.
- `bounce_hard = (hard_bounce === true)` on `bounce`; null on `blocked`.
- `updated_at = now`, where `now` is passed in from the edge (the route, or the worker), never `now()` in SQL.

Duplicate or late events are harmless: a repeated move is refused, `delivered` never follows `bounced`, and a second message from a double send carries a different `MessageID`, so its events are refused as `id_mismatch` (it stays untracked; accepted).

**API surface**:

| Surface | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `queueEmail` (`packages/db`) | function | `deliveryId`, `to`, `template`, `fields`, `userId?`, `schoolId?` | nothing | app or platform role, insert only | throws on a schema mismatch (a bug), a duplicate id, or a db error |
| `inviteLeader` (spec 0008, changed) | POST | adds `delivery: 'email' \| 'link'` | `{ kind: 'emailed', email }` or `{ kind: 'link', link }` (once), plus `keptOldName` | platform pair | spec 0008's AC-7 five |
| `resendLeaderInvite` (spec 0008, changed) | POST | adds `delivery: 'email' \| 'link'` | `{ kind: 'emailed', email }` or `{ kind: 'link', link }` (once) | platform pair | `not_found`, `faglig_leder_taken`, `school_closed` |
| `listSchools`, `getSchoolAdmin` (spec 0008, changed) | GET | as before | adds `inviteEmail: { status, failReason? } \| undefined` | platform pair | as before |
| `member_invite_issue_for_email` | SQL function | `deliveryId`, `tokenHash`, `expiresAt` | `boolean` | platform role only | none (false means superseded) |
| `send_email` task (worker) | Graphile job | `{ deliveryId, to, template, fields }` only (no legacy shape); `fields` is `{ link }` for `password_reset` and `{ schoolName }` for `leader_invite` (a union on `template`) | a sent message, the row updated | queued only through `app_queue_send_email` | throws to retry (AC-5) |
| `/api/email/events` (web) | POST | Mailjet event JSON, one or an array (max 256 KB) | 200 empty | basic auth `mailjet:<MAILJET_WEBHOOK_SECRET>`, compared in constant time | 401 bad auth, 404 when the secret is unset, 413 too large, 500 on a db or other failure (Mailjet retries) |
| `auth_cleanup` (worker cron) | daily | `now` | rows deleted, the count logged | platform role, inside the task's existing error handling | as today |
| `pnpm email:preview` (root script, `--filter @gront-lys/email`) | script | none | Paraglide compiled, then the preview server on :3002 | local only | none |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| reset queue | `to` | Better Auth's `user.email` in `sendResetPassword` |
| reset queue | `fields.link` | `${BETTER_AUTH_URL}/tilbakestill-passord?token=…` (spec 0006, unchanged) |
| reset queue | `deliveryId` | `randomUUID()` in `sendResetPassword` |
| reset queue | `userId`, `schoolId` | `user.id`; none (an account email) |
| render | subject, preview line, body, button, link hint, footer | Paraglide messages `email_reset_subject` (exists), `email_reset_preview`, `email_reset_body` (exists, reworded for HTML without the bare link), `email_reset_button` ("Lag nytt passord"), `email_link_hint` ("Virker ikke knappen? Lim inn denne lenken i nettleseren:", shared) and `email_reset_footer` ("Ikke svar på denne e-posten. Har du spørsmål, kontakt faglig leder ved skolen din."), compiled from `nb.json` and called with locale `nb` explicitly (the worker has no request locale) |
| invite queue | `to` | first invite: the typed email, lower cased (spec 0008 AC-7); resend: `member_invite.email` |
| invite queue | `fields.schoolName` | `school.display_name`, read in the admin transaction |
| invite queue | `deliveryId` | `randomUUID()` in the server function; written to `member_invite.delivery_id` and the job |
| invite queue | `userId` | first invite: the account `inviteLeader` linked or created; resend: the member's `user_id` from `platform_member` (already read under the lock) |
| invite queue | `schoolId` | the input `schoolId` |
| invite queue | throwaway hash, expiry (first invite only) | `inviteTokenHash(newInviteToken())`, the token dropped at once; `inviteExpiresAt(now)` |
| invite send | token | `newInviteToken()` in the worker (32 random bytes, base64url, 43 characters, as spec 0008) |
| invite send | stored hash, expiry | `inviteTokenHash(token)`; `inviteExpiresAt(now)` from `packages/core`, `now` from `deps.now` at the attempt |
| invite send | link | `inviteLink(APP_URL, token)`, the same path as spec 0008's copy link (which passes `BETTER_AUTH_URL`; the two are one origin) |
| render (invite) | subject, preview line, body, button, expiry line, footer | new messages `email_invite_subject` ("Du er invitert til Grønt Lys"), `email_invite_preview`, `email_invite_body` ("{schoolName} bruker Grønt Lys, og du er invitert som faglig leder."), `email_invite_button` ("Godta invitasjonen"), `email_invite_expiry` ("Lenken virker i 7 dager og kan bare brukes én gang."), `email_invite_footer` ("Ikke svar på denne e-posten. Venter du ikke denne invitasjonen, kan du se bort fra den."), plus the shared `email_link_hint` |
| admin status | the words of AC-14 | `email_delivery.status` and `fail_reason`, left joined on `member_invite.delivery_id` in `leaderRows`, carried as `inviteEmail` through `leaderState` (none once expired or when the row is gone); new Paraglide messages `admin_invite_email_*` |
| accept | `email_verified` | true when the `member_invite` row deleted by the accept had a `delivery_id` |
| render | the contrast pairs the test checks | body text on white, the teal wordmark on white, button text (`on-primary`) on teal (`primary`), footer grey on white, the link colour on white |
| render | logo URL | `${APP_URL}/email/logo.png` when `hasLogo` is true (a constant in `packages/email`, set to true in the commit that adds your PNG) |
| render | colours | `packages/email/src/colors.ts`, hex values copied from `tokens.css` light mode (mail apps have no CSS variables); a test checks they match the tokens |
| send | From | `EMAIL_FROM` |
| send | `CustomID` | the payload's `deliveryId` |
| send | accepted or not | HTTP status, then `Messages[0].Status` (`success` or `error`) and `Messages[0].Errors[].ErrorCode` |
| send | `provider_message_id` | `String(Messages[0].To[0].MessageID)` (a number in JSON; `MessageUUID` is not used) |
| send | `sent_at`, `updated_at` | `now` passed into `markSent` / `markFailed` by the task |
| send | last attempt | the task's second argument `helpers`: last when `helpers.job.attempts >= helpers.job.max_attempts` (Graphile counts the running attempt); the cap of 5 is set in `app_queue_send_email` |
| send | link origin check | `APP_URL` in the worker (as today) |
| events | the row | event `CustomID`, checked against `String(MessageID)` when the event has one |
| events | `delivered_at`, `sent_at` when empty | event `time` (Unix seconds) |
| events | `bounce_hard`, `problem` | event `hard_bounce === true`, `error_related_to`, `error` |
| events | `updated_at` | `now` taken once per request in the route and passed to core |
| cleanup | the cut off | `now` minus `deliveryKeepDays = 90` (a constant beside `failedEmailKeepDays`) |
| Sentry | tags | delivery id, template, `fail_reason` or `problem` |

**Key invariants**:
- No address, subject or body lands in `email_delivery`, logs or Sentry. The address lives only in the job payload (deleted with the job, or after 7 days for a failed job) and at Mailjet.
- A raw invite token is never written to the database, a job, a log or Sentry (spec 0008). An emailed one exists only in worker memory, at Mailjet, and in the person's mailbox (and in the outbox file in dev and test).
- An invite has at most one live token, and `delivery_id` names the delivery allowed to replace it. Any admin action on the invite takes that right away, so an old job can never kill a newer link.
- `email_verified` becomes true only by accepting a token that only an email carried.
- A row and its job are created together or not at all.
- Status only moves along the table above; a move is decided in core, not in SQL or the route.
- Every link in an email is on the app's own origin. Mailjet never rewrites links (click tracking off, AC-4).
- Templates are a closed list with typed fields; adding one means adding its schema, its React component, its messages and its value in the `template` check.

**Security model**:
- **Compliance**: GDPR. Mailjet becomes a sub processor (data processor working for you) and processes recipient addresses and email content in the EU. Sign its DPA, and list it on the privacy page (#35). Spec 0001's AWS entry goes away.
- **Grants and policies** (forced RLS, following `account_event` in migration 0014):
  - `GRANT INSERT ON email_delivery TO gront_lys_app` and nothing else (so no `RETURNING`, no `ON CONFLICT`). Policy `FOR INSERT TO gront_lys_app WITH CHECK (status = 'queued' and sent_at is null and delivered_at is null and provider_message_id is null and bounce_hard is null and problem is null and fail_reason is null)`.
  - `GRANT SELECT, INSERT, UPDATE, DELETE ON email_delivery TO gront_lys_platform`, with one `USING (true)` policy each for SELECT, UPDATE and DELETE, and an INSERT policy with the same first state check as the app role's.
  - `GRANT EXECUTE ON FUNCTION app_queue_send_email(json) TO gront_lys_platform`, so the admin transaction can queue.
  - `member_invite_issue_for_email`: EXECUTE to the platform role only. Even with it, the caller can only reset the token of an invite that already waits for that exact delivery, and only to a hash it chose (it learns nothing).
  - Foreign key checks and cascades run outside RLS, so deleting a user or school removes their rows; user erasure (#44) needs nothing extra here.
- **Queueing**: jobs are queued only through `app_queue_send_email` (security definer, as in spec 0006). Anyone able to queue could still only send our templates, to links on our origin.
- **Events route**: a 32 byte random secret in basic auth, compared in constant time, checked before the body is parsed. A forged event also needs a real delivery id (a random uuid that is never shown to users) and a matching `MessageID`. At worst, a leaked secret lets someone mislabel delivery rows; it cannot send mail or read data. Rotate the secret in Secrets Manager and in Mailjet's callback URL together.
- **Mailjet API key**: a dedicated key for this app, stored as `PROD_MAILJET_API_KEY` and `PROD_MAILJET_API_SECRET`, held only by the worker.
- **Rate limiting**: the route takes only authenticated POSTs; Mailjet is the only caller. No extra limit.

**Configuration required**:
- Worker, in `emailEnvSchema` (`packages/config/src/env.ts`), which becomes a union on `EMAIL_TRANSPORT`:
  - `EMAIL_TRANSPORT`: adds `mailjet`. Production keeps `disabled` until the domain exists. Previews run with `NODE_ENV=production`, so they cannot use `outbox` and stay `disabled`.
  - With `mailjet`, required: `EMAIL_FROM` (`Grønt Lys <ikke-svar@<product domain>>`), `MAILJET_API_KEY`, `MAILJET_API_SECRET`.
- Web, in a new `emailEventsEnvSchema` parsed only by the web app: `MAILJET_WEBHOOK_SECRET` (optional, at least 32 characters; the route answers 404 without it).
- `.env.schema` gains the keys (dev keeps `outbox` and no webhook secret). `pnpm secrets:coolify` sends the API pair and `EMAIL_FROM` to the worker app only, and the webhook secret to the web app only. The SES variables in spec 0001 are never added. (*Note:* [spec 0012](../0012-local-dev-railway-environments/index.md) removed `secrets:coolify`; the keys are now `bitwarden()` references in `.env.production`, see the [Mailjet runbook](../../runbooks/email-mailjet.md).)
- The origin check compares links to the worker's `APP_URL`, while the reset link is built from the web's `BETTER_AUTH_URL`. They must be the same origin in every environment, as today (spec 0006).

**Critical test scenarios**:
- Happy path: request a reset in dev; the outbox holds a `.json` and a `.html`, both parts carry the link, and the row is `sent`. Verifies **AC-1**, **AC-2**, **AC-7**.
- Send with a stubbed Mailjet client: the request has `CustomID`, tracking off and no Reply-To; the row gets `sent` and the message id. Verifies **AC-4**.
- Failures (a stub `helpers` with `attempts` and `max_attempts`): a 503 then success sends once and ends `sent`; a 400, and a 200 whose message `Status` is `error`, each end `failed` / `provider_rejected` with no retry and one Sentry error with no address; a 503 on attempt 5 of 5 ends `attempts_exhausted` without throwing; a job for a `sent` row sends nothing; a `markSent` that finds the row already `delivered` logs and completes. Verifies **AC-4**, **AC-5**.
- Events: `sent` then `bounce` ends `bounced` with `delivered_at` kept; `bounce` then `sent` stays `bounced`; `bounce` with `hard_bounce` sets `bounce_hard` and `problem`; an event on a `failed` row clears `fail_reason`; a `spam` sends a Sentry warning; a wrong `MessageID` changes nothing; an array with one good and one unknown event applies the good one and answers 200; a db error answers 500; no auth answers 401 with no query run; garbage with auth answers 200. Verifies **AC-6**.
- Queue atomicity (integration): when `app_queue_send_email` fails, no row is left; a repeated `deliveryId` throws and leaves one row and one job. Verifies **AC-1**.
- Core: every row of the transition table, plus each refused move. Verifies **AC-6**.
- Access (integration): the app role cannot select, update or delete a row, and cannot insert a `sent` one; the platform role can do all three. Verifies **AC-9**.
- Privacy: a snapshot of logs and Sentry payloads from the tests above holds no `@`. Cleanup removes a 91 day old row and keeps an 89 day old one. Verifies **AC-8**.
- Render: every template renders both parts; the content rule refuses an unknown field; a colour test ties `colors.ts` to the tokens and checks the 4.5 to 1 pairs. Verifies **AC-2**, **AC-3**.
- Invite by email (e2e on the outbox): invite a leader by email; the outbox `.json` holds a link; open it in a fresh browser, set a password, land in the school; `email_verified` is true. Verifies **AC-12**, **AC-13**, **AC-15**.
- Superseded (integration): queue an email invite, then "Kopier ny lenke" before the job runs; the job ends `failed` / `invite_superseded`, sends nothing, and the copied link still works. The same after a withdraw, and after a second email (the first job ends superseded, the second sends). Verifies **AC-12**, **AC-13**.
- Retry (worker with a stub transport): attempt 1 makes a token and gets a 503, attempt 2 makes a new one and succeeds; only the second token's hash is stored. Verifies **AC-13**, **AC-5**.
- Token never stored: after an emailed invite, neither the job payload, the `email_delivery` row, the logs nor the Sentry stub contain the token. Verifies **AC-13**.
- Copied link: accepting it leaves `email_verified` false. Verifies **AC-15**.
- Email resend keeps the old link: after "Send på e-post igjen", the old link still accepts until the job runs, and stops once it has. Verifies **AC-12**, **AC-13**.
- Cleanup (integration): `auth_cleanup` on an emailed invite that expired 31 days ago nulls the token and `delivery_id` and does not fail. Verifies **AC-13**.
- Admin status: each AC-14 status shows its words on the list and the school page; a copied link shows none. Verifies **AC-14**.
- Access (integration): the platform role can insert only a `queued` row; the app role cannot call `member_invite_issue_for_email`. Verifies **AC-9**, **AC-13**.

## Build plan

Tracer Bullet: the first task is a thin thread through every layer (row, job, render, transport, event), then each later task thickens one strand.

1. Thin thread: the `email_delivery` migration with RLS and grants, `app_queue_send_email` raised to 5 attempts (same signature, `CREATE OR REPLACE`), `queueEmail` with its transaction, the new payload schema (the old shape removed), the reset flow on `queueEmail`, the transport result type, `send_email` marking `sent` or `failed` through the platform role (`transport_disabled` included), and the outbox writing `.json` and `.html` with the same stem (the e2e helper in `apps/web/e2e/auth.spec.ts` filters to `*.json`). Satisfies **AC-1**, **AC-7**, **AC-9**.
2. `packages/email`: React Email with Tailwind and `pixelBasedPreset`, the `Layout` (text wordmark, `hasLogo` false), the reset template, the new Paraglide messages, `colors.ts` with its contrast test, `renderEmail`, `preview-data.ts`, and `pnpm email:preview` on :3002 (compiling i18n first). The worker's `render.ts` goes. Satisfies **AC-2**, **AC-3**, **AC-10**.
3. Invite by email, on the outbox: the token helpers moved to `packages/db`, `member_invite.delivery_id` with its index and grant (cleared by withdraw and by `cleanupAuth`), `member_invite_issue_for_email`, the platform grants on `email_delivery` and `app_queue_send_email`, the `leader_invite` template and messages, the `delivery` choice in `inviteLeader` and `resendLeaderInvite`, `delivery_id` cleared by link and withdraw, the worker making the token, `invite_superseded`, `email_verified` on accept, and the AC-14 status words on the admin pages. This builds on spec 0008 milestone 2 (shipped) and does not wait for its milestones 3 and 4. Satisfies **AC-12**, **AC-13**, **AC-14**, **AC-15**.
4. Mailjet transport: `node-mailjet` behind `EmailTransport`, the per message `Status` check, the error classes for retry versus reject, the last attempt handling, the Sentry errors as tags, and the env union for `mailjet`. Before writing it, read Mailjet's Send API v3.1 error docs and record in the runbook which HTTP statuses and `ErrorCode`s mean a rate or daily cap (retryable). Satisfies **AC-4**, **AC-5**, **AC-7**.
5. Events: first read Mailjet's Event API docs and confirm that the callback URL accepts basic auth and that events carry `CustomID`, `MessageID`, `time`, `hard_bounce`, `error_related_to` and `error`; if any differs, stop and route back to `/architect`. Then `applyDeliveryEvent` in core with its tests, `/api/email/events` with basic auth and the platform write, the complaint warning, and the 90 day cleanup in `auth_cleanup`. Satisfies **AC-6**, **AC-8**.
6. Go live notes: `docs/runbooks/email-mailjet.md`, `.env.schema` and the Coolify sync for the new keys, and the owed live checks added to `verify.md`. Satisfies **AC-11**.

## Migration plan

**Strategy**: one release, no legacy path. Spec 0001's expand then contract rule is relaxed on purpose: production has no accounts and sends nothing, so an old shape job can only come from a dev or test reset in the seconds around a deploy.
**Phases**:
1. This release: migration `0017_transactional_email` adds `email_delivery`, changes `app_queue_send_email` in place (same signature, 5 attempts, EXECUTE also to the platform role), adds `member_invite.delivery_id` and `member_invite_issue_for_email`. Existing invites keep a null `delivery_id`, so they behave as copied links. The new worker accepts only the new payload. A job in the old shape fails validation and ends in Graphile's failed jobs, which the existing 7 day cleanup removes.
**Rollback**: revert the release. The old code never reads the new table. The old worker fails new shape jobs (in production nothing is sent anyway), and their rows stay `queued` until the 90 day cleanup: a harmless rollback leftover. Old code ignores `delivery_id` (there is no check for it to break), and a queued invite job fails on the old worker, so the invite stays as it was and you copy a link.
**Risks**: low. Production has no accounts and sends nothing until the domain exists.

## Consequences

**Positive**:
- One EU vendor with an EU parent replaces AWS: no AWS account, no IAM user, no SNS, no US transfer to explain for email.
- The admin area can onboard a school by email, and still by copied link, while spec 0008's rule that no raw token is stored stays true.
- An emailed invite proves the mailbox, so the first faglig leder gets `email_verified` true without a separate check.
- #11 and #30 queue a typed email in one call. #11 reuses `delivery_id`, `member_invite_issue_for_email` and the status words for teacher invites.
- No second copy of anyone's address; the delivery log is safe to keep for 90 days.
- Emails render the same in dev (outbox HTML and the preview) as in production.

**Negative / tradeoffs**:
- Mailjet does not sign its webhooks. A shared secret plus the id checks is weaker than a signature, so a leaked secret lets someone mislabel delivery rows (never send mail or read data).
- Mailjet keeps message content and logs on its side for its own retention period, including live reset links (valid one hour) and, later, invite links. Keep link lifetimes short.
- The free plan caps sending at about 200 a day; #30's digests need the paid plan.
- Mailjet's bounce domain is its own, so DMARC passes on DKIM alone (no SPF alignment). Fine for DMARC, but a broken DKIM record means quarantined mail.
- `node-mailjet` brings axios into the worker.
- A crash after Mailjet accepts but before the row is saved resends on retry (no idempotency key at Mailjet). Rare. The first message's events still set the right status; the second message stays untracked.
- Until the domain exists, production sends nothing: resets work only in dev and test (as today), and a production invite by email ends "E-post er slått av", so you copy a link instead.
- The admin never sees an emailed link. If the person cannot find the email, you send again or copy a new link, and either one kills the emailed link.
- A retry after an unclear send (Mailjet took it, but we saw an error) sends a second email, and the first one's link no longer works. The person uses the newest email.
- If you copy a new link in the seconds after the worker made its token but before it sent, that email still goes out with a dead link, and the admin page shows no status for it. Accepted: the copied link is the live one, and you chose it.
- On a first invite with transport `disabled`, the throwaway token keeps the invite "Invitert" with an expiry for 7 days, though nobody holds a working link. The status words say to copy a link instead.
- The platform role gains INSERT on `email_delivery` and the queue function, a small widening of what the admin code can do (queue our own templates only).

**Neutral**:
- Spec 0001's Email line, its email env vars, its SES follow up and its vendor list now point here.
- The plain text Paraglide renderer from spec 0006 is replaced; its message keys move into `packages/email`'s templates.
- Spec 0008 is amended where it says no email is queued and `email_verified` stays false (AC-8, AC-11); its copy link, rules, events and tokens are otherwise unchanged.

## Follow-up

- [ ] Get the product domain, then follow `docs/runbooks/email-mailjet.md`: SPF, DKIM, DMARC `p=quarantine` with `rua`, the Mailjet account, DPA, tracking off, event callback. Switch production to `EMAIL_TRANSPORT=mailjet`.
- [ ] Live checks once the domain is live (owed in `verify.md`): a real reset reaches a Gmail and an Outlook inbox (not spam); a send to Mailjet's bounce test address ends `bounced`; the events route marks `delivered` from a real event.
- [ ] Add your logo PNG at `apps/web/public/email/logo.png` (2x, about 240×64), then set `hasLogo` to true.
- [ ] Move DMARC to `p=reject` once a few weeks of `rua` reports are clean.
- [ ] #30: upgrade the Mailjet plan before digests ship.
- [ ] #35: list Mailjet as a sub processor on the privacy page; remove AWS.
- [ ] #11: teacher and office invites by email through the same `delivery_id` and `member_invite_issue_for_email`, a template of their own, the app role grants it needs, and a school read policy on `email_delivery` for the status words.
- [ ] For `AGENTS.md` (`/sync` owns it): add the `react-email` and `email-best-practices` skills (in `.claude/skills/`) to `## Agent skills`; add the Mailjet MCP server (`mailgun/mailjet-mcp-server`, read only) to `MCP servers:` once you connect it; add the community `mailjet` skill (`membranedev/application-skills`, routes through Membrane's cloud), the Resend skills and the Resend MCP to `Declined:`; replace "Amazon SES" with Mailjet in the stack. `packages/email` needs its own `AGENTS.md` (templates, the content rule, colours) and a pointer from root.
