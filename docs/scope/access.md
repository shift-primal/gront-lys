# Epic: Account and access

Signing in, getting people into a school, and keeping accounts safe. Back to [the scope index](./index.md).

## Slice 1: Core loop

### 7. Sign in and sessions · done · GA
Real sign in for the walking skeleton (F-075): email and password, secure sessions, sign out, forgot password, and a list of active sessions you can end (F-078). The same approach covers setting a password from an invitation later.
**Done when:** a faglig leder can sign in, stay signed in safely, reset a forgotten password, see and end their sessions; failed attempts are rate limited and every sign in is recorded.
spec [0006](../specs/0006-sign-in-sessions/index.md) · code in `apps/web/src/features/auth/`, `apps/web/src/features/account/`, `apps/web/src/features/access/account-fn.ts`, `apps/web/src/routes/`, `packages/core/src/auth/`, `packages/db/src/auth.ts`, `packages/db/migrations/0014_auth_sessions.sql`, `packages/db/migrations/0015_queue_send_email.sql`, `apps/worker/src/`
- [x] Design it (spec): `/architect sign in and sessions`
- [x] Build it: `/develop sign in and sessions`
  - [x] Thin thread: the auth tables, Better Auth behind the endpoint allow list, `/logg-inn`, landing in `/s/<slug>`, sign out, the first events (AC-1, AC-4, AC-6, AC-13, AC-16, AC-17)
  - [x] Account scope: `accountHandler` and the guard, `/velg-skole`, `/ingen-skole`, safe `til` redirects (AC-1, AC-5, AC-14, AC-16)
  - [x] Throttle and failure records: IP limits, the email and IP throttle, `sign_in_failed` (AC-2, AC-3, AC-11)
  - [x] Reset through the worker: Graphile Worker, `send_email` and the outbox, forgot and reset pages, breach check, `auth:set-password` (AC-7, AC-8, AC-9, AC-11, AC-15, AC-16)
  - [x] Account page and cleanup: `/konto` sessions, ending sessions, the `auth_cleanup` cron (AC-10, AC-11, AC-12, AC-16)
