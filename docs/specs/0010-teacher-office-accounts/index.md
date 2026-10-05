# 0010. Teacher and office accounts: a people page for the faglig leder, school invites on the leader invite machinery, and resets that only reach the person's own mailbox

**Date**: 2026-10-05
**Status**: Proposed

## Summary

The faglig leder gets a "Personer" page where they invite teachers, faglig medansvarlige (deputy leads) and office staff, change a person's role between those three, deactivate and reactivate people, and send someone a password reset email. Invites reuse what specs 0008 and 0009 built for the first leader: the same one time link, the same invite page, the same choice between email and a copied link. A login is one account across every school it belongs to, so nothing here lets a leader set, see or hand on a password, and an unverified account must prove its mailbox before it can join a second school. Every write is recorded in a new append only `member_event` table that the audit log (#13) will show.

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
- **AC-2** (who may): the page, its server functions and the "Personer" menu link exist only for the active faglig leder. Any other member gets the app's normal not found answer on the page and on a direct server function call. In a closed school the page is read only (lists, no actions); in a paused school members already see the paused page.
- **AC-3** (invite): "Inviter person" takes given name and family name (trimmed, 1 to 120 characters each), email (valid, at most 254 characters, stored lower cased) and role (`teacher` by default, `deputy_lead` or `office`). Refusals: "Personen er allerede med i skolen" when the email's account has a member here that is `active` or `invited`; "Personen er deaktivert. Aktiver personen i stedet." when it is `deactivated`; "Skolen er avsluttet" in a closed school. The form shows, without blocking, "Lærere må være godkjent av Statens vegvesen (trafikkopplæringsforskriften § 5-1)" and "Skolen skal melde fra til Statens vegvesen innen to uker når en lærer begynner eller slutter (§ 5-3)". The faglig leder role cannot be chosen here.
- **AC-4** (invite writes): a successful invite, in one transaction under the school lock: links the account with that email or creates one (name = given name plus family name, `email_verified` false); reuses this school's `no_login` member whose last invite was to this email (updating its names and role to what was typed), else inserts a new `member` in status `invited` with `invited_by_member_id` = the leader; stores a new invite (hash only, 7 days, `created_by_user_id` = the leader's account); and records `member_event` `member_invited`. An existing account's `user.name` is never changed.
- **AC-5** (delivery): the invite form has "Send invitasjon på e-post" (the main button) and "Lag lenke i stedet", and a waiting invite has "Send på e-post igjen", "Kopier ny lenke" and "Trekk tilbake", with exactly the behaviour spec 0009 AC-12 and AC-13 give the leader invite: email queues a `member_invite` delivery and the worker makes the token; a link shows once with a copy button and "Kopier lenken nå. Den vises bare denne ene gangen."; withdraw (after a confirm) nulls the token and `delivery_id` and moves the member to `no_login`. Resend records `invite_resent`, withdraw `invite_withdrawn`.
- **AC-6** (email status): a waiting invite that has not expired shows the spec 0009 AC-14 words for its delivery ("E-post i kø", "E-post sendt", "E-post levert", "E-posten kom ikke fram", "Merket som søppelpost", "E-post er slått av. Kopier en lenke i stedet.", "E-posten kunne ikke sendes"), read through a new school read policy on `email_delivery`.
- **AC-7** (the email): the `member_invite` template takes `schoolName` and `role` only (no person names, no inviter), says "<school> har invitert deg som <rolle>", and otherwise matches `leader_invite` (button, 7 day note, footer, colours, plain text part).
- **AC-8** (accept): the invite page (spec 0008 AC-10 to AC-13, spec 0009 AC-15) accepts teacher, deputy and office invites unchanged, except that its welcome line names the role from the invite ("Du er invitert som lærer", "som faglig medansvarlig", "som kontor"). Accepting by the signed in path (spec 0008 AC-12) for an account whose `email_verified` is false and that already has an `active` member in another school is refused with "Bekreft e-posten din først. Bruk «Glemt passord» for å få en e-post, og åpne invitasjonen igjen etterpå." and accepts nothing. The password path (a new account) is unchanged.
- **AC-9** (deactivate): "Deaktiver" (after a confirm naming the person) moves an `active` or `no_login` member that is not the faglig leder to `deactivated` with `deactivated_at` = now, and records `member_deactivated`. From that moment the person can no longer open this school (the next request resolves `not_found`, spec 0002 AC-5); their sessions and their other schools are untouched. An `invited` member is withdrawn instead (AC-5); the row offers no deactivate.
- **AC-10** (reactivate): "Aktiver igjen" moves a `deactivated` member with a linked account back to `active` (clearing `deactivated_at`) and records `member_reactivated`. A deactivated member with no account shows no button. It does not undo a teacher profile set to `left` (spec 0002).
- **AC-11** (role change): "Endre rolle" moves an `active`, `invited` or `no_login` member between `teacher`, `deputy_lead` and `office`, and records `role_changed` with the old and the new role. It is refused with "Avslutt ansvarsområdene først" while the member has a current deputy area (`deputy_area_assignment.ended_on` is null). A `faglig_leder` row offers no role change; the leader role moves only by handover (#16).
- **AC-12** (password reset): "Send e-post for nytt passord" on an `active` member with a linked account queues the normal spec 0006 reset email to that account's own address and records `password_reset_sent`. The leader sees only "E-posten er lagt i kø", never a link, a token or the address it went to. With `EMAIL_TRANSPORT=disabled` the button is shown disabled with "E-post er ikke slått på ennå". The spec 0006 email and IP throttle applies. Completing any password reset (this one or "Glemt passord") sets `email_verified` true, because it proves the mailbox.
- **AC-13** (never on yourself, never on the leader): the faglig leder's own row and every `faglig_leder` row show no actions. The server refuses deactivate, reactivate, role change, reset and withdraw on a `faglig_leder` member, and refuses any of them on the actor's own member, with `not_allowed`.
- **AC-14** (database backstop): on the app role, the database refuses an INSERT into `member`, and an UPDATE of `member.role`, `status`, `user_id`, `invited_by_member_id` or the names, unless the transaction's user is the school's active faglig leder, or it is the invitee's own accept (`invited` → `active`, same `user_id` = `app_user_id()`, role and names unchanged). It refuses an INSERT or UPDATE on `member_invite` for a `faglig_leder` member, and for any member unless the actor is the active faglig leder. The platform and owner roles are unaffected.
- **AC-15** (audit): every write in AC-4, AC-5, AC-9 to AC-12 records exactly one `member_event` row in the same transaction, holding the actor member, the target member, the kind, the old and new role for `role_changed`, and the time; no names, emails or free text. A trigger refuses UPDATE and DELETE on it for every role, the owner included.
- **AC-16** (limit): a school can make at most 50 invites and resends by email in 24 hours; beyond that "Du har sendt mange invitasjoner i dag. Prøv igjen i morgen, eller lag en lenke." Copied links are not limited.
- **AC-17** (quality): every new page and dialog meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, works at 390px), passes the axe run, every string is a Paraglide message, and `pnpm lint` passes.

