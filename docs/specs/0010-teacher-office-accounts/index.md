# 0010. Teacher and office accounts: a people page for the faglig leder, school invites on the leader invite machinery, and resets that only reach the person's own mailbox

**Date**: 2026-10-05
**Status**: Accepted

## Summary

The faglig leder gets a "Personer" page where they invite teachers, faglig medansvarlige (deputy leads) and office staff, change a person's role between those three, deactivate and reactivate people, and send someone a password reset email. Invites reuse what specs 0008 and 0009 built for the first leader: the same one time link, the same invite page, the same choice between email and a copied link. A login is one account across every school it belongs to, so nothing here lets a leader set, see or hand on a password; a reset only ever reaches the person's own mailbox. Only the active faglig leder can change a member, and the database now enforces that too. Every change is recorded in a new append only `member_event` table that the audit log (#13) will show.

## Requirements

**User stories**:
- As a faglig leder, I want to invite a teacher, a faglig medansvarlig or an office person by name and email, so that they can sign in and do their part.
- As a faglig leder, I want to see everyone in my school by name, with their role and whether they can sign in, so that I know who has access.
- As a faglig leder, I want to deactivate someone who leaves, so that they lose access at once while their history stays (tof § 5-5, § 5-6).
- As a faglig leder, I want to reactivate someone who comes back, change a role, and resend or withdraw an invite, so that I can fix mistakes without support.
- As a faglig leder, I want to send a person a password reset email, so that I can help someone locked out without ever knowing their password.
- As an invited person, I want the invite to tell me which school and which role, so that I know what I am accepting.
- As a person in two schools, I want no leader of one school to be able to take over my login, so that the other school's data stays safe.

**Acceptance criteria** (the contract):
- **AC-1** (people page): `/s/<slug>/personer` lists the school's members that are not anonymised, ordered by family name, given name, then id, 50 per page (a page past the end shows the last page). Each row shows the full name, the role in bokmål ("Faglig leder", "Faglig medansvarlig", "Lærer", "Kontor") and the status ("Aktiv", "Invitert", "Deaktivert", "Ingen innlogging"). A waiting invite also shows "utløper <date>" or "lenken er utløpt", and the email status words of AC-6. No row shows an email or a role code. Deactivated people are hidden until "Vis deaktiverte" is turned on. Dates show as `nb-NO` in Europe/Oslo.
- **AC-2** (who may): the page, its server functions and the "Personer" menu link exist only for the active faglig leder. Any other member gets the app's normal not found answer on the page and on a direct server function call. In a closed school the leader's page lists people with no actions, and every write answers `read_only` ("Skolen er avsluttet. Ingenting kan endres."). In a paused school every member, the leader included, sees the existing paused page (spec 0002 AC-5).
- **AC-3** (invite): "Inviter person" takes given name and family name (trimmed, 1 to 120 characters each), email (valid, at most 254 characters, stored lower cased) and role (`teacher` by default, `deputy_lead` or `office`). Refusals: "Personen er allerede med i skolen" when the email's account has a member here that is `active` or `invited`; "Personen er deaktivert. Aktiver personen i stedet." when it is `deactivated`. The form shows, without blocking, "Lærere må være godkjent av Statens vegvesen (trafikkopplæringsforskriften § 5-1)" and "Skolen skal melde fra til Statens vegvesen innen to uker når en lærer begynner eller slutter (§ 5-3)". The faglig leder role cannot be chosen here.
- **AC-4** (invite writes): a successful invite, in one transaction under the school lock: links the account whose `lower(email)` matches, or creates one (name = given name plus family name, `email_verified` false; on a `user_email_lower_unique` conflict from a parallel invite in another school it reads the account again once and links it); reuses this school's `no_login` member whose last invite was to this email (updating its names and role to what was typed), else inserts a new `member` in status `invited` with `invited_by_member_id` = the leader; stores a new invite (hash only, 7 days, `created_by_user_id` = the leader's account); and records `member_event` `member_invited` with `to_role` = the invited role. An existing account's `user.name` is never changed. A deactivated member with no account is never reused; inviting the same email again makes a new row.
- **AC-5** (delivery): the invite form has "Send invitasjon på e-post" (the main button) and "Lag lenke i stedet", and a waiting invite (expired or not) has "Send på e-post igjen", "Kopier ny lenke" and "Trekk tilbake", with exactly the behaviour spec 0009 AC-12 and AC-13 give the leader invite: email queues a `member_invite` delivery and the worker makes the token, and the page says "Invitasjonen er lagt i kø til <email>." (the address the leader typed); a link shows once with a copy button and "Kopier lenken nå. Den vises bare denne ene gangen."; withdraw (after a confirm) nulls the token and `delivery_id` and moves the member to `no_login`. "Send på e-post igjen" and "Kopier ny lenke" each record `invite_resent`; withdraw records `invite_withdrawn`.
- **AC-6** (email status): a waiting invite that has not expired shows the spec 0009 AC-14 words for its delivery ("E-post i kø", "E-post sendt", "E-post levert", "E-posten kom ikke fram", "Merket som søppelpost", "E-post er slått av. Kopier en lenke i stedet.", "E-posten kunne ikke sendes"), read through a new leader only read policy on `email_delivery`.
- **AC-7** (the email): the `member_invite` template takes `schoolName` and `role` only (no person names, no inviter), says "<school> har invitert deg som <rolle>", and otherwise matches `leader_invite` (button, 7 day note, footer, colours, plain text part).
- **AC-8** (accept): the invite page (spec 0008 AC-10 to AC-13, spec 0009 AC-15) accepts teacher, deputy and office invites unchanged, except that its welcome line names the role from the invite ("Du er invitert som lærer", "som faglig medansvarlig", "som kontor", and the existing "som faglig leder"). Accepting records `member_event` `invite_accepted` with the invitee as both actor and member.
- **AC-9** (deactivate): "Deaktiver" (after a confirm naming the person) moves an `active` or `no_login` member that is not the faglig leder to `deactivated` with `deactivated_at` = now, and records `member_deactivated`. For a `no_login` member it also deletes that member's `member_invite` row, so the old invite email is not kept. From that moment the person can no longer open this school (the next request resolves `not_found`, spec 0002 AC-5); their sessions and their other schools are untouched. An `invited` member is withdrawn instead (AC-5); the row offers no deactivate.
- **AC-10** (reactivate): "Aktiver igjen" moves a `deactivated` member with a linked account back to `active` (clearing `deactivated_at`) and records `member_reactivated`. A deactivated member with no account shows no button. It does not undo a teacher profile set to `left` (spec 0002).
- **AC-11** (role change): "Endre rolle" moves an `active` or `no_login` member between `teacher`, `deputy_lead` and `office`, and records `role_changed` with `from_role` and `to_role`. It is refused with "Avslutt ansvarsområdene først" while the member has a current deputy area (`deputy_area_assignment.ended_on` is null); the button still shows, since the page does not load areas. An `invited` member offers no role change (the invite already names the role); the leader withdraws and invites again. A `faglig_leder` row offers no role change; the leader role moves only by handover (#16).
- **AC-12** (password reset): "Send e-post for nytt passord" on an `active` member with a linked account queues the normal spec 0006 reset email to that account's own address, and records `password_reset_sent` only when it queued. The leader sees "E-posten er lagt i kø", never a link, a token or the address. Before queueing, the server checks the spec 0006 per email reset throttle for that address and a limit of one leader reset per member per 15 minutes; either one full answers `throttled` ("Det er nettopp sendt en e-post. Prøv igjen senere.") and records nothing. With `EMAIL_TRANSPORT=disabled` the button is shown disabled with "E-post er ikke slått på ennå". A new reset replaces any reset link the person already holds (spec 0006). Completing any password reset (this one or "Glemt passord") sets `email_verified` true, because it proves the mailbox.
- **AC-13** (never on yourself, never on the leader): the faglig leder's own row and every `faglig_leder` row show no actions. The server refuses deactivate, reactivate, role change, reset, resend and withdraw on a `faglig_leder` member, and refuses any of them on the actor's own member, with `not_allowed` ("Dette kan du ikke gjøre her.").
- **AC-14** (database backstop): on the app role, the database refuses an INSERT into `member`, and an UPDATE of `member.role`, `status`, `user_id`, `invited_by_member_id`, the names, `deactivated_at` or `anonymised_at`, unless the transaction's user is the school's active faglig leder, or it is the invitee's own accept (`invited` → `active`, same `user_id` = `app_user_id()`, `invited_by_member_id` set to null, nothing else changed; any role, the first leader's included). It refuses INSERT and UPDATE on `member_invite` unless the actor is the active faglig leder and the member is not a `faglig_leder`, and SELECT and DELETE unless the actor is the active faglig leder or the invite's own member is the transaction's user. The platform and owner roles are unaffected.
- **AC-15** (audit): every write in AC-4, AC-5, AC-8 to AC-12 records exactly one `member_event` row in the same transaction, holding the actor member, the target member, the kind, the roles where the kind has them, and the time; no names, emails or free text. A trigger refuses UPDATE and DELETE on it for every role; the one exception is a DELETE by the owner role in a transaction that set `app.purge` to `on`, which only the closed school purge does.
- **AC-16** (limit): a school can queue at most 50 invite emails (first sends and "Send på e-post igjen") in a fixed 24 hour window that starts at the first counted send; beyond that "Du har sendt mange invitasjoner i dag. Prøv igjen i morgen, eller lag en lenke." The count rises inside the invite's own transaction, so a refused or rolled back invite does not count. Copied links are not limited.
- **AC-17** (quality): every new page and dialog meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, works at 390px), passes the axe run, every string is a Paraglide message, and `pnpm lint` passes.

