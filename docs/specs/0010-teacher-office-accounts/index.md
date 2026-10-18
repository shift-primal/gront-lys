# 0010. Teacher and office accounts: a people page for the faglig leder, school invites on the leader invite machinery, and resets that only reach the person's own mailbox

**Date**: 2026-10-05
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0010-teacher-office-accounts).

## Summary

The faglig leder gets a "Personer" page where they invite teachers, faglig medansvarlige (deputy leads) and office staff, change a person's role between those three, deactivate and reactivate people, and send someone a password reset email. Invites reuse what specs [0008](../0008-school-provisioning/index.md) and [0009](../0009-transactional-email/index.md) built for the first leader: the same one time link, invite page and choice between email and a copied link. A login is one account across every school it belongs to, so nothing here lets a leader set, see or hand on a password; a reset only ever reaches the person's own mailbox. Only the active faglig leder can change a member, and the database enforces that too. Every change is recorded in an append only `member_event` table, which the audit log ([spec 0016](../0016-audit-log/index.md)) shows.

## Decision

- **Option 1**: a leader only page at `/s/<slug>/personer` on the spec 0008 and 0009 invite machinery with app role grants, resets that only queue the normal [spec 0006](../0006-sign-in-sessions/index.md) reset email, a database guard on member and invite writes, and a `member_event` table. The hard problem is that one account spans schools, so no leader may ever hold a working credential for someone else's account.
- **Migration `0018_member_accounts`**:
  - `member_event` (a `schoolTable`, so RLS, standard columns and the open school rule come with it): `actor_member_id` (the leader, or the invitee for `invite_accepted`) and `member_id`, both composite FKs to `member(school_id, id)`; `kind` CHECK from `memberEventKinds` (`member_invited`, `invite_resent`, `invite_withdrawn`, `invite_accepted`, `member_deactivated`, `member_reactivated`, `role_changed`, `password_reset_sent`); `from_role` set exactly for `role_changed`, `to_role` exactly for `role_changed` and `member_invited`. Composite FKs are fine because member rows are never deleted while the school lives. Trigger `member_event_append_only`.
  - `app_actor_is_faglig_leder()`: `STABLE SECURITY DEFINER`, owner owned, `search_path = public, pg_temp`, EXECUTE to `gront_lys_app` only. A function because a policy on `member` cannot read `member` without recursing.
  - `member_app_guard` (`BEFORE INSERT OR UPDATE` on `member`, `SECURITY INVOKER`) enforces AC-14 on the app role, raising `insufficient_privilege`; it closed spec 0002's open guard item. It stays narrow (leader or own accept); finer rules live in `memberActions` and `memberTransition`.
  - `member_invite`: spec 0008's permissive `member_invite_app_all` is replaced by four permissive policies per AC-14 (the restrictive open school ones stay), with INSERT and UPDATE grants on `token_hash`, `expires_at`, `email`, `created_by_user_id`, `delivery_id`.
  - `email_delivery_app_select` (leader only; reset rows have no school and stay invisible); `email_delivery.template` gains `member_invite`. `member_event` gets restrictive leader only SELECT and INSERT (plus the invitee's own `invite_accepted`) and joins the catalog guard's school tables.
- **Core** (`packages/core/src/tenancy/`): `schoolRoles` (`teacher`, `deputy_lead`, `office`) and `memberEventKinds` in `values.ts`; a new `changeRole { to }` action in `memberTransition` (`member.ts`), allowed from `active` and `no_login` between two different `schoolRoles`, else `invalid_transition`; `people.ts` with `canInviteMember`, `memberActions(target, actorMemberId, schoolStatus, now)` (the row actions AC-5 and AC-9 to AC-13 allow) and `personState` (the AC-1 status column). Access key `member.list` (`faglig_leder`, read) in `access/school.ts`; the write keys came from [spec 0004](../0004-permission-model/index.md).
- **Database helpers** in `packages/db/src/people-admin.ts`: `listPeople`, `inviteMember`, `resendMemberInvite`, `withdrawMemberInvite`, `deactivateMember`, `reactivateMember`, `changeMemberRole`, `sendMemberReset`, `recordMemberEvent`. Each takes the school lock with `lockLeaderContext` first, reads its target under it, runs `memberActions` and `memberTransition`, writes, then records the event. `acceptInvite` records `invite_accepted`.
- **Server functions** in `apps/web/src/features/people/server.ts`, same names as the helpers, each `schoolInput` plus `schoolHandler` (`member.list`, `member.invite`, `member.withdrawInvite`, `member.deactivate`, `member.reactivate`, `member.changeRole`, `member.resetAccess`); invite and resend take `delivery: email | link`; `readInvite` (spec 0008) gains `role`. Error words beyond the ACs: `not_found` "Fant ikke personen. Last siden på nytt." (also a member of another school or an anonymised one); `invalid_transition` "Noen har endret denne personen. Last siden på nytt."; `email_disabled` "E-post er ikke slått på ennå". DB errors: `member_one_per_account` → `already_member`; `user_email_lower_unique` → read the account again once and link; `member_app_guard` (42501) → throw, it is a bug.
- **Reset**: `sendMemberReset` calls Better Auth's `auth.api.requestPasswordReset` on the server with the account's email and `redirectTo` = `<BETTER_AUTH_URL>/tilbakestill-passord`, so spec 0006's token, `sendResetPassword` hook and `queueEmail` `password_reset` run unchanged. The address is read on the server and never returned. Spec 0006's `resetPassword` completion hook gains `email_verified = true`.
- **Limits**: the AC-16 count is a `rate_limit` row keyed `member_invite:<school id>`; the per member reset limit is keyed `member_reset:<member id>` (15 minutes). Spec 0006's never matching keep alive rule (`/__email-throttle-windows`) widened from one hour to 24 hours so Better Auth keeps the row.
- **Email**: a new `member_invite` template (`schoolName`, `role`); `queueEmail` with `to` = the invite email, `userId` = the invitee's account, `schoolId`; `deliveryId` from `crypto.randomUUID()` at the edge, written to `member_invite.delivery_id`.
- **Menu**: "Personer" in the school nav for the `faglig_leder` role, at desktop and 390px.
- **Two factor reset moved to #12**: built by [spec 0014](../0014-two-factor-step-up-account/index.md) as "Tilbakestill to-trinns" on this page; spec 0014 also put every people write behind step up.
- **Later amendments by other specs**: role change to `office` is refused while the teacher card is not `left` ([spec 0013](../0013-teacher-list-card/index.md), AC-14), and deactivating a member who holds a current deputy area is refused with `deputy_areas_open` ([spec 0015](../0015-class-authorisations-deputy-areas/index.md), AC-11).

## Rejected options

- **The leader resets by copied link**: the leader would hold a working credential for an account that may open other schools; limiting it to single school accounts only moves the risk.
- **No reset, people use "Glemt passord"**: the common "I can't get in" call gets no button, and the chosen option costs little more.
- **Better Auth's organization plugin**: declined by spec 0002; it would fight the leader rules and RLS.
- **Teacher and office only, deputies later**: the law makes a deputy a teacher with extra duty (tof § 6-6 (5)), and #17 needs active deputies.
- **Refusing a signed in accept of an unverified account active elsewhere**: every accept already needs the joining school's own token, so it only added a dead end.
- **Column grants or RLS alone as the member guard**: grants cannot tell the leader from a teacher, and RLS cannot compare old and new values.
- **No FKs and never purged, like `platform_event`**: would keep member ids of a purged school.
- **Ending sessions on deactivate**: sessions are global and would sign the person out of other schools.
- **Role change on an invited member**: the sent email already names the role.

## Acceptance criteria

- **AC-1** (people page): `/s/<slug>/personer` lists non anonymised members by family name, given name, then id, 50 a page (past the end shows the last page). Each row shows the full name, the role in bokmål ("Faglig leder", "Faglig medansvarlig", "Lærer", "Kontor") and the status ("Aktiv", "Invitert", "Deaktivert", "Ingen innlogging"); a waiting invite also shows "utløper <date>" or "lenken er utløpt" and the AC-6 email words. No email and no role code. Deactivated people are hidden until "Vis deaktiverte". Dates in `nb-NO`, Europe/Oslo.
- **AC-2** (who may): the page, its server functions and the "Personer" link exist only for the active faglig leder; anyone else gets the normal not found answer on the page and on a direct call. In a closed school the page lists people with no actions and every write answers `read_only` ("Skolen er avsluttet. Ingenting kan endres."). In a paused school everyone sees the paused page (spec 0002 AC-5).
- **AC-3** (invite): "Inviter person" takes given and family name (trimmed, 1 to 120 each), email (valid, at most 254, stored lower cased) and role (`teacher` by default, `deputy_lead`, `office`; never faglig leder). Refusals: "Personen er allerede med i skolen" (the account's member here is `active` or `invited`); "Personen er deaktivert. Aktiver personen i stedet." (`deactivated`). The form shows, without blocking, "Lærere må være godkjent av Statens vegvesen (trafikkopplæringsforskriften § 5-1)" and "Skolen skal melde fra til Statens vegvesen innen to uker når en lærer begynner eller slutter (§ 5-3)".
- **AC-4** (invite writes): one transaction under the school lock: link the account by `lower(email)` or create one (name = given plus family, `email_verified` false; on a `user_email_lower_unique` race read once more and link); reuse this school's `no_login` member whose last invite was to this email (updating names and role), else insert an `invited` member with `invited_by_member_id` = the leader; store a new invite (hash only, 7 days, `created_by_user_id` = the leader's account); record `member_invited` with `to_role`. An existing `user.name` is never changed. A deactivated member with no account is never reused.
- **AC-5** (delivery): "Send invitasjon på e-post" (main) and "Lag lenke i stedet" on the form; "Send på e-post igjen", "Kopier ny lenke" and "Trekk tilbake" on a waiting invite (expired or not), behaving exactly as spec 0009 AC-12 and AC-13: email queues a `member_invite` delivery, the worker makes the token, and the page says "Invitasjonen er lagt i kø til <email>." (the typed address); a link shows once with a copy button and "Kopier lenken nå. Den vises bare denne ene gangen."; withdraw (after a confirm) nulls the token and `delivery_id` and moves the member to `no_login`. Resend and copy record `invite_resent`; withdraw records `invite_withdrawn`.
- **AC-6** (email status): a waiting, unexpired invite shows the spec 0009 AC-14 words for its delivery ("E-post i kø", "E-post sendt", "E-post levert", "E-posten kom ikke fram", "Merket som søppelpost", "E-post er slått av. Kopier en lenke i stedet.", "E-posten kunne ikke sendes"), read through a leader only policy on `email_delivery`.
- **AC-7** (the email): `member_invite` takes `schoolName` and `role` only (no person names, no inviter), says "<school> har invitert deg som <rolle>", and otherwise matches `leader_invite` (button, 7 day note, footer, colours, plain text).
- **AC-8** (accept): the invite page (spec 0008 AC-10 to AC-13, spec 0009 AC-15) accepts these invites unchanged, except the welcome line names the role ("Du er invitert som lærer", "som faglig medansvarlig", "som kontor", "som faglig leder"). Accepting records `invite_accepted` with the invitee as actor and member.
- **AC-9** (deactivate): "Deaktiver" (after a confirm naming the person) moves an `active` or `no_login` non leader member to `deactivated` with `deactivated_at` = now and records `member_deactivated`; for `no_login` it also deletes the `member_invite` row. The next request to this school resolves `not_found` (spec 0002 AC-5); sessions and other schools are untouched. An `invited` member is withdrawn instead and offers no deactivate.
- **AC-10** (reactivate): "Aktiver igjen" moves a `deactivated` member with an account back to `active` (clearing `deactivated_at`) and records `member_reactivated`. No account, no button. It does not undo a teacher profile set to `left`.
- **AC-11** (role change): "Endre rolle" moves an `active` or `no_login` member between `teacher`, `deputy_lead` and `office`, recording `role_changed` with both roles. Refused with "Avslutt ansvarsområdene først" while a deputy area is current (`deputy_area_assignment.ended_on` null); the button still shows. No role change on an `invited` member (withdraw and invite again) or a `faglig_leder` row (the leader role moves only by handover, now #51).
- **AC-12** (password reset): "Send e-post for nytt passord" on an `active` member with an account queues the normal spec 0006 reset email to the account's own address and records `password_reset_sent` only when queued. The leader sees "E-posten er lagt i kø", never a link, token or address. The server first checks spec 0006's per email throttle and one leader reset per member per 15 minutes; either full answers `throttled` ("Det er nettopp sendt en e-post. Prøv igjen senere.") and records nothing. With `EMAIL_TRANSPORT=disabled` the button is disabled with "E-post er ikke slått på ennå". A new reset replaces any reset link the person holds. Completing any password reset sets `email_verified` true.
- **AC-13** (never on yourself, never on the leader): the actor's own row and every `faglig_leder` row show no actions; the server refuses deactivate, reactivate, role change, reset, resend and withdraw on them with `not_allowed` ("Dette kan du ikke gjøre her.").
- **AC-14** (database backstop): on the app role the database refuses an INSERT into `member` and an UPDATE of `role`, `status`, `user_id`, `invited_by_member_id`, the names, `deactivated_at` or `anonymised_at`, unless the user is the school's active faglig leder or it is the invitee's own accept (`invited` → `active`, same `user_id` = `app_user_id()`, `invited_by_member_id` set to null, nothing else changed; any role, the first leader's included). It refuses INSERT and UPDATE on `member_invite` unless the actor is the active leader and the member is not a `faglig_leder`, and SELECT and DELETE unless the actor is the leader or the invite's own member is the user. Platform and owner roles are unaffected.
- **AC-15** (audit): every write in AC-4, AC-5, AC-8 to AC-12 records exactly one `member_event` row in the same transaction (actor, target, kind, roles where the kind has them, time; no names, emails or free text). A trigger refuses UPDATE and DELETE for every role, except a DELETE by the owner role with `app.purge` set to `on` (the closed school purge).
- **AC-16** (limit): a school can queue at most 50 invite emails (first sends and resends) in a fixed 24 hour window from the first counted send; beyond that "Du har sendt mange invitasjoner i dag. Prøv igjen i morgen, eller lag en lenke." The count rises inside the invite's transaction, so a refused or rolled back invite does not count. Copied links are not limited.
- **AC-17** (quality): every new page and dialog meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, 390px), passes axe, uses only Paraglide strings, and `pnpm lint` passes.

## Key invariants

- No one in a school can set, read or receive another person's password, reset token or emailed invite link. A copied invite link exists only for an invite the leader just made or replaced, and shows once.
- Joining a school always takes that school's own invite token; an account's password is never enough.
- Only the active faglig leder changes members and invites: the server function, `memberActions`, `member_app_guard` and the `member_invite` policies all enforce it.
- The faglig leder role is never set, changed or removed here.
- Every member write and its `member_event` row commit together; events are never changed, and deleted only by the closed school purge (and, once spec 0016 is built, five year retention).
- Deactivation takes effect on the next request, because access is resolved from `member.status` on every call.

## Gotchas

- Cross school safety rests on the token: a leader who knows the password of an account they made through a copied link cannot enter school B as it, since B's token goes only to the person B invited, who reclaims the account through "Glemt passord" (ending every session and verifying the mailbox).
- Known limit: the app role can read and write every `user` and `auth_credential` row (Better Auth needs it), so "no leader sets a password" holds in application code, not the database. The CI guard keeps every server function behind its wrapper.
- A permissive `FOR ALL` policy ORs with narrower ones; the old one had to be dropped, not layered.
- "Disable the trigger for one statement" is not a Postgres thing; the purge sets `app.purge` and the trigger reads it.
- The accept clears `invited_by_member_id`, so the guard's accept clause must allow exactly that.
- `auth.api.requestPasswordReset` called on the server skips Better Auth's per IP rule and cannot tell throttled from sent, hence the two own limits before the call.
- The leader's reset spends the person's own per email budget (3 an hour) and holds the school lock while Better Auth makes the token; `password_reset_sent` means the request passed both limits, not that the mail went (in the scope's Known limits).
- The leader's reset writes spec 0006's `reset_requested` account event on the target account with the leader's IP and browser; the school log never shows `account_event`.
- Withdrawn, expired or deactivated invites leave an account with a typed name and email of someone who never agreed (cleanup in the scope's Deferred list).
- Inviting the email of a deactivated person who never had an account makes a second row for the same person.
- Deactivating someone who owns open cases leaves an inactive owner; the leader moves them by hand.
- The 50 a day limit is a guess sized to Mailjet's free plan (about 200 a day across schools).
- "Can no longer sign in" in the scope means can no longer open the school; a person with another school still signs in there.
- Until the email domain is live a locked out person waits for email; spec 0012 removed `pnpm auth:set-password`.
- Every future writer of `member` or `member_invite` on the app role (#51 handover, #44) must extend `member_app_guard` and the policies on purpose.

## Where it lives

- Migration: `packages/db/migrations/0018_member_accounts.sql`; schema `packages/db/src/schema/member-event.ts`
- DB: `packages/db/src/people-admin.ts`, `invite.ts`, `invite-token.ts`; tests `packages/db/tests/people.int.test.ts`, `member-guard.int.test.ts`, `email-invite.int.test.ts`
- Core: `packages/core/src/tenancy/values.ts`, `member.ts`, `people.ts`; `packages/core/src/access/school.ts`
- Web: `apps/web/src/features/people/` (`server.ts`, `actions.ts`, `reset.ts`, `two-factor-reset.ts`, `people-page.tsx`, `words.ts`), route `apps/web/src/routes/s/$schoolSlug/personer.tsx`, invite page `apps/web/src/features/invite/`, nav entry in `apps/web/src/features/shell/nav.ts`
- Email: `packages/email/src/templates/member-invite.tsx`
- E2E: `apps/web/e2e/people.spec.ts`

## Open

- [ ] #13 (spec 0016, not built yet): show `member_event` in the audit log viewer and give it five year retention.
- [ ] #38: start the notice to Statens vegvesen on `invite_accepted` and `member_deactivated` for teachers (tof § 5-3 (7), two weeks).
- [ ] #18 or #29: show cases owned by a deactivated member, so the leader moves them.
- [ ] #51 (handover and leaving, split from #16): the successor invite extends `member_app_guard` and the `member_invite` policies.
- [ ] Purge of closed schools deletes `member_event` before `member` with `app.purge` on (in the scope's Deferred list).