## Decision

**Chosen option**: Option 1: a leader only people page in the school, built on the spec 0008 and 0009 invite machinery with app role grants, resets that only queue the normal reset email, a verified mailbox rule for joining a second school, a database guard on member writes, and a `member_event` table.

#11 adds rules, grants and one page on top of what #10 and #9 built, and closes the two cross school paths (a leader setting a password, and a copied link pre registering someone else's email) without waiting for two factor or email to be live.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `better-auth-best-practices`, `better-auth-security-best-practices`, `email-and-password-best-practices` (`better-auth/skills`, `.claude/skills/`) · `react-email` (`resend/react-email`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning, options compared, the legal basis and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration, `0018_member_accounts`):

No new columns on `member` or `member_invite`; spec 0002 and spec 0008 already hold everything. `member_invite.created_by_user_id` is the leader's account here, and `member.invited_by_member_id` the leader's member.

`member_event` (new school table, built with `schoolTable`, so RLS, the standard columns and the open school rule come with it):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `school_id` | uuid | no | FK `school(id)` |
| `actor_member_id` | uuid | no | composite FK `(school_id, actor_member_id) → member(school_id, id)` |
| `member_id` | uuid | no | composite FK `(school_id, member_id) → member(school_id, id)`; the person acted on |
| `kind` | text | no | CHECK in `member_invited`, `invite_resent`, `invite_withdrawn`, `member_deactivated`, `member_reactivated`, `role_changed`, `password_reset_sent`, generated from one `as const` array in `packages/core/src/tenancy/values.ts` |
| `from_role`, `to_role` | text | yes | set exactly for `role_changed` (CHECK), each in the three school roles |
| `created_at` | timestamptz | no | default now() |

