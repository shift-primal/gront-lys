# Verify: School provisioning · spec 0008 · updated 2026-10-04
_Steps derived from spec 0008 acceptance criteria and its value sourcing table. `/check verify` runs these; `/test` locks the durable ones. Each milestone adds its own steps._

Run web against a migrated database: `pnpm dev`. Make an admin first: `pnpm admin:create <email>`.

## Milestone 1: create, invite, accept as a new account

### Commands
- [x] `pnpm admin:create <new email>` asks for a name and a password (no echo) → "Account created and made a system admin."; the account has `email_verified` false, a `system_admin` row, `account_event` `password_set` and `platform_event` `admin_created` → AC-1
- [x] The same command again → "That account is already a system admin. Nothing changed." and exit code 1 → AC-1
- [x] `pnpm vitest run apps/web/tests/features/access/server-fn-guard.test.ts` → passes, accepting the school, account, platform and invite pairs only → AC-3

### UI / manual
- [x] Signed out, open `/admin` → status 404, "Fant ikke siden", no redirect to `/logg-inn` → AC-2
- [x] Signed in as a faglig leder, open `/admin` → status 404, the same page → AC-2
- [x] As the admin, `/admin` lists each school with address, org number, status, the agreement date or "Mangler", and the leader state ("Invitert", the email, "utløper <date>" in Oslo time) → AC-4
- [x] At 390px the list stacks into one card per school with no sideways scroll → AC-4, AC-17
- [x] `/admin/skoler/ny`: typing "Ærlige Øvre Ås" suggests `aerlige-ovre-as`; once you edit the address it stays as you typed it → AC-5, value: suggested slug
- [x] Org number `123456789` → "Ugyldig organisasjonsnummer"; address `Ab` → "Adressen kan bare ha små bokstaver, tall og bindestrek, 3 til 48 tegn"; a taken address → "Adressen er allerede i bruk" → AC-5
- [x] An org number another school has → "En annen skole har samme organisasjonsnummer" before the school is created; creating still works and lands on its admin page → AC-5
- [x] Creating records one `platform_event` `school_created` → AC-5, AC-15
- [x] With no agreement, inviting → "Registrer databehandleravtalen først"; the form shows the Statens vegvesen notice → AC-7
- [x] Agreement dated after today → "Datoen kan ikke være etter i dag"; a valid one → "Signert <date> av <name>, versjon <v>" and `platform_event` `dpa_recorded` → AC-6, AC-15
- [x] Invite with a mixed case email → the link `<BETTER_AUTH_URL>/invitasjon#t=<43 characters>` shows once with "Kopier lenken nå. Den vises bare denne ene gangen."; after a reload it is gone; the account has the lower cased email, the name "Kari Nordmann", `email_verified` false; `platform_event` `leader_invited` → AC-8, AC-15
- [x] Open the link in a fresh browser → `Referrer-Policy: no-referrer`, `Cache-Control: no-store`; the fragment leaves the address bar; the token waits in `sessionStorage` `gl_invite`; the page shows the school name and the email read only → AC-10, AC-11
- [x] A short password is refused; a good one → signed in (session cookie) and lands on `/s/<slug>`; the member is `active`; `account_event` has `invite_accepted`, `password_set` and `sign_in`; `gl_invite` is cleared → AC-11
- [x] The used link → "Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny."; an expired link → "Invitasjonen er utløpt. Be den som inviterte deg om en ny lenke."; both clear `gl_invite` and show no school or email → AC-10
- [x] Eleven page loads of `/invitasjon` from one IP within a minute → the eleventh shows "For mange forsøk. Prøv igjen om 1 minutt."; each load makes one server call → AC-10
- [x] With the sign in refused (the email's throttle full), accepting still makes the member `active` and goes to `/logg-inn?melding=passord-satt` with "Passordet er satt. Logg inn for å fortsette." and the email filled in → AC-11
- [x] Every new page passes axe at 390px and 1280px in light and dark → AC-17

## Milestone 2: the rest of the invite

### UI / manual
- [x] On a school with a waiting invite, `/admin/skoler/<id>` shows "Send ny lenke" and "Trekk tilbake" under the leader line → AC-9
- [x] "Send ny lenke" shows a new link once (different from the first); the first link now answers "Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny."; `platform_event` `invite_resent` → AC-9, AC-10, AC-15
- [x] "Trekk tilbake" opens "Trekke tilbake invitasjonen?"; confirming shows "Invitasjonen er trukket tilbake", the leader line says "Ingen faglig leder", no link stays on screen, and the withdrawn link answers "not valid"; the member is `no_login` with no account and the link row keeps its email with no hash; `platform_event` `invite_withdrawn` → AC-9
- [x] Inviting the same email again with another given name reuses the same member row (its old name stays) and says "Navnet fra forrige invitasjon beholdes"; another email gets a new row → AC-8
- [x] Signed in as another account (the admin), the link shows "Invitasjonen gjelder en annen konto. Logg ut og prøv igjen." with "Logg ut", and accepts nothing → AC-12
- [x] In a fresh browser, a link for an account that has a password shows "Logg inn for å godta invitasjonen"; signing in through it comes back to `/invitasjon` with no fragment and the "Godta" button; "Godta" lands on `/s/<slug>`, the member is `active`, `account_event` has `invite_accepted` and `sign_in` but no `password_set`, and `gl_invite` is cleared → AC-12
- [x] A second invite link opened in the same tab (only the fragment changes) is read too, not left showing the first answer → AC-10
- [x] The admin page with a waiting invite, the withdraw dialog and the "Godta" page pass axe → AC-17

### Commands
- [x] `auth_cleanup` clears the hash and expiry of a link that expired more than 30 days ago and keeps its row and email; one that expired 10 days ago stays (`packages/db/tests/provisioning.int.test.ts`, and a run against the dev database: `invitesCleared: 1`) → AC-8
- [x] `pnpm vitest run packages/db/tests/provisioning.int.test.ts` → two parallel accepts, exactly one wins; an accept after a resend, a withdraw, or an active leader answers `invalid` and rolls back; a paused school accepts, a closed one refuses → AC-13

## Milestone 3: running schools

### UI / manual
- [x] A system admin with no school signs in and lands on `/admin`; one who can open a school lands as before (`tests/features/account/landing.test.ts`) → AC-16
- [x] The account menu shows "Konto", "Administrasjon", "Logg ut" for a system admin, and only "Konto", "Logg ut" for a faglig leder → AC-16
- [x] On `/admin/skoler/<id>`, "Navn" saves a new name with "Lagre navnet", the heading changes and "Navnet er lagret" shows; a save against an older version answers `stale` ("Skolen er endret siden du åpnet siden", checked in `actions.int.test.ts`) → AC-6
- [x] "Sett på pause" pauses the school: its faglig leder now sees "Skolen er satt på pause"; "Gjenoppta" brings the school back → AC-14
- [x] "Avslutt skolen" opens "Avslutte skolen?"; its button stays disabled until the address is typed in full; confirming shows "Skolen er avsluttet. Den kan ikke endres lenger." and the name form, pause and close buttons are gone → AC-14
- [x] The school page and the close dialog pass axe at 390px and 1280px in light and dark, with no sideways scroll at 390px → AC-17

### Commands
- [x] `pnpm vitest run packages/db/tests/provisioning.int.test.ts` → rename answers `stale` on an old version; pausing twice answers `invalid_transition`; a wrong slug closes nothing; a closed school refuses pause, resume, rename and a second close, and the database refuses its status change even for the owner (`23514`) → AC-6, AC-14
- [x] `pnpm vitest run apps/web/tests/features/admin/actions.int.test.ts` → create, agreement, rename, invite, resend, withdraw, pause, resume and close each leave exactly one `platform_event` with the admin as actor, and refused writes leave none → AC-15

## Milestone 4: proof

### Commands
- [x] `pnpm e2e` (or `playwright test e2e/provisioning.spec.ts` against a migrated branch) → five provisioning tests pass: create, invite and accept at 390px; the plain 404; resend, withdraw and accept after sign in; the admin landing and menu link; rename, pause, resume and close at 390px, with axe on the create form, the invite password form, the paused page, the close dialog and the closed school → AC-5, AC-11, AC-14, AC-16, AC-17
- [x] `playwright test e2e/a11y.spec.ts -g "/admin|/invitasjon"` → 32 runs pass (axe, no sideways scroll, no foreign requests) at 390px and 1280px in four colour modes → AC-17
- [ ] Before running e2e on the dev branch: `school_app_open_update` and `school_platform_open_update` on `school` have `WITH CHECK (true)`, as migration 0008 says (`select policyname, with_check from pg_policies where tablename = 'school'`); without it every close fails with "Noe gikk galt" → AC-14

### Production (the [runbook](../../runbooks/first-admin-and-school.md))
- [ ] `pnpm admin:create <email> --env prod` with `password1234` → "That password is in the Have I Been Pwned breach list. Nothing changed." → AC-1, spec 0006 AC-8
- [ ] The same command with a real password → "Account created and made a system admin." → AC-1
- [ ] Sign in on `https://grontlys.haugestol.com/logg-inn` → lands on `/admin`; the menu shows "Administrasjon" → AC-16
- [ ] Sign in with `x-forwarded-for: 203.0.113.77` → the newest `session.ip_address` is your own address → spec 0006 AC-3, AC-10

## Acceptance-criteria coverage (milestone 4)
- AC-1 · production steps 1 and 2 · AC-11 · e2e happy path · AC-14 · e2e running schools, the dev policy check · AC-16 · e2e landing and menu, production step 3 · AC-17 · both e2e commands
