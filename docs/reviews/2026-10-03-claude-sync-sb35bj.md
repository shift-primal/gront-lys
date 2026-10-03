# Review, claude/sync-sb35bj (spec 0006 sign in and sessions), 2026-10-03

**Reviewed by**: Claude Sonnet 5.5, fresh model review (author on Claude Opus 5.5)
**Scope**: 147 files, branch vs origin/main (merge base 7c3af12)
**Verdict**: Changes requested

## Summary
You built spec 0006: Better Auth with database sessions behind a four endpoint allow list, your own atomic email throttle, account events, password reset through Graphile Worker, the account pages and the daily cleanup. The work is careful and follows the spec closely. I found no blocker: I could not find a way to reach another account's data, to leak a session token, to read a reset token from a log, or to send someone off site through `til`. There is one major: a single IP can trip the email wide throttle, so a targeted lockout is far cheaper than the spec says. The minors are a boot check that does not run, a few silent failures, three security settings that no test would catch breaking, and some hardening. I read the code, the tests and the Better Auth 1.7.7 source it depends on. I did not run the test suites.

## Major
### 🟠 One IP can lock an email out for everyone, `apps/web/src/features/auth/auth.ts:98`
**Problem**: `countSignIn` adds every attempt to both keys, including attempts the email and IP key has already refused. After 10 attempts from one IP, each further attempt from that IP still adds to the email wide count. Better Auth's own IP limit allows 5 sign in requests a minute per IP, which is 75 in 15 minutes, and the email wide key refuses everyone after 50. Your own test shows the effect: after 10 wrong passwords and 2 refused attempts from one IP, the email's count is 12 (`apps/web/tests/features/auth/auth.int.test.ts:172`).
**Why it matters**: Anyone who knows a faglig leder's email can make that email refuse sign in from every IP, including the leader's own office network. One machine can keep it refused for about 5 minutes of every 15, and two or three IPs can keep it refused almost all the time. The spec's tradeoff says a stranger cannot lock a leader out from the leader's own network, and that it takes guesses spread over many IPs. Neither is true as built. The code matches the spec's throttle mechanics, so the spec's wording needs to change too.
**Suggested fix**: Count the email wide key only when the email and IP key did not refuse the attempt. Then one IP adds at most 10 to the email wide count per window, an attacker needs six or more IPs to pass 50, and the 50 limit still stops spread out guessing. Keep each key's own atomic statement. Add an integration test where one IP sends 60 attempts and a second IP still signs in, and update the "residual lockout" paragraph in spec 0006 (for /architect).