Composite foreign keys are fine here (unlike `platform_event`): member rows are never deleted while the school lives, anonymising keeps the id, and the closed school purge deletes `member_event` before `member`. Trigger `member_event_append_only` (`BEFORE UPDATE OR DELETE`, raises `check_violation` naming it) binds every role except during the purge, which runs on the owner and disables it for that statement, like spec 0002's backfill. #13 shows it and sets retention. Index `(school_id, member_id, created_at)`.

`email_delivery.template` CHECK gains `member_invite`. `app_queue_send_email` and `member_invite_issue_for_email` need no change (the second already ignores the role, spec 0009).

**Database roles, grants and policies** (in the same migration):
- `app_actor_is_faglig_leder() returns boolean`: `STABLE SECURITY DEFINER`, owned by the owner, `set search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC`, EXECUTE to `gront_lys_app` only. Body: whether a `member` with `school_id = app_school_id()`, `user_id = app_user_id()`, `role = 'faglig_leder'` and `status = 'active'` exists. A function for the same reason as `app_school_is_closed`: a policy on `member` cannot read `member` without recursing.
- `member_app_guard` trigger (`BEFORE INSERT OR UPDATE` on `member`, plain `SECURITY INVOKER` so `current_user` is the caller): when `current_user = 'gront_lys_app'`, an INSERT needs `app_actor_is_faglig_leder()`; an UPDATE that changes `role`, `status`, `user_id`, `invited_by_member_id`, `given_name`, `family_name`, `deactivated_at` or `anonymised_at` needs `app_actor_is_faglig_leder()`, or is the accept: `old.status = 'invited'`, `new.status = 'active'`, `new.user_id = old.user_id = app_user_id()`, `new.role = old.role`, names unchanged, `new.deactivated_at` and `new.anonymised_at` null. Anything else raises `insufficient_privilege` naming `member_app_guard`. This closes spec 0002's Follow-up for #5 ("refuse a role or status change made straight on the member row by an ordinary member").
- App role on `member_invite`: INSERT, and UPDATE on (`token_hash`, `expires_at`, `email`, `created_by_user_id`, `delivery_id`). New policies `to gront_lys_app`, `with check` (and `using` for UPDATE): `school_id = app_school_id() and app_actor_is_faglig_leder() and exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role <> 'faglig_leder' and m.status in ('invited', 'no_login'))`. The existing SELECT and DELETE school policies stay (the accept deletes the row as the invitee).
- App role on `email_delivery`: SELECT, with policy `email_delivery_app_select` `using (school_id = app_school_id() and app_actor_is_faglig_leder())`. Reset rows carry no `school_id` and stay invisible.
- App role on `member_event`: SELECT and INSERT through the standard school policies, plus a restrictive INSERT check `app_actor_is_faglig_leder()`.
- Add `member_event` to the catalog guard's school tables; add it before `member` in the scope's purge order.

