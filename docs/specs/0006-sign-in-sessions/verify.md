# Verify: Sign in and sessions · spec 0006 · updated 2026-10-03
_Steps derived from spec 0006 acceptance criteria and its value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Seed first: `pnpm db:seed` (dev accounts `ola@example.no`, `kari@example.no`, `nils@example.no`, password `passord-for-utvikling`). Run web and worker: `pnpm dev`.

## UI / manual
- [x] Signed out, visit `/` → lands on `/logg-inn` → AC-5
- [x] Signed out, visit `/s/trafikkskole-sor?x=1` → `/logg-inn?til=%2Fs%2Ftrafikkskole-sor%3Fx%3D1`; sign in as Ola → back on that page → AC-5
- [x] Sign in as `OLA@EXAMPLE.NO` (any letter case) → cookie `better-auth.session_token` is `HttpOnly`, `SameSite=Lax`, not `Secure` on localhost; the response body is `{"ok":true}` with no token → AC-1, AC-17
- [x] Ola has two schools with full access and no last school → lands on `/velg-skole`, which lists Nord (Trafikklærer), Sør (Faglig leder) and Vest (Satt på pause) → AC-1, AC-16
- [x] Open Sør from the picker, then visit `/` → lands on `/s/trafikkskole-sor` (last school remembered) → AC-13, value: landing target
- [x] Open `/s/trafikkskole-vest` → "Skolen er satt på pause" → AC-13
- [x] Sign in as Kari (only active school is the closed Øst) → lands on Øst with the read only banner "Skolen er avsluttet…" → AC-13
- [x] As Ola, open `/s/trafikkskole-ost` (no membership) and `/s/NOPE` → "Fant ikke siden", status 404 → AC-13
- [x] An account with no membership lands on `/ingen-skole`, with "Logg ut" and a link to "Konto" → AC-16
- [x] Signed in, visit `/logg-inn?til=/konto` → `/konto`; visit `/logg-inn?til=//evil.example`, `?til=https://evil.example`, `?til=/logg-inn` → landing target every time → AC-5
- [x] Wrong password, then an unknown email → both show "Feil e-post eller passord" → AC-2
- [x] Empty form → "Skriv e-posten din" and "Skriv passordet ditt"; "Vis passord" toggles the field and its `aria-pressed` → AC-16
- [x] Account menu → "Logg ut" → `/logg-inn`; the session row is gone; `/konto` redirects to sign in → AC-6
- [x] Sign in from two browsers; on `/konto` in the first: both rows show browser and system, IP ("Ukjent" when none), started and last active in Oslo time, "Denne økten" on the current one, newest first → AC-10, value: browser, OS, IP, times, current
- [x] "Logg ut" on the other row → its next request goes to `/logg-inn` → AC-4, AC-10
- [x] With three sessions, "Logg ut av alle andre økter" → confirm dialog → only this one remains → AC-10
- [x] `/glemt-passord` with a real and an unknown email → the same answer both times; one JSON file in `.outbox` for the real one, with only the link `http://localhost:3000/tilbakestill-passord?token=…` → AC-7, AC-15, value: reset link, greeting
- [x] Request a reset 5 times for one account → 3 emails in the outbox, one reset token left in `verification` → AC-7
- [x] Open the link → the address bar drops the token at once; response has `Referrer-Policy: no-referrer` → AC-8, value: token handling
- [x] Set `password1234` (where api.pwnedpasswords.com is reachable) → refused as breached; set a 12+ character fresh one → `/logg-inn?melding=passord-endret` with "Passordet er endret…"; the old browser is signed out; the new password signs in; the same link again → "Lenken er utløpt eller brukt" → AC-8 · owed: the rest of this step passed; the live breach refusal passed on production through the same `checkBreached` (`admin:create --env prod` with `password1234`, [spec 0008 verify.md](../0008-school-provisioning/verify.md#production-the-runbook))
- [x] `/logg-inn?melding=noe-annet` shows no notice → value: notice after reset
- [x] Every new page passes axe at 390px and 1280px in light and dark, and works by keyboard → AC-16

## Commands
- [x] `pnpm test` → all unit and integration tests pass, including `apps/web/tests/features/auth/auth.int.test.ts` (throttle, events, reset, sliding session), `packages/db/tests/auth.int.test.ts` (atomic count, sessions, append only events, cleanup) → AC-2, AC-3, AC-4, AC-11, AC-12
- [x] `pnpm e2e` → `auth.spec.ts` and the axe run pass (worker started by Playwright) → AC-1, AC-5, AC-6, AC-7, AC-8, AC-10, AC-13, AC-15, AC-16, AC-17
- [x] `curl -s -o /dev/null -w '%{http_code}' localhost:3000/api/auth/get-session` (and `list-sessions`; POST `change-password`, `sign-up/email`, `update-user`, `revoke-session`) → 404 → AC-17
- [x] 10 wrong passwords for one email from one `x-forwarded-for`, spaced past the 5 per minute IP limit → the 11th, even the right password, answers 429 `EMAIL_THROTTLED` with `retryAfterSeconds` ≤ 900; another IP signs in; one `sign_in_failed`/`throttled` row → AC-3, AC-11, value: retryAfterSeconds
- [x] `select key from rate_limit` holds only `signin-email-ip:`, `signin-email:`, `reset-email:` hashes and Better Auth IP keys; no plain email → value: throttle keys
- [x] `select kind, reason, session_id, ip_address from account_event` after the steps above → `sign_in` (with session id, IP, browser), `sign_in_failed` (`wrong_password`/`throttled`), `sign_out`, `session_revoked` (one per ended session), `reset_requested`, `reset_done`, `password_set`; no row for unknown emails → AC-11, value: event user, IP, browser
- [x] As `gront_lys_app`: `update account_event …` and `delete from account_event …` → permission denied → AC-11
- [x] `echo 'et-nytt-langt-passord' | pnpm auth:set-password nils@example.no` → sessions ended, `password_set` written; an unknown email exits 1 and changes nothing → AC-9
- [x] `pnpm db:seed` twice → second run says "already seeded; dev passwords set"; refuses with `APP_ENV=production` → AC-9
- [x] `select graphile_worker.add_job('auth_cleanup', '{}')` (owner) → worker logs one `auth_cleanup done` line with counts; a second run logs all zeros; `_private_known_crontabs` holds `auth_cleanup` (`17 1 * * *`) → AC-12, value: cleanup schedule, `now` at job start
- [x] Production boot with `EMAIL_TRANSPORT=outbox` → worker refuses ("outbox is for dev and test") → AC-15
- [x] Production with `EMAIL_TRANSPORT=disabled` → a reset request still shows the answer; worker logs "email transport disabled" with no address → AC-15
- [x] Production, through the real URL: sign in with a made up header, `curl -H 'x-forwarded-for: 203.0.113.77' …/api/auth/sign-in/email`, then `select ip_address from session order by created_at desc limit 1` → your own public address, never `203.0.113.77` or null (Traefik replaces the header) → AC-3, AC-10, value: client IP · passed on production, recorded in [spec 0008 verify.md](../0008-school-provisioning/verify.md#production-the-runbook)

## Acceptance-criteria coverage
- AC-1 sign in, cookie, landing · AC-2 one message, no sign up · AC-3 throttle (integration) · AC-4 sliding and ended sessions · AC-5 `til` and redirects · AC-6 sign out · AC-7 forgot and cap · AC-8 reset rules and token handling · AC-9 `auth:set-password` and seed · AC-10 `/konto` sessions · AC-11 events and grants · AC-12 cleanup · AC-13 school layout · AC-14 account pair and guard (`server-fn-guard.test.ts`, `account-fn.int.test.ts`) · AC-15 transports · AC-16 pages and axe · AC-17 allow list
