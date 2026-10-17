# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Production moves to `grontlys.haugestol.com` and staging to `staging-grontlys.haugestol.com`, with staging behind Cloudflare Access ([bootstrap runbook, step 8](docs/runbooks/bootstrap-environment.md#8-domains)). New env for web: `CLIENT_IP_HEADER` (`x-real-ip` by default, `cf-connecting-ip` on staging), the header the sign in throttle reads the client IP from.
- New env for web: `EMAIL_TRANSPORT`, so the people page can tell whether email is on (spec 0010). Unset counts as `disabled`. `pnpm secrets:coolify` now sends it to the web app too.
- Sign in with email and password on `/logg-inn`, with database sessions that last 7 days and move forward while you keep using the app. Signing in takes you to your school (`/s/<slug>`), to a school picker on `/velg-skole` when you belong to two or more, or to `/ingen-skole` when you have none. A safe `til` path brings you back to the page you first asked for (see spec 0006, #7).
- An account menu in the top bar with Konto and Logg ut.
- Password reset. `/glemt-passord` gives the same answer for every email and queues a reset link that works once, for 1 hour. `/tilbakestill-passord` takes a new password of 12 to 128 characters, refuses one found in the Have I Been Pwned breach list, and ends every session of the account.
- `/konto` lists every place your account is signed in (browser, IP, when it started, when it was last active) and lets you end one session or all the others.
- An `account_event` record of every sign in, failed sign in on an existing account, sign out, ended session, reset request, finished reset and password set from the terminal. The app can add rows, never change or delete them.
- Graphile Worker in the worker process, with two jobs. `send_email` writes each email to an outbox folder in dev and test, and is switched off in production until #9 adds SES. The daily `auth_cleanup` removes expired sessions and tokens, clears IP and browser after 90 days, deletes events after 5 years, and checks in with Sentry Crons.
- `pnpm auth:set-password <email>` sets or replaces an account's password from the terminal and ends its sessions. `pnpm db:seed` now gives the seeded accounts the dev password `passord-for-utvikling`.
- `accountInput(…)` and `accountHandler(…)` for server functions that run outside a school. The CI guard now accepts this pair as well as the school pair.
- `PasswordInput` in `packages/ui`: a password field with a show and hide toggle.
- New env: `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` for web, `EMAIL_TRANSPORT` (and `OUTBOX_DIR` in dev and test) for the worker. The worker refuses to start in production with `EMAIL_TRANSPORT=outbox`.
- `pnpm admin:create <email>` (`--env dev|test|prod`) makes an account a system admin, creating it first when no account has that email. It asks for a name and a password without echoing it, and refuses a password from the breach list (see spec 0008, #10).
- A system admin area. `/admin` lists every school with its address, org number, status, data processing agreement and leader state. `/admin/skoler/ny` creates a school and suggests its address from the name. `/admin/skoler/<id>` records the data processing agreement, invites the first faglig leder, renames the school, and pauses, resumes or closes it. Closing needs the school's address typed in full and cannot be undone.
- Inviting the first faglig leder needs a recorded data processing agreement and shows a one time link (`/invitasjon#t=…`) that lasts 7 days. "Send ny lenke" replaces it and stops the old link at once; "Trekk tilbake" stops it and lets you invite again, reusing the same leader row for the same email.
- `/invitasjon` shows the school and the email. A new account sets a password and is signed in to the school. An account that already has a password signs in first and presses "Godta". Signed in as another account, the page asks you to sign out.
- `platform_event`, an append only record of every admin action: one row per write (admin created, school created, renamed, agreement recorded, paused, resumed, closed, leader invited, invite resent, invite withdrawn), none for a refused one.
- A runbook for getting the first system admin and school into production: [docs/runbooks/first-admin-and-school.md](docs/runbooks/first-admin-and-school.md).
- `platformInput(…)`/`platformHandler(…)` for admin server functions and `inviteInput(…)`/`inviteHandler(…)` for the invite page. The CI guard accepts both pairs, the invite pair only in `features/invite/`.
- Real outgoing email through Mailjet (see spec 0009, #9). The worker sends each email as an HTML part and a plain text part, built with React Email from bokmål messages, with open and click tracking off and no reply address. A send gets up to 5 attempts: a network error, a timeout, a rate limit or a server error tries again, and any other refusal fails at once with a Sentry error.
- `packages/email` with two templates, the password reset and the faglig leder invite. `pnpm email:preview` shows every template on port 3002, and `pnpm email:colors` copies the email colours from the UI tokens.
- `email_delivery`, one row per email that follows it from queued to sent, delivered, bounced, complained or failed. It holds no address, subject or body, and the daily `auth_cleanup` deletes rows after 90 days.
- `POST /api/email/events` takes Mailjet's delivery events behind basic auth and moves each row along. A spam complaint sends a Sentry warning. The route answers 404 when `MAILJET_WEBHOOK_SECRET` is unset.
- `queueEmail(…)` in `packages/db` queues a typed email and its delivery row in one transaction, so later features need no email plumbing of their own.
- A runbook for going live with Mailjet (domain records, the account and its DPA, the event callback, the live checks): [docs/runbooks/email-mailjet.md](docs/runbooks/email-mailjet.md).
- New env: `EMAIL_TRANSPORT=mailjet` for the worker, which then needs `EMAIL_FROM`, `MAILJET_API_KEY` and `MAILJET_API_SECRET`, and `MAILJET_WEBHOOK_SECRET` for web. `pnpm secrets:coolify` sends them only when production uses `mailjet`.

- Two factor with an authenticator app (see spec 0014, #12). `/konto/to-trinn` sets it up with a QR code and gives 10 recovery codes that work once each. After the password, `/logg-inn` asks for a code from the app or a recovery code. A faglig leder and a system admin must turn it on before they can use the app; everyone else may.
- "Husk denne nettleseren" on the code step skips the code in that browser for 30 days. `/konto/to-trinn` shows how many browsers are remembered and forgets them all at once.
- On `/konto/to-trinn`: "Lag nye koder" (the old codes stop working), "Sett opp på nytt" (a new app, the old one stops) and "Slå av" (not offered to a faglig leder or a system admin). Each asks for your password, and for a code step up as well.
- Step up: on the people page a role change, deactivate, reactivate, the reset email and the two factor reset, changing your own email, and pause, resume, close and the leader's two factor reset in `/admin` ask you to confirm it is you, with a code (or your password when you have no two factor), unless you did so in the last 10 minutes. The action runs as soon as you confirm.
- A faglig leder can reset a person's two factor from the people page. It turns two factor off, ends their sessions and remembered browsers, and emails them a notice (`two_factor_reset`).
- Support can reset a faglig leder who lost both phone and codes from `/admin/skoler/<id>`. It also removes their password and sends the reset email to their own address. [docs/runbooks/two-factor-recovery.md](docs/runbooks/two-factor-recovery.md) covers checking who is asking by phone, and restoring a system admin by hand.
- "Bytt passord" on `/konto` takes your current password, ends every other session and remembered browser, and keeps you signed in.
- "Bytt e-post" on `/konto`. A verified address approves the change first, then a link to the new address makes it; an unverified one gets only the second link. Each link works once for 1 hour and never signs you in (`/bekreft-epost`). "Avbryt" stops a change in progress. Two new emails: `email_change_approve` and `email_change_confirm`.
- Every case can carry one category, and a deviation must have one: "Hendelse med kjøretøy", "Utstyr i stykker", "Hendelse med elev i bilen", "Brutt rutine", "Nestenulykke" or "Annet" (see spec 0018, #19). The faglig leder changes it in "Ansvar og frist", which writes a line on the timeline. Older deviations show "Ikke satt".
- "Meld avvik" asks what kind of deviation it is, when it happened (today by default, never after today), a vehicle for a vehicle incident, how it was found, and which teacher it concerns. The teacher is only a suggestion: it gives nobody access to the case. "Hva det gjelder" on the case page shows and edits these details.
- Every free text field on a deviation reminds you not to write health data, sick leave or criminal matters, and to write a student ID instead of a name.
- "Personer" on a deviation lets the faglig leder and the owner add or remove the affected teacher, from the list or from the reporter's suggestion, after a confirm, since that teacher then sees the case (see spec 0018, #19).
- Four new sections on a deviation: "Fakta" and "Uttalelser" (entries that are never edited, a mistake is corrected by a new entry), "Parter" (teachers, office, students by ID and others), "Vurdering" (what was found, and whether it needs immediate action, with a hint to raise the severity) and "Konklusjon" (the outcome).
- A leader (the faglig leder, or a deputy in their area) can share a single fact or statement with the affected teacher, or stop sharing it. The affected teacher sees only what was shared, and naming someone in "Parter" gives them no access.
- A deviation in handling can only be closed as handled once "Konklusjon" is saved (see spec 0018, #19). Until then the close dialog says so and links to the section instead of closing. Closing a deviation straight from "Meldt" asks why it is closed without handling.
- "Avvik" in the main menu, for every role, lists every deviation you may see, newest first, 50 at a time with "Vis flere" (see spec 0018, #19). Each row shows the reference, when it was reported, what kind it is, the class, the title, the severity, the step, who is responsible, how many days an open one has been waiting, and who reported it where you may see that. Filter by status (open cases by default), any number of severities, one class and one kind, "Ikke satt" and "Uten klasse" included; the filters stay in the address, so a reload or a shared link keeps them. On a phone each deviation is a card.

### Changed
- School pages live under `/s/<slug>/`, and the school layout opens the school through `withSchool` first: an unknown school shows the not found page, a paused school the paused notice, and a closed school the read only banner.
- School server functions take the account from the session, and the menu follows your role in the open school instead of always showing the faglig leder's menu.
- `/` has no page of its own any more: signed out goes to `/logg-inn`, signed in goes to your school, the picker or `/ingen-skole`.
- `pnpm db:migrate`, and so the deploy, now installs or upgrades Graphile Worker's schema after the Drizzle migrations. This change adds migrations `0014_auth_sessions` and `0015_queue_send_email`.
- A system admin with no school lands on `/admin` after sign in, and the account menu shows "Administrasjon" to system admins only.
- `/logg-inn?melding=passord-satt` shows "Passordet er satt. Logg inn for å fortsette." with the email filled in, for when an invite sets the password but the sign in after it is refused.
- The daily `auth_cleanup` also clears invite links that expired more than 30 days ago; the invite row and its email stay for a new invite.
- Migration `0016_school_provisioning` adds the agreement columns on `school`, `member_invite` and `platform_event`. The catalog guard now also fails when the `school` open update policies lack `WITH CHECK (true)`, which would make every close fail.
- Mailjet replaces the planned Amazon SES (spec 0001), so AWS never joins the stack. Production stays on `EMAIL_TRANSPORT=disabled` until the product domain exists, and a disabled send now ends its delivery row as failed.
- Inviting the first faglig leder now sends the invite by email ("Send invitasjon på e-post"), with "Lag lenke i stedet" as the fallback. A waiting invite offers "Send på e-post igjen", "Kopier ny lenke" and "Trekk tilbake" in place of "Send ny lenke". The worker makes the link just before sending, so the raw token is still never stored, and the admin pages show what happened to the email ("E-post levert", "E-posten kom ikke fram" and so on).
- Accepting an emailed invite marks the address as verified. Accepting a copied link does not.
- The reset email now has a button with the link written out below it, and the outbox in dev and test writes a `.html` file beside each `.json`.
- `send_email` jobs take only the new payload (`deliveryId`, `to`, `template`, `fields`). Migration `0017_transactional_email` adds `email_delivery` and `member_invite.delivery_id`.

- Migrations `0022_two_factor` to `0025_review_fixes` add `two_factor`, `email_change`, `session.confirmed_at` and the new account events, and widen the platform role to exactly what a support reset needs.

- Migration `0028_general_deviations` adds `case_file.category` with a CHECK generated from the case types, and the `category_changed` event kind. The description of a deviation now saves through `saveDeviationSection`; `updateCaseFields` keeps only "Ansvar og frist".

### Security
- Guessing is slowed down instead of locking accounts: at most 5 sign in attempts a minute per IP, then a limit per email and IP, and a limit per email from all IPs. A wrong password and an unknown email get the same answer. An attempt one IP already had refused does not count toward the limit for all IPs, so one machine cannot lock an email out for everyone (see [the review](docs/reviews/2026-10-03-claude-sync-sb35bj.md)).
- Only four Better Auth endpoints answer (`sign-in/email`, `sign-out`, `request-password-reset`, `reset-password`); every other one gives 404, so there is no sign up from the web. The session token never reaches the browser.
- A `token` value in a URL (the reset link) is scrubbed from every log line and from Sentry events and breadcrumbs.
- A closed school stays closed on every path, not only through `withSchool`: the database refuses any insert into a school table and changes no row on an update or delete, for the app role and the platform role alike (restrictive policies on every school table, migration `0008`). The catalog guard fails CI when a school table lacks them (see spec 0002, #3).
- Every admin page and server function answers the plain 404 to anyone who is not a system admin, signed in or not, so the admin area does not show that it exists. Admin work runs on the platform database role.
- An invite token is stored only as its SHA-256 hash. The link carries it in the URL fragment, which the page moves into `sessionStorage` and removes from the address bar; the page sends `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, and the `#t=` fragment is scrubbed from logs and Sentry like reset tokens. The invite page allows 10 server calls a minute per IP.
- The email events route checks its secret in constant time before reading the body, refuses a body over 256 KB, and changes a row only when the event's ids match it. Logs and Sentry events from sending and from the route carry delivery ids, templates and codes only, never an address.
- The app role may only insert a delivery row in its first, queued state, and cannot read, change or delete one. Only the platform role reads and updates them.

- The code step allows 5 tries per challenge. Wrong codes count per account and IP (10 in 15 minutes) and per account (20 an hour), and the owner gets an email the first time the account count refuses. Turning two factor on ends every other session. Step up allows 5 tries per session in 15 minutes and never touches the sign in lockout. A remembered browser counts only for the account it was remembered for.
- An email change ends when you change or reset your password, or when your two factor is reset. An account may ask for an email change 3 times an hour. The platform role may remove a password but never set one (a database trigger), so a leaked platform connection cannot take over an account.
- Two factor secrets and recovery codes are stored encrypted. Email change links are stored only as their SHA-256 hash.

### Fixed
- A waiting faglig leder invite can no longer get stuck. A handover to an active teacher or deputy lead withdraws it in the same transaction, so the new leader can invite their own successor; when the leader who sent it has left, the platform can withdraw or relink it, or the successor can still accept it; and reactivating a former leader beside it answers `faglig_leder_invite_pending` (spec 0002, #3).
- Support's leader reset clears the leader's reset email limit first, so the reset email always goes out, even after someone else has asked for 3 resets for that address ([the review](docs/reviews/2026-10-16-feat-two-factor-step-up-account.md)).