## Decision

**Chosen option**: Option 1: a leader only people page in the school, built on the spec 0008 and 0009 invite machinery with app role grants, resets that only queue the normal reset email, a database guard on member and invite writes, and a `member_event` table.

#11 adds rules, grants and one page on top of what #10 and #9 built, and keeps the one account across schools safe: no leader ever holds a working credential for someone else, and joining any school still takes that school's own invite token.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `better-auth-best-practices`, `better-auth-security-best-practices`, `email-and-password-best-practices` (`better-auth/skills`, `.claude/skills/`) · `react-email` (`resend/react-email`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning, options compared, the legal basis, the cross check and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration, `0018_member_accounts`):

No new columns on `member` or `member_invite`; spec 0002 and spec 0008 already hold everything. `member_invite.created_by_user_id` is the leader's account here, and `member.invited_by_member_id` the leader's member.

`member_event` (new school table, built with `schoolTable`, so RLS, the standard columns, the touch trigger and the open school rule come with it; `updated_at` and `version` never move, because nothing updates a row):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `school_id` | uuid | no | FK `school(id)` |
| `actor_member_id` | uuid | no | composite FK `(school_id, actor_member_id) → member(school_id, id)`; the leader, or the invitee for `invite_accepted` |
| `member_id` | uuid | no | composite FK `(school_id, member_id) → member(school_id, id)`; the person acted on |
| `kind` | text | no | CHECK in `member_invited`, `invite_resent`, `invite_withdrawn`, `invite_accepted`, `member_deactivated`, `member_reactivated`, `role_changed`, `password_reset_sent`, generated from one `as const` array in `packages/core/src/tenancy/values.ts` |
| `from_role` | text | yes | set exactly for `role_changed` (CHECK) |
| `to_role` | text | yes | set exactly for `role_changed` and `member_invited` (CHECK); each role in the four member roles |

