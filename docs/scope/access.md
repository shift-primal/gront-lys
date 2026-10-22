# Epic: Account and access

Signing in, getting people into a school, and keeping accounts safe. Back to [the scope index](./index.md).

## Slice 1: Core loop

### 7. Sign in and sessions · done · GA
Real sign in for the walking skeleton (F-075): email and password, secure sessions, sign out, forgot password, and a list of active sessions you can end (F-078). The same approach covers setting a password from an invitation later. Done · spec [0006](../specs/0006-sign-in-sessions/index.md) · code in `apps/web/src/features/auth/`, `apps/web/src/features/account/`, `apps/web/src/features/access/account-fn.ts`, `apps/web/src/routes/`, `packages/core/src/auth/`, `packages/db/src/auth.ts`, `packages/db/migrations/0014_auth_sessions.sql`, `packages/db/migrations/0015_queue_send_email.sql`, `apps/worker/src/`

## Slice 2: People in the school

### 9. Transactional email · done
Reliable outgoing email for invitations, password resets, and later notifications, with sender setup that lands in the inbox, not spam. Done · spec [0009](../specs/0009-transactional-email/index.md) · code in `packages/email/`, `apps/worker/src/email/`, `apps/web/src/features/email/`, `packages/core/src/email/` · runbook [email-mailjet](../runbooks/email-mailjet.md)

### 10. School provisioning · done · GA
A small system admin area where you create a school and invite its first faglig leder. Keeps the system admin role fully apart from school roles. Done · spec [0008](../specs/0008-school-provisioning/index.md) · code in `apps/web/src/features/admin/`, `apps/web/src/features/invite/`, `packages/db/src/provisioning.ts`

### 11. Teacher and office accounts · done
The faglig leder adds, deactivates, and reactivates teachers, faglig medansvarlige and office staff (F-068, F-073), changes a person's role between those three, resends invitations, and sends a person a password reset email to their own address. Resetting two factor moved to #12. Done · spec [0010](../specs/0010-teacher-office-accounts/index.md) · code in `apps/web/src/features/people/`, `apps/web/src/features/invite/`, `packages/core/src/tenancy/people.ts`, `packages/db/src/people-admin.ts`, `packages/db/migrations/0018_member_accounts.sql`, `packages/db/migrations/0019_member_invite_email.sql`, `packages/email/src/templates/member-invite.tsx`

### 12. Two factor, step up, and account settings · done · GA
Two factor with an authenticator app and recovery codes (F-077), step up confirmation before sensitive actions (F-079), and changing your own password and email (F-076). Done · spec [0014](../specs/0014-two-factor-step-up-account/index.md) · code in `apps/web/src/features/auth/`, `apps/web/src/features/account/`, `apps/web/src/features/access/`, `apps/web/src/features/people/`, `apps/web/src/features/admin/`, `packages/core/src/auth/`, `packages/db/src/auth.ts`, `packages/db/migrations/0022_two_factor.sql`, `packages/email/src/templates/`

### 13. Audit log · done · GA
A school wide, append only log of who did what and when (F-067), changes kept five years and reads one, searchable and filterable, plus each person's own account events on `/konto`. Done · spec [0016](../specs/0016-audit-log/index.md) · code in `apps/web/src/features/audit/`, `apps/web/src/features/access/school-fn.ts`, `apps/web/src/features/account/`, `packages/core/src/audit/`, `packages/db/src/audit.ts`, `apps/worker/src/tasks/auth-cleanup.ts`

### 14. One login across schools · done
A person with memberships in several schools switches between them from the account menu (F-080). The data model spec already decides the separation; this is the switcher and the rules around it. Done · no spec of its own (specs [0002](../specs/0002-data-model-tenancy/index.md) and [0006](../specs/0006-sign-in-sessions/index.md) decide the separation) · code in `apps/web/src/features/shell/account-menu.tsx`, `app-shell.tsx`, `apps/web/e2e/school-switch.spec.ts`

## Next

### 44. Personal data access and deletion · needs a decision · GA
Show everything held about a person and delete or anonymise them (F-069), keeping school owned records as "Slettet bruker".
**Done when:** the faglig leder can preview what a deletion will change, confirm with step up, and the person is removed while case history stays intact and anonymised.
Tasks: [issue 137](https://github.com/shift-primal/gront-lys-app/issues/137)

### 56. Owner representative and final export · GA
A way in for the school's owner (tof § 5-3 (9)), cases about the faglig leder that the leader cannot see, and a dated export and early deletion when the school closes (GDPR art. 28 (3) g). Spec [0029](../specs/0029-owner-role-final-export/index.md)
**Done when:** support can appoint an owner representative, a teacher can report the faglig leder to them, and the owner representative or last leader of a closed school can download everything, and the owner can delete it early.
Tasks: [issue 160](https://github.com/shift-primal/gront-lys-app/issues/160)