**State transitions** (`member.status` and `member.role`, all through `memberTransition` and `lockLeaderContext` from spec 0002, with one new action):
- `no_login` → `invited` (invite, reusing a withdrawn row), and a new row born `invited`.
- `invited` → `no_login` (withdraw, the existing `revoke`).
- `invited` → `active` (accept, on the invite page).
- `active` or `no_login` → `deactivated` (deactivate); `deactivated` → `active` (reactivate, needs `user_id`).
- New action `changeRole { to }` in `memberTransition`: allowed from `active`, `invited` and `no_login` when both the current and the new role are in `teacher`, `deputy_lead`, `office` and differ; else `invalid_transition`. The edge refuses it with `deputy_areas_open` when the member has a current deputy area, before calling it.
- `member_invite`: as spec 0008 and spec 0009 (created, token replaced on resend, nulled on withdraw, deleted on accept; expiry derived).

**Core additions** (`packages/core`, pure):
- `tenancy/values.ts`: `schoolRoles` (`teacher`, `deputy_lead`, `office`, the roles #11 may set), `memberEventKinds`.
- `tenancy/member.ts`: the `changeRole` action.
- `tenancy/people.ts`: `canInviteMember(school, existing)` → `Result<void, 'school_closed' | 'already_member' | 'member_deactivated'>`; `memberActions(target, actor, school, now)` → the list of allowed row actions (`resend`, `copyLink`, `withdraw`, `deactivate`, `reactivate`, `changeRole`, `sendReset`), empty for the actor's own row, for every `faglig_leder` row and in a closed school; `personState(member, invite, delivery, now)` for the AC-1 status column (reusing `inviteState` and spec 0009's delivery words).
- `tenancy/invite.ts`: `canAcceptAsExistingAccount({ emailVerified, activeElsewhere })` → `Result<void, 'email_unverified'>`.
- `access/school.ts`: a new key `member.list` (`faglig_leder`, read). `member.invite`, `member.resetAccess`, `member.changeRole`, `member.deactivate`, `member.reactivate` and `member.withdrawInvite` are already declared (spec 0004).

**Database helpers** (`packages/db`, new `people-admin.ts`, reusing `invite-token.ts`, `queueEmail` and the error map):
- `listPeople(tx, { page, showDeactivated, now })`: members left joined to `member_invite` and `email_delivery`.
- `inviteMember`, `resendMemberInvite`, `withdrawMemberInvite`, `deactivateMember`, `reactivateMember`, `changeMemberRole`, `sendMemberReset`, each taking the school lock with `lockLeaderContext` first, then reading the target row, then `memberActions` and `memberTransition`, then the writes, then `recordMemberEvent`.
- `acceptInvite` (spec 0008) gains the `canAcceptAsExistingAccount` check on the signed in path, reading `user.email_verified` and whether the account has an `active` member in another school through a `SECURITY DEFINER` helper `account_active_elsewhere(p_user_id uuid, p_school_id uuid) returns boolean` (EXECUTE to `gront_lys_app` only), since RLS hides other schools' rows.

**Error mapping**: `member_one_per_account` (23505) → `already_member`; `member_app_guard` (42501) → throw (a bug: the server function should have refused first); `email_delivery` rate row over the AC-16 limit → `too_many_invites`.

**API surface** (TanStack Start server functions, all `.validator(schoolInput(…))` and `.handler(schoolHandler('<key>', …))` in `apps/web/src/features/people/`):