Composite foreign keys are fine here (unlike `platform_event`): member rows are never deleted while the school lives, anonymising keeps the id, and the closed school purge deletes `member_event` before `member`. Trigger `member_event_append_only` (`BEFORE UPDATE OR DELETE`) raises `check_violation` naming it, unless the operation is a DELETE, `current_user` is the owner role, and `current_setting('app.purge', true) = 'on'`. Index `(school_id, member_id, created_at)`. #13 shows it and sets retention.

`email_delivery.template` CHECK gains `member_invite`. `app_queue_send_email` and `member_invite_issue_for_email` need no change (the second already ignores the role, spec 0009).

**Database roles, grants and policies** (in the same migration):
- `app_actor_is_faglig_leder() returns boolean`: `STABLE SECURITY DEFINER`, owned by the owner, `set search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC`, EXECUTE to `gront_lys_app` only. Body: whether a `member` with `school_id = app_school_id()`, `user_id = app_user_id()`, `role = 'faglig_leder'` and `status = 'active'` exists. A function for the same reason as `app_school_is_closed`: a policy on `member` cannot read `member` without recursing.
- `member_app_guard` trigger (`BEFORE INSERT OR UPDATE` on `member`, plain `SECURITY INVOKER` so `current_user` is the caller): when `current_user = 'gront_lys_app'`, an INSERT needs `app_actor_is_faglig_leder()`; an UPDATE that changes `role`, `status`, `user_id`, `invited_by_member_id`, `given_name`, `family_name`, `deactivated_at` or `anonymised_at` needs `app_actor_is_faglig_leder()`, or is the accept: `old.status = 'invited'`, `new.status = 'active'`, `old.user_id = app_user_id()`, `new.user_id = old.user_id`, `new.invited_by_member_id is null`, `new.role = old.role`, names unchanged, `new.deactivated_at` and `new.anonymised_at` null. Anything else raises `insufficient_privilege` naming `member_app_guard`. This closes spec 0002's Follow-up for #5 ("refuse a role or status change made straight on the member row by an ordinary member").
- `member_invite` on the app role: drop `member_invite_app_all` (spec 0008's permissive `FOR ALL` policy, which would OR with anything narrower) and replace it with four permissive policies, keeping the restrictive open school ones:
  - SELECT and DELETE: `school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.user_id = app_user_id()))`. The second branch is the invitee's own accept inside `withInvite`, which reads and deletes its row.
  - INSERT (`with check`) and UPDATE (`using` and `with check`): `school_id = app_school_id() and app_actor_is_faglig_leder() and exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role <> 'faglig_leder' and m.status in ('invited', 'no_login'))`.
  - Grants: INSERT, and UPDATE on (`token_hash`, `expires_at`, `email`, `created_by_user_id`, `delivery_id`), beside the existing SELECT and DELETE.
  - `cleanupAuth` and the worker already run on the owner and platform roles, so they are unaffected; the integration tests prove the accept, the leader and a teacher against each policy.
- `email_delivery` on the app role: SELECT, with policy `email_delivery_app_select` `using (school_id = app_school_id() and app_actor_is_faglig_leder())`. Reset rows carry no `school_id` and stay invisible.
- `member_event` on the app role: SELECT and INSERT through the standard school policies, plus a restrictive SELECT `using (app_actor_is_faglig_leder())` and a restrictive INSERT `with check (app_actor_is_faglig_leder() or (kind = 'invite_accepted' and actor_member_id = member_id and exists (select 1 from member m where m.school_id = member_event.school_id and m.id = member_event.member_id and m.user_id = app_user_id())))`.
- Add `member_event` to the catalog guard's school tables.

**State transitions** (`member.status` and `member.role`, all through `memberTransition` and `lockLeaderContext` from spec 0002, with one new action):
- `no_login` → `invited` (invite, reusing a withdrawn row, with the typed role), and a new row born `invited`.
- `invited` → `no_login` (withdraw, the existing `revoke`).
- `invited` → `active` (accept, on the invite page).
- `active` or `no_login` → `deactivated` (deactivate); `deactivated` → `active` (reactivate, needs `user_id`).
- New action `changeRole { to }` in `memberTransition`: allowed from `active` and `no_login` when both the current and the new role are in `teacher`, `deputy_lead`, `office` and differ; else `invalid_transition`. The edge refuses it with `deputy_areas_open` when the member has a current deputy area, before calling it.
- `member_invite`: as spec 0008 and spec 0009 (created, token replaced on resend, nulled on withdraw, deleted on accept and, new here, deleted when a `no_login` member is deactivated; expiry derived).

**Core additions** (`packages/core`, pure):
- `tenancy/values.ts`: `schoolRoles` (`teacher`, `deputy_lead`, `office`, the roles #11 may set), `memberEventKinds`.
- `tenancy/member.ts`: the `changeRole` action.
- `tenancy/people.ts`: `canInviteMember(existing)` → `Result<void, 'already_member' | 'member_deactivated'>`; `memberActions(target, actorMemberId, schoolStatus, now)` → the allowed row actions, where `target` carries `id`, `role`, `status`, `userId` and the invite's `expiresAt` and `deliveryId`: `resend`, `copyLink` and `withdraw` for an `invited` member (expired or not); `deactivate`, `changeRole` and, with a linked account, `sendReset` for `active`; `deactivate` and `changeRole` for `no_login`; `reactivate` for a `deactivated` member with `userId`; nothing for the actor's own row, for every `faglig_leder` row, or when the school is `closed`. `personState(member, invite, delivery, now)` for the AC-1 status column (reusing `inviteState` and spec 0009's delivery words).
- `access/school.ts`: a new key `member.list` (`faglig_leder`, read). `member.invite`, `member.resetAccess`, `member.changeRole`, `member.deactivate`, `member.reactivate` and `member.withdrawInvite` are already declared (spec 0004).

**Database helpers** (`packages/db`, new `people-admin.ts`, reusing `invite-token.ts`, `queueEmail` and the error map):
- `listPeople(tx, { page, showDeactivated, now })`: members left joined to `member_invite` and `email_delivery`.
- `inviteMember`, `resendMemberInvite`, `withdrawMemberInvite`, `deactivateMember`, `reactivateMember`, `changeMemberRole`, `sendMemberReset`, each taking the school lock with `lockLeaderContext` first, then reading the target row, then `memberActions` and `memberTransition`, then the writes, then `recordMemberEvent`.
- `acceptInvite` (spec 0008) also records `invite_accepted`.
- The closed school purge (Deferred in the scope) sets `app.purge` to `on` in its transaction and deletes `member_event` before `member`.

**Error mapping**: `member_one_per_account` (23505) → `already_member`; `user_email_lower_unique` (23505) → read the account again once and link it; `member_app_guard` (42501) → throw (a bug: the server function should have refused first); the AC-16 `rate_limit` row over its limit → `too_many_invites`.

**API surface** (TanStack Start server functions, all `.validator(schoolInput(…))` and `.handler(schoolHandler('<key>', …))` in `apps/web/src/features/people/`):

| Function | Method | Key inputs | Key outputs | School key | Key errors |
|---|---|---|---|---|---|
| `listPeople` | GET | `page: int ≥ 1`, `showDeactivated: boolean` | rows of AC-1 with `actions`, `pageCount`, `emailEnabled` | `member.list` | not found |
| `inviteMember` | POST | `givenName`, `familyName`, `email`, `role: teacher \| deputy_lead \| office`, `delivery: email \| link` | `link` (once, link only), `queuedTo` (email only) | `member.invite` | `already_member`, `member_deactivated`, `too_many_invites`, `read_only` |
| `resendMemberInvite` | POST | `memberId`, `delivery: email \| link` | `link` or `queuedTo` | `member.invite` | `not_found`, `not_allowed`, `too_many_invites`, `read_only` |
| `withdrawMemberInvite` | POST | `memberId` | ok | `member.withdrawInvite` | `not_found`, `not_allowed`, `invalid_transition`, `read_only` |
| `deactivateMember` | POST | `memberId` | ok | `member.deactivate` | `not_found`, `not_allowed`, `invalid_transition`, `read_only` |
| `reactivateMember` | POST | `memberId` | ok | `member.reactivate` | `not_found`, `not_allowed`, `invalid_transition`, `read_only` |
| `changeMemberRole` | POST | `memberId`, `to: teacher \| deputy_lead \| office` | ok | `member.changeRole` | `not_found`, `not_allowed`, `invalid_transition`, `deputy_areas_open`, `read_only` |
| `sendMemberReset` | POST | `memberId` | ok | `member.resetAccess` | `not_found`, `not_allowed`, `email_disabled`, `throttled`, `read_only` |
| `readInvite` (spec 0008) | POST | `token` | gains `role` | invite pair | unchanged |

Error words beyond the ACs: `not_found` → "Fant ikke personen. Last siden på nytt."; `invalid_transition` → "Noen har endret denne personen. Last siden på nytt." (the row moved since the page was read); `email_disabled` → "E-post er ikke slått på ennå". `not_found` covers a member id from another school (RLS hides it) and an anonymised member.

`sendMemberReset`, after its checks, calls Better Auth's `auth.api.requestPasswordReset` on the server with the target account's email and `redirectTo` = `<BETTER_AUTH_URL>/tilbakestill-passord` (the same target the forgot page uses), so the spec 0006 path (token, `sendResetPassword` hook, `queueEmail` `password_reset`) runs unchanged. That server call skips Better Auth's per IP HTTP rule, which is why AC-12 checks the per email throttle and the per member limit itself. The address is read on the server and never returned. The `resetPassword` completion hook (spec 0006) gains `update "user" set email_verified = true` for that account, in its transaction.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| people page | name | `member.given_name` + `family_name` (`memberNames` style, spec 0007) |
| people page | role and status words | `member.role`, `member.status` through Paraglide labels |
| people page | invite expiry and "utløpt" | `member_invite.expires_at` against `now` from the edge, Europe/Oslo |
| people page | email status words | `email_delivery.status`, `fail_reason` through `member_invite.delivery_id` (spec 0009 AC-14) |
| people page | allowed actions | `memberActions(target, scope.memberId, school.status, now)` |
| people page | whether email is on | `EMAIL_TRANSPORT` from the validated env, not `disabled` |
| menu | "Personer" link | shown when the school scope's role is `faglig_leder`; beside "Innboks" in the school menu, and in the same menu at 390px |
| invite | account to link | `user` by `lower(email)` (the app role reads `user`); else a new row |
| invite | member row to reuse | a `no_login` member of this school whose `member_invite.email` equals the typed email |
| invite | refusal kind | the found account's member in this school and its status |
| invite | token, expiry | `newInviteToken()` and `inviteExpiresAt(now)` (spec 0008); for email the worker makes the token (spec 0009) |
| invite email | `deliveryId` | `crypto.randomUUID()` at the edge, written to `member_invite.delivery_id` and passed to `queueEmail` |
| invite email | `queueEmail` call | template `member_invite`, `to` = the invite email, `fields` = `{ schoolName, role }`, `userId` = the invitee's account, `schoolId` = the school |
| invite email | `schoolName`, `role` | `school.display_name`, the member's role |
| invite | `invited_by_member_id`, event actor | `scope.memberId` |
| invite | `created_by_user_id` | the session user |
| invite | "lagt i kø til" address | the email the leader typed (resend: `member_invite.email`) |
| invite page | role line | `member.role` of the lookup's member, read inside `withInvite` |
| accept event | actor and member | the invitee's member id from the lookup |
| role change | deputy area open | `deputy_area_assignment` where `member_id` matches and `ended_on` is null |
| role change event | `from_role`, `to_role` | the locked row's role, the input `to` |
| deactivate | `deactivated_at` | `now` from the edge |
| reset | address | the target account's `user.email`, read on the server only |
| reset | throttle state | spec 0006's per email reset count (`countThrottle`) and a `rate_limit` row keyed `member_reset:<member id>` (15 minutes) |
| AC-16 limit | count | a `rate_limit` row keyed `member_invite:<school id>`, fixed 24 hour window from its first count, raised in the invite transaction; the never matching keep alive rule of spec 0006 (`/__email-throttle-windows`) widens to 24 hours so Better Auth keeps the row |

**Key invariants**:
- No one in a school can set, read or receive another person's password, reset token or emailed invite link. A copied invite link exists only for an invite the leader just made or replaced, and only once.
- Joining a school always takes that school's own invite token; holding an account's password is never enough.
- Only the active faglig leder of a school changes its members and invites; the server function, `memberActions`, `member_app_guard` and the `member_invite` policies all enforce it.
- The faglig leder role is never set, changed or removed through #11.
- Every member write and its `member_event` row commit together or not at all; the events are never changed, and deleted only by the closed school purge.
- Deactivating takes effect on the next request, because school access is resolved from `member.status` on every server function call.

**Security model**:
- Roles: only an `active` `faglig_leder` reaches anything here (the school action matrix of spec 0004, the database guard as backstop). A deputy lead does not manage people.
- Tenancy: every read and write is on the app role inside `withSchool`; RLS hides other schools' members, invites, deliveries and events.
- Cross school safety: the reset reaches only the account's own mailbox (AC-12). A leader who knows an account's password (say, one they created through a copied link) still cannot enter another school as it, because the accept needs that school's token, which goes only to the person that school invited; that person reclaims the account through "Glemt passord", which ends every session (spec 0006) and verifies the mailbox.
- Known limit: the app role can read and write every `user` row and `auth_credential` (Better Auth needs it, spec 0006), so "no leader sets a password" holds in application code, not in the database. Server functions are the only path, and the CI guard keeps every one behind its wrapper.
- Data minimisation (GDPR art. 5 (1) c, art. 25 (2)): the people page shows names, roles and states, no emails (the "lagt i kø til" line repeats only the address the leader typed). The email template carries the school name and a role only. `member_event` holds ids and roles only. A deactivated `no_login` member's invite email is deleted.
- The leader's reset writes spec 0006's `reset_requested` account event on the target account, holding the leader's IP and browser; #13 decides who sees it.
- Compliance scope: GDPR. The school is the controller of its people's data; Grønt Lys processes it under the agreement spec 0008 records. Access control changes are audited (AC-15).
- CSRF and sessions: unchanged from spec 0006 (POST server functions, origin check, `SameSite=Lax`).

**Configuration required**: none. `EMAIL_TRANSPORT` and the Mailjet keys already exist (spec 0009).

**Critical test scenarios**:
- Happy path (e2e on the outbox): the leader invites a teacher by email; the teacher opens the outbox link in a fresh browser, sets a password, lands in the school, and the leader's page shows "Aktiv"; verifies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-8**.
- Copy link: invite an office person with a link, accept, `email_verified` stays false; the invite page names the role; `invite_accepted` is recorded; verifies **AC-5**, **AC-8**, **AC-15**.
- Cross school (integration): leader A invites a new email by copied link and accepts it as that account; school B invites the same email; signed in as that account without B's token, nothing reaches B; with B's token, a completed reset (which ends A's sessions and verifies the mailbox) lets the real person accept; verifies **AC-12**, **AC-14**.
- Deactivate (integration and e2e): a deactivated teacher's next server function call answers not found, their session still opens their other school, and reactivating restores access; a deactivated `no_login` member's invite row is gone; verifies **AC-9**, **AC-10**.
- Role change: teacher to deputy and back records two `role_changed` events; with a current deputy area it is refused; an `invited` or `faglig_leder` row cannot be changed; verifies **AC-11**, **AC-13**.
- Reset: the queued email goes to the account's own address, the response holds no address or link; a second press within 15 minutes answers `throttled` and records nothing; a disabled transport refuses it; verifies **AC-12**.
- Database guard (integration): on the app role as a teacher, an UPDATE of their own role, an INSERT of a member, and an INSERT, UPDATE, SELECT or DELETE on another member's `member_invite` are refused; as the leader they pass; the invitee's own accept (read, delete, member update, `invite_accepted` insert) passes; an UPDATE or DELETE on `member_event` is refused for every role, and a DELETE by the owner passes only with `app.purge` on; verifies **AC-14**, **AC-15**.
- Auth: a teacher, a deputy and an office person get not found on `/s/<slug>/personer` and on each server function; verifies **AC-2**.
- Concurrency: two withdraws, or a withdraw and an accept, at the same moment leave one outcome under the school lock; two schools inviting one new email at once both link the same account; verifies **AC-4**, **AC-5**.
- Limit: the 51st email invite in a window is refused, a link still works, and a refused invite does not count; verifies **AC-16**.

## Build plan

Tracer Bullet: milestone 1 is one thin, real thread from the leader's page to a teacher in the school; the rest thickens it.

**Milestone 1: the thread (invite by link, accept, see the person)**
1. Core: `schoolRoles`, `memberEventKinds`, the `changeRole` action, `canInviteMember`, `memberActions`, `personState`, the `member.list` key, with unit tests; satisfies **AC-1**, **AC-3**, **AC-11**, **AC-13**.
2. Migration `0018_member_accounts`: `member_event` and its trigger, `app_actor_is_faglig_leder`, `member_app_guard`, the `member_invite` policy swap and grants, the `email_delivery` app select policy, `member_invite` in the template CHECK, the catalog lists; integration tests for every grant, policy and the guard; satisfies **AC-6**, **AC-14**, **AC-15**.
3. `apps/web/src/features/people/`: `listPeople`, `inviteMember` with `delivery: link`, the `/s/$schoolSlug/personer` route, the "Personer" menu link for the leader, and the invite dialog with both warnings; satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**.
4. The invite page names the role (`readInvite` gains `role`, new messages) and the accept records `invite_accepted`; satisfies **AC-8**, **AC-15**.

**Milestone 2: invites by email**
5. The `member_invite` template, its messages, preview data and contrast test; the worker's `send_email` handles it like `leader_invite`; satisfies **AC-7**.
6. `delivery: email` on invite and resend, "Kopier ny lenke", withdraw, the status words, the AC-16 limit and the wider keep alive rule; satisfies **AC-5**, **AC-6**, **AC-16**.

**Milestone 3: running people**
7. Deactivate, reactivate and role change, with their dialogs and the deputy area refusal; satisfies **AC-9**, **AC-10**, **AC-11**, **AC-13**.
8. `sendMemberReset` with its two throttles, and `email_verified` on reset completion; satisfies **AC-12**.
9. A `member_event` row asserted for every write; satisfies **AC-15**.

**Milestone 4: proof**
10. Playwright and axe over the people page, every dialog and the invite page, at desktop and 390px, including the e2e happy path on the outbox; satisfies **AC-17**, **AC-1**, **AC-8**.

## Consequences

**Positive**:
- A school can bring in its whole staff as soon as this ships, by copied link on production today and by email once the domain is live.
- No leader can take over a login that also opens another school, without waiting for two factor (#12).
- The member row and the invite table are finally guarded in the database, closing a gap spec 0002 left open since the foundation.
- #13 gets a ready log of every people change, and #38 can start the Statens vegvesen notice from `invite_accepted` and `member_deactivated`.

**Negative / tradeoffs**:
- Until the email domain is live, the reset button is disabled on production and invites go by copied link, so a locked out person needs you to run `pnpm auth:set-password`. (*Note:* [spec 0012](../0012-local-dev-railway-environments/index.md) removed that command: a forgotten password goes through the reset flow, so a locked out person waits for email to be on.)
- A leader who creates an account through a copied link knows its password until the real person resets it; they can use it only in their own school, where they already see everything.
- `member_app_guard` and the new `member_invite` policies make every future feature that writes `member` or `member_invite` on the app role (#16 handover, #44) extend them on purpose. That is the point, but it is friction.
- The faglig leder's own leaving, handover and successor invites are not here; they stay with #16 and spec 0002's handover rules.
- Deactivating someone who owns open cases leaves those cases with an inactive owner; the leader sees every case and moves them by hand for now.
- A leader's reset uses one of the person's three reset emails an hour (spec 0006), and replaces any reset link they already hold.
- The 50 a day email limit is a guess sized to Mailjet's free plan (about 200 a day across all schools); a big school onboarding at once uses copied links or waits.
- Inviting the email of a deactivated person who never had an account makes a second row for the same person.

**Neutral**:
- Spec 0006 gains one line: a completed reset sets `email_verified`, and its keep alive rate rule widens from one hour to 24 hours.
- Spec 0008's `member_invite_app_all` policy is replaced by four narrower ones.
- The two warnings in AC-3 are reminders only; the duties sit with the school (tof § 5-1 (4), § 5-3 (7)), and #38 builds the notice itself.
- "Can no longer sign in" in the scope means can no longer open the school; a person with another school still signs in and lands there.

## Follow-up

- [x] Scope: rewrite #11's text from "resets a person's password or two factor" to the password reset email, and add "a faglig leder can reset a person's two factor, with step up" to #12 (Kasper chose this, 2026-10-05).
- [ ] #12: reset a person's two factor from the people page, behind step up; consider step up for deactivate and role change too.
- [ ] #13: show `member_event` in the audit log viewer and set its retention; decide who sees the leader's IP on a target's `reset_requested` event.
- [ ] #16: the leader's handover and successor invite extend `member_app_guard` and the `member_invite` policies; the teacher list builds on `listPeople`; refuse a change to `office` while a teacher profile exists.
- [ ] #17: decide what happens to a deputy's areas when they are deactivated (the role change refusal covers the role change).
- [ ] #38: start the notice to Statens vegvesen on `invite_accepted` and `member_deactivated` for teachers (tof § 5-3 (7), two weeks).
- [ ] #29 or #18: show cases owned by a deactivated member, so the leader moves them.
- [ ] Purge of closed schools (Deferred): set `app.purge`, and delete `member_event` before `member` (add it to the scope's list).
- [ ] After the build, `/sync`: record the people feature folder, `member_app_guard` and the `member_invite` policies in `apps/web/AGENTS.md` and `packages/db/AGENTS.md`.