## Minor
### 🟡 The auth env is not checked at boot, `apps/web/src/nitro/startup.ts:35`
**Problem**: The startup plugin parses only `serverEnvSchema`. `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are parsed later, inside `serverContext()`, on the first request that needs them (`apps/web/src/features/auth/server.ts:52`). The comment in `.env.schema:43` says "Web refuses to boot while it is empty", which is not what happens.
**Why it matters**: AGENTS.md says bad env throws and stops the process at boot. With a missing or short secret, the web process logs "web ready", passes `/api/health`, and answers 500 on `/`, `/logg-inn` and every school page, so Coolify counts the deploy as healthy. `scripts/coolify-env.sh` refuses a missing key, but not a secret under 32 characters or a bad URL.
**Suggested fix**: Parse `authEnvSchema` in the startup plugin next to `serverEnvSchema`, so it fails before the first request, and add a case to `apps/web/tests/nitro/startup.test.ts`.

### 🟡 A failed reset email queue is silent, `apps/web/src/features/auth/auth.ts:269`
**Problem**: Better Auth awaits `sendResetPassword` through `runInBackgroundOrAwait`, which catches every error and only logs "Failed to run background task:". Your logger adapter (line 317) forwards the message and drops the error argument, so the cause is lost, and nothing goes to Sentry. If `queueSendEmail` throws (the `graphile_worker` schema is missing, the function call fails), the person sees the normal answer, no email is sent, and the `reset_requested` event is skipped as well.
**Why it matters**: Until SES arrives in production nothing would tell you reset is broken, and in dev a half installed worker schema looks like a working form.
**Suggested fix**: Wrap the body of `sendResetPassword` in try and catch like `record` does, call `deps.reportError(error)`, and log a line with ids only. Keep the same answer to the client. Add a test with a failing queue.

### 🟡 A reset request is slower for a real account, `apps/web/src/features/auth/auth.ts:161`
**Problem**: For an existing account the request does a token delete (your hook), the token insert (Better Auth), the queue call and the event insert, all awaited before the response. For an unknown email Better Auth does one dummy read to even things out. The sign in `after` hook has the same shape on a small scale: only a real account gets the extra `sign_in_failed` insert.
**Why it matters**: The answers are identical, but the response time can tell a real email from an unknown one. The limits (3 a minute per IP, 3 an hour per email) make measuring slow, so the risk is low, but it is the one enumeration signal left against AC-2 and AC-7.
**Suggested fix**: Do not await the token delete, the queue call and the event write on the response path (Better Auth's `advanced.backgroundTasks.handler` runs them in the background and logs failures), with failures going to Sentry as in the previous finding. Or make both paths do the same number of queries.

### 🟡 A failing hook can turn a good sign in into a 500, `apps/web/src/features/auth/auth.ts:216`
**Problem**: In the `after` hook only `record` is wrapped in try and catch. `clearThrottle` (line 235) and the `findUserIdByEmail` call inside `recordForEmail` are not. The spec says a failed log write must never fail a sign in.
**Why it matters**: A database blip after the session row is created gives the person an error although a session exists. On a wrong password, a blip turns the 401 into a 500, which the page shows as a different message from "Feil e-post eller passord".
**Suggested fix**: Catch these calls, send the error to `reportError`, and let the sign in answer stand. Add a test with a failing `clearThrottle`.

### 🟡 `/reset-password` has no limit of its own and calls HIBP before the token is checked, `apps/web/src/features/auth/auth.ts:179`
**Problem**: Only sign in and request reset have custom rules (lines 298 to 308). `/reset-password` gets Better Auth's default of 100 requests per 10 seconds per IP, and the hook calls the Pwned Passwords API for every request with a valid length password, before it looks at the token.
**Why it matters**: One IP can make your server send about 10 outbound requests a second. If HIBP starts refusing your server's IP, every answer becomes `unknown`, and the check fails open: breached passwords are accepted with only a Sentry warning.
**Suggested fix**: Add a custom rule for `/reset-password` (for example 5 per 60 seconds per IP). Also look the token up without consuming it (`findVerificationValue`) before the HIBP call, and skip the call for a token that does not exist.

### 🟡 Trust in the client IP is unchecked, `apps/web/src/features/auth/auth.ts:351`
**Problem**: Spec 0006 says an e2e or deploy check confirms that Traefik replaces a spoofed `x-forwarded-for`. I found no such check in `prod.spec.ts`, `deploy.yml` or the runbooks. Better Auth 1.7.7 accepts the header only when it has exactly one value. With two or more values it returns no IP, and the rate limiter falls back to one shared `no-trusted-ip` bucket for everyone.
**Why it matters**: If Traefik appends instead of replacing, or a proxy such as Cloudflare is added later, the sign in limit becomes 5 per minute for the whole site (a one request a second lockout of every user), and every `email_ip` key uses `unknown`. If Traefik passes a client value through unchanged, per IP limits can be dodged by rotating the header. Both outcomes depend on a Coolify setting nobody has looked at.
**Suggested fix**: Add the check the spec asks for. The simplest is a step in `verify.md` and a runbook: sign in through the real URL with a made up `x-forwarded-for`, then read `session.ip_address` and confirm it is your real address. Write down in the runbook that a CDN in front means this must be revisited.

### 🟡 Three security settings have no test that would fail if they broke, `apps/web/src/features/auth/auth.ts:243`
**Problem**:
- Origin and CSRF check (line 243): Better Auth skips its origin check when `NODE_ENV` is `test`, so `auth.int.test.ts` never runs it, and no e2e test posts from another origin.
- The pruning workaround (line 306): the `/__email-throttle-windows` rule is what stops Better Auth from deleting your 15 minute and 1 hour throttle rows after 60 seconds (it prunes rows older than its longest window whenever any window rolls over). The spec says the throttle tests guard it, but every throttle test finishes within a minute, so none would notice.
- `Referrer-Policy: no-referrer` on `/tilbakestill-passord` (`apps/web/src/routes/tilbakestill-passord.tsx:13`): `verify.md` records a manual check, but no test asserts the header (AC-8).
**Why it matters**: All three protect the sign in and reset paths. Each is correct today (I checked the Better Auth source for the first two), but a Better Auth upgrade or a tidy up of the config could remove them without any test failing.
**Suggested fix**: Set `advanced.disableOriginCheck: false` explicitly so the tests run the real check, and add a cross origin POST to `/sign-out` with a cookie that expects 403. Add an integration test that inserts a `signin-email:` row at count 50 with a start 14 minutes ago, forces a Better Auth window rollover, and asserts the row survives. Add a Playwright assertion for the `Referrer-Policy` response header.

### 🟡 The seed can put the known dev password on a branch that holds real schools, `packages/db/src/scripts/seed.ts:56`
**Problem**: The check order is `seeded` first, then `others`. A branch that has the four seed schools and also other schools takes the "already seeded" path, which now calls `setDevPasswords()`. The only production guard is `APP_ENV`, and the comment at line 50 says `APP_ENV` says nothing about where `DATABASE_URL_UNPOOLED` points.
**Why it matters**: It sets `passord-for-utvikling` (public in this repo) on `ola@`, `kari@` and `nils@example.no` on a database that holds real schools. The odds are low, the harm would be a known password on a real account.
**Suggested fix**: Check `others` first and refuse, or reset passwords only when the branch holds nothing but the seed schools.

### 🟡 `openSchool` holds one database connection and asks for a second, `apps/web/src/features/school/open-school.ts:17`
**Problem**: The handler runs inside `withSchool` (one pooled connection in a transaction) and calls `rememberLastSchool(serverContext().db, …)`, which takes another connection from the same pool. The pool is `max: 10` (`packages/db/src/client.ts`) and is shared with Better Auth's session reads and every account function. The school layout's `beforeLoad` calls `openSchool` on every navigation inside a school.
**Why it matters**: With 10 `openSchool` calls in flight at once, each holds a connection and waits up to 10 seconds for a second one, then fails. That is unlikely at today's size, but it is a bad failure shape.
**Suggested fix**: Write the last school after `withSchool` has returned, or use the transaction's `tx` when the school is open for writing and a separate step only for a closed (read only) school.

### 🟡 The worker is given the session signing secret, `scripts/coolify-env.sh:11`
**Problem**: One key list is synced to both Coolify apps, so the worker also gets `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`, which it never reads. The web app gets `EMAIL_TRANSPORT`, which it never reads.
**Why it matters**: The worker will run headless Chromium for PDFs later (#33). Whoever controls that process could then forge session cookies. Least privilege says the secret should not be there.
**Suggested fix**: Keep one key list per app.

### 🟡 Failed `send_email` jobs keep the address and a live link, `packages/db/src/auth.ts:201`
**Problem**: After 3 failed attempts Graphile Worker leaves the job in its table with the payload (the address and the link with the token) and the error. `cleanupAuth` does not touch it.
**Why it matters**: The email address stays indefinitely (GDPR retention), and the link works for up to an hour after it was made. Only failures stay; successful and `disabled` transport jobs are removed.
**Suggested fix**: Let `auth_cleanup` delete failed `send_email` jobs older than a set number of days (7, for example) through the worker's own connection, and add the count to the log line.

## Nits
- ⚪ `apps/web/src/features/account/sessions.ts:13`, `requestFacts` takes the first `x-forwarded-for` entry without checking it is an IP, while Better Auth returns no IP for a multi value header. The two can disagree, and the `session_revoked` event can hold any string. Reuse `getIP` or the same single value rule.
- ⚪ `apps/web/src/features/auth/auth.ts:244`, reset tokens (and session tokens) sit in clear text in the database. Better Auth's `verification.storeIdentifier` can hash the identifier. If you adopt it, `deleteResetTokens` must stop matching on `LIKE 'reset-password:%'` and match on `value` instead.
- ⚪ `packages/ui/src/strings.tsx:18`, `hidePassword` (and the `ui_hide_password` message) is never used. The toggle keeps one label with `aria-pressed`, which is the right pattern, so remove the dead string.
- ⚪ `packages/config/src/scrub.ts:9`, the scrub runs on pino's merge fields only. `Error` objects (serialised after the formatter) and the message string are not covered, and Nitro's own request error log, which prints the URL, goes around pino. I did not check what Nitro prints.
- ⚪ `packages/db/src/jobs.ts:13`, `link` accepts any http or https URL. When SES arrives, have the worker check that the link starts with the app's origin, so a compromised app role cannot send phishing mail from your domain.
- ⚪ `apps/web/src/features/access/school-fn.ts:104`, every signed out hit on a `/s/...` page writes a `permission_denied` warn line, which bots will fill. Log it at info, or skip it when there is no session.
- ⚪ `packages/i18n/messages/nb.json:190`, a one minute wait reads "Prøv igjen om 1 minutter". The spec fixes the sentence, so change both together if you want "1 minutt".
- ⚪ `apps/web/src/features/account/account-page.tsx:63`, `endSession` and `endOtherSessions` can answer `unauthenticated` when the session ended meanwhile, and the page then says the session is gone or that there were none to end. The reload that follows redirects to sign in, so this is cosmetic.
- ⚪ `packages/config/src/env.ts:73`, `BETTER_AUTH_URL` accepts plain `http` in production, while the cookies and reset links assume https. Require https unless the host is localhost.
- ⚪ `apps/web/src/features/account/account-page.tsx:154`, spec 0001 plans HSTS, a strict CSP and `frame-ancestors 'none'`, and I found nothing in the repo that sets them. `SameSite=Lax` already keeps the session cookie out of cross site frames, so the risk is small, but this is the first change with signed in pages that have buttons that change state. Add the headers, or say in the runbook that Traefik sets them.
- ⚪ `apps/web/AGENTS.md:24` and `apps/worker/AGENTS.md:3`, still describe the school pair only and an empty worker. The spec assigns this to `/sync`, so just do not forget it.

## Strengths
- The email throttle is one atomic upsert per key, counted before the password is checked, with a window start that a refused attempt never moves. It is tested with 20 parallel attempts against a real database, and the keys are keyed hashes, so no plain email lands in `rate_limit` or in a log.
- The endpoint allow list lives in the route, not in Better Auth config, and the `after` hook strips the session token from the sign in body. The unit tests, the integration tests and the e2e test all prove the 404s and the missing token.
- `safeReturnPath` is a small pure function with strict rules, tested against the usual bypass strings, and it is used in both the redirect and the form.
- The database side is tight: `account_event` is append only for the app role, the platform role can update only the IP and browser columns, and the catalog guard was widened narrowly (an INSERT only exemption for named log tables, plus a check that the app role cannot update or delete them).
- Queueing goes through one `SECURITY DEFINER` function with a fixed `search_path` and revoked public access, instead of broad grants on Graphile Worker's tables.
- An unknown email and a wrong password are treated the same in the message, the throttle, the status code and (apart from the small timing point above) the work done. The reset flow answers the same for every email, including when the cap is hit.
- Revocation is correct and immediate: no cookie cache, deletes and `session_revoked` rows in one transaction, and a two browser e2e test for it.

## Test coverage
Covered well: the throttle (limit, parallel counting, window start, clearing on success, unknown email), event writes and the grants on `account_event`, cleanup and its second run, the reset flow (single use, newest token only, cap of 3, breach refused, breach check down, short password), the session slide, the allow list, the open redirect strings, the guard test with the account pair, and e2e for sign in, reset, revocation, the picker and the axe run.

Not covered, and listed above: the origin and CSRF check (skipped under `NODE_ENV=test`), the pruning workaround, the `Referrer-Policy` header, a failing `after` hook, one IP flooding the email wide count, and the boot check for the auth env. `PasswordInput` has no unit test, only e2e. Nothing runs the bundled worker (`dist/index.js` built by esbuild); the e2e run uses `tsx`. The live Pwned Passwords call is still open in `verify.md`: the range API use looks right (5 character prefix, `Add-Padding`, padded rows ignored, 3 second timeout), but nobody has seen it answer.