| Function | Method | Key inputs | Key outputs | School key | Key errors |
|---|---|---|---|---|---|
| `listPeople` | GET | `page: int ≥ 1`, `showDeactivated: boolean` | rows of AC-1 with `actions`, `pageCount`, `emailEnabled` | `member.list` | not found |
| `inviteMember` | POST | `givenName`, `familyName`, `email`, `role: teacher \| deputy_lead \| office`, `delivery: email \| link` | `link` (once, link only), `queuedTo` (email only) | `member.invite` | `already_member`, `member_deactivated`, `school_closed`, `too_many_invites`, `read_only` |
| `resendMemberInvite` | POST | `memberId`, `delivery: email \| link` | `link` or `queuedTo` | `member.invite` | `not_found`, `not_allowed`, `too_many_invites` |
| `withdrawMemberInvite` | POST | `memberId` | ok | `member.withdrawInvite` | `not_found`, `not_allowed`, `invalid_transition` |
| `deactivateMember` | POST | `memberId` | ok | `member.deactivate` | `not_found`, `not_allowed`, `invalid_transition` |
| `reactivateMember` | POST | `memberId` | ok | `member.reactivate` | `not_found`, `not_allowed`, `invalid_transition` |
| `changeMemberRole` | POST | `memberId`, `to: teacher \| deputy_lead \| office` | ok | `member.changeRole` | `not_found`, `not_allowed`, `invalid_transition`, `deputy_areas_open` |
| `sendMemberReset` | POST | `memberId` | ok | `member.resetAccess` | `not_found`, `not_allowed`, `email_disabled`, `throttled` |
| `readInvite` (spec 0008) | POST | `token` | gains `role` | invite pair | unchanged |
| `acceptInviteSignedIn` (spec 0008) | POST | `token` | `{ slug }` | invite pair | gains `email_unverified` |

`not_allowed` covers the actor's own row and `faglig_leder` targets (AC-13). `not_found` covers a member id from another school (RLS hides it) and an anonymised member.

`sendMemberReset` calls Better Auth's `auth.api.requestPasswordReset` on the server with the target account's email and the reset page as `redirectTo`, so the spec 0006 path (token, `sendResetPassword` hook, `queueEmail` `password_reset`, throttle) runs unchanged. The address is read on the server and never returned. The `resetPassword` completion hook (spec 0006) gains `update "user" set email_verified = true` for that account, in its transaction.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| people page | name | `member.given_name` + `family_name` (`memberNames` style, spec 0007) |
| people page | role and status words | `member.role`, `member.status` through Paraglide labels |
| people page | invite expiry and "utløpt" | `member_invite.expires_at` against `now` from the edge, Europe/Oslo |
| people page | email status words | `email_delivery.status`, `fail_reason` through `member_invite.delivery_id` (spec 0009 AC-14) |
| people page | allowed actions | `memberActions(target, actor, school, now)`; the actor is `scope.memberId` |
| people page | whether email is on | `EMAIL_TRANSPORT` from the validated env, not `disabled` |
| invite | account to link | `user` by `lower(email)` (app role reads `user`); else a new row |
| invite | member row to reuse | a `no_login` member of this school whose `member_invite.email` equals the typed email |
| invite | refusal kind | the found account's member in this school and its status |
| invite | token, expiry | `newInviteToken()` and `inviteExpiresAt(now)` (spec 0008); for email the worker makes the token (spec 0009) |
| invite | `invited_by_member_id`, event actor | `scope.memberId` |
| invite | `created_by_user_id` | the session user |
| invite email | `schoolName`, `role` | `school.display_name`, the member's role |
| invite page | role line | `member.role` of the lookup's member, read inside `withInvite` |
| signed in accept | verified, active elsewhere | `user.email_verified`; `account_active_elsewhere(user, school)` |
| role change | deputy area open | `deputy_area_assignment` where `member_id` matches and `ended_on` is null |
| role change event | `from_role`, `to_role` | the locked row's role, the input `to` |
| deactivate | `deactivated_at` | `now` from the edge |
| reset | address | the target account's `user.email`, read on the server only |
| AC-16 limit | count | a `rate_limit` row keyed `member_invite:<school id>`, a 24 hour window, counted on email invites and email resends |

**Key invariants**:
- No one in a school can set, read or receive another person's password, reset token or invite link sent by email. A copied invite link exists only for an invite the leader just made or replaced, and only once.
- An account whose mailbox is not proven cannot join a second school by signing in; only proving the mailbox (a reset, or accepting an emailed invite) unlocks it.
- Only the active faglig leder of a school changes its members; the server function, `memberActions` and `member_app_guard` all enforce it.
- The faglig leder role is never set, changed or removed through #11.
- Every member write and its `member_event` row commit together or not at all; the events are never changed or deleted while the school lives.
- Deactivating takes effect on the next request, because school access is resolved from `member.status` on every server function call.