- [x] Verify it: `/check verify sign in and sessions`
- [x] Test it: `/test sign in and sessions`
- [x] Review it (fresh model): `/check review sign in and sessions`, changes requested, see [the review](../reviews/2026-10-03-claude-sync-sb35bj.md); every finding fixed, what is still owed is in the [known limits](./index.md#known-limits)
- [x] Document it: `/document sign in and sessions`, see the [changelog](../../CHANGELOG.md)

## Slice 2: People in the school

### 9. Transactional email · done
Reliable outgoing email for invitations, password resets, and later notifications, with sender setup that lands in the inbox, not spam.
**Done when:** the app can send a templated bokmål email, bounces and failures are visible, and no email body carries student or health data.
spec [0009](../specs/0009-transactional-email/index.md) · code in `packages/email/`, `apps/worker/src/email/`, `apps/web/src/features/email/`, `packages/core/src/email/` · runbook [email-mailjet](../runbooks/email-mailjet.md)
- [x] Design it (spec): `/architect transactional email`
- [x] Build it: `/develop transactional email`
  - [x] Thin thread: `email_delivery` with RLS, `queueEmail` in one transaction, the reset flow on it, `send_email` writing `sent` or `failed`, the outbox `.json` and `.html` (AC-1, AC-7, AC-9)
  - [x] Templates: `packages/email` with React Email, the reset template, colours and contrast test, `email:preview` (AC-2, AC-3, AC-10)
  - [x] Invite by email: the worker makes the token, `delivery_id` on `member_invite`, the admin buttons and status words, `email_verified` on accept (AC-12 to AC-15)
  - [x] Mailjet sending: the transport, per message errors, retry versus reject, last attempt, Sentry, env (AC-4, AC-5, AC-7)
  - [x] Events and retention: the move rule in core, `/api/email/events`, complaint alerts, the 90 day cleanup (AC-6, AC-8)
  - [x] Go live notes: the Mailjet runbook, secrets, owed live checks (AC-11)
- [x] Verify it: `/check verify transactional email`
- [x] Test it: `/test transactional email`

### 10. School provisioning · done · GA
A small system admin area where you create a school and invite its first faglig leder. Keeps the system admin role fully apart from school roles.
**Done when:** you can create a school with its legal details and invite the first faglig leder, who sets a password and lands in an empty school; no school user can reach the admin area.
**Carried in from #7:** production holds no accounts yet (`db:seed` refuses it and `auth:set-password` only sets a password on an existing account), so the spec must decide how your own system admin account gets into production, and how the first invite reaches someone while `EMAIL_TRANSPORT=disabled` (before #9). Once you can sign in on production, run the two live checks owed in [spec 0006's verify.md](../specs/0006-sign-in-sessions/verify.md): a breached password refused, and Traefik replacing a spoofed `x-forwarded-for`.
spec [0008](../specs/0008-school-provisioning/index.md) · code in `apps/web/src/features/admin/`, `apps/web/src/features/invite/`, `packages/db/src/provisioning.ts`
- [x] Design it (spec): `/architect school provisioning`
- [x] Build it: `/develop school provisioning`
  - [x] Thin thread: core rules, migration 0016, `admin:create`, the platform handler and 404, the admin list, create and invite pages, accepting as a new account (AC-1 to AC-8, AC-10, AC-11)
  - [x] The rest of the invite: existing account through sign in, resend, withdraw and re invite, old link cleanup, concurrency (AC-8, AC-9, AC-12, AC-13)
  - [x] Running schools: rename, agreement correction, pause, resume, close, admin landing and menu link, an event for every write (AC-6, AC-14, AC-15, AC-16)
  - [x] Prove it: Playwright and axe over every new page, the production runbook (AC-1, AC-11, AC-17)
- [x] Verify it: `/check verify school provisioning`, see [verify.md](../specs/0008-school-provisioning/verify.md)
- [x] Test it: `/test school provisioning`
- [x] Review it (fresh model): `/check review school provisioning`, approve with nits, see [the review](../reviews/2026-10-04-feat-provisioning-running-schools-2.md)
- [x] Document it: `/document school provisioning`, see the [changelog](../../CHANGELOG.md)

### 11. Teacher and office accounts · done
The faglig leder adds, deactivates, and reactivates teachers, faglig medansvarlige and office staff (F-068, F-073), changes a person's role between those three, resends invitations, and sends a person a password reset email to their own address. Resetting two factor moved to #12.
**Done when:** an invited teacher or office person can sign in and sees only what their role allows; a deactivated person can no longer sign in; people show by name, never by email or role code.
spec [0010](../specs/0010-teacher-office-accounts/index.md) · code in `apps/web/src/features/people/`, `apps/web/src/features/invite/`, `packages/core/src/tenancy/people.ts`, `packages/db/src/people-admin.ts`, `packages/db/migrations/0018_member_accounts.sql`, `packages/db/migrations/0019_member_invite_email.sql`, `packages/email/src/templates/member-invite.tsx`
- [x] Design it (spec): `/architect teacher and office accounts`
- [x] Build it: `/develop teacher and office accounts`
  - [x] Thin thread: core rules, migration 0018 (`member_event`, `member_app_guard`, the `member_invite` policy swap), `/s/<slug>/personer`, invite by copied link, the invite page naming the role (AC-1 to AC-5, AC-8, AC-13 to AC-15)
  - [x] Invites by email: the `member_invite` template, email invite and resend, status words, the 50 a day limit (AC-5 to AC-7, AC-16)
  - [x] Running people: deactivate, reactivate, role change, the reset email and `email_verified` on reset, an event for every write (AC-9 to AC-13, AC-15)
  - [x] Prove it: Playwright and axe over the people page, its dialogs and the invite page (AC-1, AC-8, AC-17)
- [x] Verify it: `/check verify teacher and office accounts`, all 17 criteria in the running app
- [x] Test it: `/test teacher and office accounts`, the gaps [the review](../reviews/2026-10-05-feat-member-running.md) found (paging and Norwegian order, races, the cross school case, `email_verified` on reset)

### 12. Two factor, step up, and account settings · done · GA
Two factor with an authenticator app and recovery codes (F-077), step up confirmation before sensitive actions (F-079), and changing your own password and email (F-076).
**Done when:** a user can turn on two factor and recover access with a code; sensitive actions (role changes, resets, deletions) ask for a fresh confirmation; changing email confirms the new address first.
**Carried in from #7 (spec 0006):** two factor is required for the system admin; changing password and email on `/konto` goes through new allowed endpoints with the breach check and their own `account_event` kinds; trusted devices skip the email throttle, which closes the last lockout path.
**Carried in from #11 (spec 0010):** a faglig leder resets a person's two factor from the people page, behind step up; consider step up for deactivate and role change too.
spec [0014](../specs/0014-two-factor-step-up-account/index.md) · code in `apps/web/src/features/auth/`, `apps/web/src/features/account/`, `apps/web/src/features/access/`, `apps/web/src/features/people/`, `apps/web/src/features/admin/`, `packages/core/src/auth/`, `packages/db/src/auth.ts`, `packages/db/migrations/0022_two_factor.sql`, `packages/email/src/templates/`
- [x] Design it (spec): `/architect two factor, step up, and account settings`
- [x] Build it: `/develop two factor, step up, and account settings`
  - [x] Thin thread: migration 0022, the plugin and its hooks, `/konto/to-trinn` setup and recovery codes, the code step on `/logg-inn`, the required gate for leaders and admins (AC-1 to AC-4, AC-13, AC-14, AC-16)
  - [x] Step up and the resets: `confirmStepUp`, `stepUp` on the people and admin actions, the leader and support two factor resets, the `two_factor_reset` email (AC-7, AC-8, AC-11, AC-12, AC-13, AC-15)
  - [x] Account settings: change password, change email with `email_change`, remembered browsers, turn off and set up again (AC-5, AC-6, AC-9, AC-10, AC-13, AC-15)
  - [x] Prove it: Playwright and axe over every new page and dialog, the runbook for a locked out admin (AC-12, AC-17)
  - [x] Review follow ups: the code step counts per account and IP with the `code_step_locked` email, other sessions end when two factor turns on (migration 0026, milestone 5)
- [x] Verify it: `/check verify two factor, step up, and account settings`, plus the breach check on staging (a leaked password refused on `/konto`, 2026-10-16)
- [x] Test it: `/test two factor, step up, and account settings`
- [x] Review it (fresh model): `/check review two factor, step up, and account settings`, changes requested, see [the review](../reviews/2026-10-16-feat-two-factor-step-up-account.md); all six findings are fixed (PRs #52, #55, #69)
- [x] Document it: `/document two factor, step up, and account settings`, see the [changelog](../../CHANGELOG.md)

### 13. Audit log · in-progress · GA
A school wide, append only log of who did what and when (F-067), kept five years, searchable and filterable. Events start recording from Slice 1; this feature adds the viewer and the retention rules.
**Done when:** sign ins, role changes, case changes, reports, and exports are all logged with actor and role; the faglig leder can search and filter the log; entries cannot be changed; the log shows the next deletion date.
**Carried in from #7 (spec 0006):** the viewer shows `account_event`, and "opened the school" joins the school log (spec 0002).
spec [0016](../specs/0016-audit-log/index.md) · build after #12 (one migration in flight at a time) · code in `apps/web/src/features/audit/`, `apps/web/src/features/access/school-fn.ts`, `apps/web/src/features/account/`, `packages/core/src/audit/`, `packages/db/src/audit.ts`, `apps/worker/src/tasks/auth-cleanup.ts`
- [x] Design it (spec): `/architect audit log`
- [ ] Build it: `/develop audit log`
  - [ ] Thin thread and every source: the migration, `school_opened`, the leader only "Logg" page over all five logs with words for every kind (AC-1, AC-2, AC-3, AC-5, AC-7, AC-8, AC-12, AC-13)
  - [ ] Retention: `prune_audit_log()` in the nightly cleanup and the next deletion date (AC-9, AC-10)
  - [ ] Filters, sensitive reads and own account events on `/konto` (AC-4, AC-6, AC-11)
  - [ ] Prove it: Playwright and axe over the log and `/konto` (AC-1, AC-4, AC-11, AC-14)
- [ ] Verify it: `/check verify audit log`
- [ ] Test it: `/test audit log`
- [ ] Review it (fresh model): `/check review audit log`
- [ ] Document it: `/document audit log`

### 14. One login across schools · done
A person with memberships in several schools switches between them from the account menu (F-080). The data model spec already decides the separation; this is the switcher and the rules around it.
**Done when:** a person in two schools can switch without signing in again; the header always shows which school you are in; notifications and the inbox are per school.
- [x] Build it: `/develop one login across schools` (no spec of its own: specs 0002 and 0006 decide the separation, `listMySchools` and `/velg-skole`; code in `apps/web/src/features/shell/account-menu.tsx` and `app-shell.tsx`). The inbox is per school; notifications do not exist yet and come per school with #30
- [x] Verify it: `/check verify one login across schools`
- [x] Test it: `/test one login across schools` (`apps/web/e2e/school-switch.spec.ts`)

## Next

### 44. Personal data access and deletion · needs a decision · GA
Show everything held about a person and delete or anonymise them (F-069), keeping school owned records as "Slettet bruker".
**Done when:** the faglig leder can preview what a deletion will change, confirm with step up, and the person is removed while case history stays intact and anonymised.
- [ ] Design it (spec): `/architect personal data access and deletion`
