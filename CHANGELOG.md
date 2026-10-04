# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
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

### Changed
- School pages live under `/s/<slug>/`, and the school layout opens the school through `withSchool` first: an unknown school shows the not found page, a paused school the paused notice, and a closed school the read only banner.
- School server functions take the account from the session, and the menu follows your role in the open school instead of always showing the faglig leder's menu.
- `/` has no page of its own any more: signed out goes to `/logg-inn`, signed in goes to your school, the picker or `/ingen-skole`.
- `pnpm db:migrate`, and so the deploy, now installs or upgrades Graphile Worker's schema after the Drizzle migrations. This change adds migrations `0014_auth_sessions` and `0015_queue_send_email`.

### Security
- Guessing is slowed down instead of locking accounts: at most 5 sign in attempts a minute per IP, then a limit per email and IP, and a limit per email from all IPs. A wrong password and an unknown email get the same answer. An attempt one IP already had refused does not count toward the limit for all IPs, so one machine cannot lock an email out for everyone (see [the review](docs/reviews/2026-10-03-claude-sync-sb35bj.md)).
- Only four Better Auth endpoints answer (`sign-in/email`, `sign-out`, `request-password-reset`, `reset-password`); every other one gives 404, so there is no sign up from the web. The session token never reaches the browser.
- A `token` value in a URL (the reset link) is scrubbed from every log line and from Sentry events and breadcrumbs.
- A closed school stays closed on every path, not only through `withSchool`: the database refuses any insert into a school table and changes no row on an update or delete, for the app role and the platform role alike (restrictive policies on every school table, migration `0008`). The catalog guard fails CI when a school table lacks them (see spec 0002, #3).

### Fixed
- A waiting faglig leder invite can no longer get stuck. A handover to an active teacher or deputy lead withdraws it in the same transaction, so the new leader can invite their own successor; when the leader who sent it has left, the platform can withdraw or relink it, or the successor can still accept it; and reactivating a former leader beside it answers `faglig_leder_invite_pending` (spec 0002, #3).