**Security model**:
- Roles: only an `active` `faglig_leder` reaches anything here (the school action matrix of spec 0004, the database guard as backstop). A deputy lead does not manage people.
- Tenancy: every read and write is on the app role inside `withSchool`; RLS hides other schools' members, invites and deliveries.
- Cross school safety: the reset reaches only the account's own mailbox (AC-12), and the verified mailbox rule (AC-8) stops a leader who pre registered someone's email through a copied link from riding that account into another school.
- Data minimisation (GDPR art. 5 (1) c, art. 25 (2)): the people page shows names, roles and states, no emails. The email template carries the school name and a role only. `member_event` holds ids and roles only.
- Compliance scope: GDPR. The school is the controller of its people's data; Grønt Lys processes it under the agreement spec 0008 records. Access control changes are audited (AC-15).
- CSRF and sessions: unchanged from spec 0006 (POST server functions, origin check, `SameSite=Lax`).

**Configuration required**: none. `EMAIL_TRANSPORT` and the Mailjet keys already exist (spec 0009).

**Critical test scenarios**:
- Happy path (e2e on the outbox): the leader invites a teacher by email; the teacher opens the outbox link in a fresh browser, sets a password, lands in the school, and the leader's page shows "Aktiv"; verifies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-8**.
- Copy link: invite an office person with a link, accept, `email_verified` stays false; the invite page names the role; verifies **AC-5**, **AC-8**.
- Cross school (integration): leader A invites a new email with a copied link and accepts it as that account; school B invites the same email; the signed in accept is refused with `email_unverified`; after a completed reset it succeeds; verifies **AC-8**, **AC-12**.
- Deactivate (integration and e2e): a deactivated teacher's next server function call answers not found, their session still opens their other school, and reactivating restores access; verifies **AC-9**, **AC-10**.
- Role change: teacher to deputy and back records two `role_changed` events; with a current deputy area it is refused; a `faglig_leder` row cannot be changed; verifies **AC-11**, **AC-13**.
- Reset: the queued email goes to the account's own address, the response holds no address or link, and a disabled transport refuses it; verifies **AC-12**.
- Database guard (integration): on the app role as a teacher, an UPDATE of their own role, an INSERT of a member, and an INSERT into `member_invite` are refused; as the leader they pass; the invitee's own accept passes; an UPDATE or DELETE on `member_event` is refused for every role; verifies **AC-14**, **AC-15**.
- Auth: a teacher, a deputy and an office person get not found on `/s/<slug>/personer` and on each server function; verifies **AC-2**.
- Concurrency: two withdraws, or a withdraw and an accept, at the same moment leave one outcome under the school lock; verifies **AC-5**.
- Limit: the 51st email invite in a day is refused, a link still works; verifies **AC-16**.

## Build plan

Tracer Bullet: milestone 1 is one thin, real thread from the leader's page to a teacher in the school; the rest thickens it.

**Milestone 1: the thread (invite by link, accept, see the person)**
1. Core: `schoolRoles`, `memberEventKinds`, the `changeRole` action, `canInviteMember`, `memberActions`, `personState`, `canAcceptAsExistingAccount`, the `member.list` key, with unit tests; satisfies **AC-1**, **AC-3**, **AC-8**, **AC-11**, **AC-13**.
2. Migration `0018_member_accounts`: `member_event` and its trigger, `app_actor_is_faglig_leder`, `member_app_guard`, `account_active_elsewhere`, the `member_invite` app grants and policies, the `email_delivery` app select policy, `member_invite` in the template CHECK, the catalog lists; integration tests for every grant, policy and the guard; satisfies **AC-6**, **AC-14**, **AC-15**.
3. `apps/web/src/features/people/`: `listPeople`, `inviteMember` with `delivery: link`, the `/s/$schoolSlug/personer` route, the "Personer" menu link for the leader, and the invite dialog with both warnings; satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**.
4. The invite page names the role (`readInvite` gains `role`, new messages); satisfies **AC-8**.

