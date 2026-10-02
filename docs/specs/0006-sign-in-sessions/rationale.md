# 0006. Sign in and sessions: decision record

## Context

The app has its tenancy (spec 0002), its permission check (spec 0004) and its UI kit (spec 0005), but nobody can sign in. `withSchool` takes a user id that today only tests and the seed supply. Slice 1's walking skeleton (#8) needs a real signed in faglig leder. Spec 0001 already chose the mechanism: self hosted Better Auth, database sessions in httpOnly cookies, and Better Auth's rate limiter stored in the database. This spec decides everything around that choice.

The forces:
- **Users and devices.** Faglig ledere open the app between lessons, often on a phone. Sign in must be quick and not ask too often, but a lost phone must be easy to cut off.
- **Data.** The app holds health data and deviation cases about named teachers (GDPR). A break in is the worst outcome, and it must be traceable afterwards. Personal data in logs and side tables must stay minimal and short lived.
- **Order of building.** Invites (#10, #11), email (#9), two factor (#12) and the audit viewer (#13) all come later. #7 must stand on its own without pulling them forward, but must not paint them into a corner.
- **Ownership.** One solo builder runs the whole system. Anything that can lock out a school's only leader, or needs a manual unlock, costs real support time.

## Options considered

### Option 1: Better Auth email and password, our own event table and email throttle, Graphile Worker for email and cleanup (chosen)

Use Better Auth for credentials, sessions, reset tokens and IP rate limits. Add a small amount of our own code for what it does not do: the per email and IP throttle, the account event log, a breach check with a timeout, an endpoint allow list, and the session list through server functions. Email and cleanup run as Graphile Worker jobs.

**Pros**: the hard parts (hashing, tokens, cookies, CSRF) stay in a maintained library; every rule this product needs is met; the worker and form patterns arrive with a real first use.
**Cons**: more moving parts in #7 than a minimal sign in; our code hooks into Better Auth's internals (`rate_limit`, hooks), which an upgrade can move.

### Option 2: Better Auth defaults only

Sign in, sessions and reset exactly as Better Auth ships them, using its client `listSessions` and `revokeSession`, with logging through pino only, and no worker until #8.

**Pros**: the least code; closest to the docs.
**Cons**: no per email throttle (an attacker rotating IPs is not slowed); the session list needs tokens in the browser; sign in history lost until #13; the reset email sent inline and rewritten later.

### Option 3: Magic link sign in (no passwords)

Sign in by a one time link sent to the email.

**Pros**: no passwords to steal or reset.
**Cons**: every sign in depends on email, which does not exist until #9; slow on a phone between lessons; the research (F-075) asks for email and password.

### Option 4: Hard account lockout

Option 1, but lock an account after N failures until a reset or a timer.

**Pros**: stops slow guessing completely.
**Cons**: anyone who knows a leader's email can keep them locked out; with no email until #9, a lock cannot even be cleared by reset.

## Rationale

Option 1 is the only one that meets the product's own rules: a traceable record of every sign in (F-075, F-067), a session list a person can act on (F-078), and resistance to guessing that cannot be turned against the leader. Option 2 leaves session tokens in the browser and loses months of sign in history, which a compliance tool cannot explain away. Option 3 fails until #9 exists and goes against the research. Option 4 trades a small guessing risk (already made harmless by the 12 character rule and the breach check) for a denial of service on the one person a school cannot work without. A plain per email throttle has the same flaw in a milder form, which is why the throttle is keyed on email and IP, with only a loose cap on the email alone.

Smaller calls made inside Option 1 (runner up in brackets):
- **No cookie cache** (a 5 minute cache): a cache makes "end this session" take up to 5 minutes, which is the moment it matters most.
- **Only four Better Auth endpoints exposed** (mount all of `/api/auth/*`): the rest would hand out session tokens and change passwords without the event log or the breach check.
- **Throttle per email and IP, plus a loose cap of 50 per email** (per email only): a stranger cannot keep a leader out from the leader's own network, while guessing spread over many IPs is still slowed.
- **"Last active" from `updated_at` with a 5 minute `updateAge`** (a separate `last_seen_at` column touched by our code): Better Auth already writes that column when it slides the session, so one setting replaces a column and custom code.
- **Our own breach check** (Better Auth's `haveIBeenPwned` plugin): the plugin has no timeout and fails closed, the opposite of the chosen behaviour.
- **Sessions listed and ended through server functions** (Better Auth client calls): keeps every token on the server, so an XSS bug cannot collect them.
- **Email throttle under an HMAC key in `rate_limit`** (counting `sign_in_failed` rows): it covers emails with no account, so the throttle does not reveal which emails exist, and it stores no plain email.
- **A second wrapper pair for account functions** (an allow list of files): keeps "every server function validates and checks" enforced by CI, not by review.
- **Event writes outside Better Auth's transaction, failures to Sentry** (fail the sign in): Better Auth exposes no shared transaction; blocking sign in on a log write would lock everyone out during a small database fault.
- **Fail open on the breach check** (fail closed): the length rule always holds, and a third party outage should not stop a leader resetting their password.
- **No name in the reset email** (greet by name): the job payload and outbox then hold the fewest personal fields, and schools never read `user.name` anyway (spec 0002).
- **Cleanup split across two connections** (give the platform role delete rights on sessions): keeps spec 0002's rule that the platform role touches as few tables as possible.