**Milestone 2: invites by email**
5. The `member_invite` template, its messages, preview data and contrast test; the worker's `send_email` handles it like `leader_invite`; satisfies **AC-7**.
6. `delivery: email` on invite and resend, "Kopier ny lenke", withdraw, the status words and the AC-16 limit; satisfies **AC-5**, **AC-6**, **AC-16**.

**Milestone 3: running people**
7. Deactivate, reactivate and role change, with their dialogs and the deputy area refusal; satisfies **AC-9**, **AC-10**, **AC-11**, **AC-13**.
8. `sendMemberReset`, `email_verified` on reset completion, and the verified mailbox rule on the signed in accept; satisfies **AC-8**, **AC-12**.
9. A `member_event` row asserted for every write; satisfies **AC-15**.

**Milestone 4: proof**
10. Playwright and axe over the people page, every dialog and the invite page, at desktop and 390px, including the e2e happy path on the outbox; satisfies **AC-17**, **AC-1**, **AC-8**.

## Consequences

**Positive**:
- A school can bring in its whole staff as soon as this ships, by copied link on production today and by email once the domain is live.
- No leader can take over a login that also opens another school, without waiting for two factor (#12).
- The member row is finally guarded in the database, closing a gap spec 0002 left open since the foundation.
- #13 gets a ready log of every people change, and #38 can later start the Statens vegvesen notice from `member_invited` accepts and `member_deactivated`.

**Negative / tradeoffs**:
- Until the email domain is live, the reset button is disabled on production and invites go by copied link, so a locked out person needs you to run `pnpm auth:set-password`.
- A person invited by copied link into one school, then invited into a second, must prove their mailbox first; on production that needs email, so it waits for the domain (or `auth:set-password`, which does not verify). Rare early on.
- `member_app_guard` makes every future feature that writes `member` on the app role (#16 handover, #44) extend the trigger on purpose. That is the point, but it is friction.
- The faglig leder's own leaving, handover and successor invites are not here; they stay with #16 and spec 0002's handover rules.
- Deactivating someone who owns open cases leaves those cases with an inactive owner; the leader sees every case and moves them by hand for now.
- The 50 a day email limit is a guess sized to Mailjet's free plan (about 200 a day across all schools); a big school onboarding at once uses copied links or waits a day.

**Neutral**:
- Spec 0006 gains one line: a completed reset sets `email_verified`. Spec 0008's signed in accept gains the AC-8 refusal for every invite, the leader's included.
- The two warnings in AC-3 are reminders only; the duties sit with the school (tof § 5-1 (4), § 5-3 (7)), and #38 builds the notice itself.
- "Can no longer sign in" in the scope means can no longer open the school; a person with another school still signs in and lands there.

## Follow-up

- [ ] Scope: rewrite #11's text from "resets a person's password or two factor" to the password reset email, and add "a faglig leder can reset a person's two factor, with step up" to #12 (pending Kasper's choice on the decision card).
- [ ] #12: reset a person's two factor from the people page, behind step up; consider step up for deactivate and role change too.
- [ ] #13: show `member_event` in the audit log viewer and set its retention.
- [ ] #16: the leader's handover and successor invite extend `member_app_guard`; the teacher list builds on `listPeople`.
- [ ] #17: decide what happens to a deputy's areas when they are deactivated (the role change refusal covers the role change).
- [ ] #38: start the notice to Statens vegvesen when a teacher becomes active or is deactivated (tof § 5-3 (7), two weeks).
- [ ] #29 or #18: show cases owned by a deactivated member, so the leader moves them.
- [ ] Purge of closed schools: delete `member_event` before `member` (add it to the scope's list).
- [ ] After the build, `/sync`: record the people feature folder and `member_app_guard` in `apps/web/AGENTS.md` and `packages/db/AGENTS.md`.
