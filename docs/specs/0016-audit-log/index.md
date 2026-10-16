# 0016. Audit log: one leader only viewer over the event logs the app already writes, a small `audit_event` table for opening the school and a few sensitive reads, and five year retention

**Date**: 2026-10-16
**Status**: Proposed

## Summary

The faglig leder gets a "Logg" page that shows who did what in the school and when: people changes, school information changes, case changes, what Grønt Lys support did to the school, and who opened the school or looked at a teacher card. It reads the append only logs earlier specs already write (`member_event`, `school_event`, `case_event`, `platform_event`) side by side, and adds one small `audit_event` table for the few events nothing records yet. Entries are kept five years, then a nightly job deletes them, and the page says when the next deletion happens. Sign ins, IP addresses and browsers stay out of the school log; each person sees their own on `/konto`.

## Requirements

**User stories**:
- As a faglig leder, I want to see who changed what in my school and when, so that I can answer an inspector, a worried teacher or my own doubts without guessing.
- As a faglig leder, I want to filter the log by person, area and dates, so that I find one change among thousands.
- As a faglig leder, I want to see what Grønt Lys support did to my school, so that the platform's powers over my data are visible to me.
- As any member, I want to see the sign ins and security changes on my own account, so that I can spot someone else using it.

**Acceptance criteria** (the contract):
- **AC-1** (page): the active faglig leder sees "Logg" in the school navigation and opens `/s/<slug>/logg`. It lists entries newest first, 50 per page, with "Nyere" and "Eldre" links (cursor paging, so new entries never shift a page). Each entry shows the time (`dd.mm.yyyy HH:mm`, Europe/Oslo), who did it with their role at that time ("Kari Nordmann, faglig leder"), what was done in plain bokmål ("Endret rolle fra lærer til faglig medansvarlig", "Åpnet lærerkortet"), and the object it concerns, linked where a page exists: a person (to their teacher card when they have one), a case (as "<case type> <number>", to the case), or the school (to "Skolen"). Above the list the page says "Loggen viser hvem som gjorde hva i skolen, for sikkerhet og tilsyn. Den brukes ikke til å overvåke ansatte." An empty log says "Ingen oppføringer ennå."
- **AC-2** (sources): the log shows, for this school only, every row of `member_event`, `school_event`, `audit_event`, every `case_event` (kind only, never its body or reason), and every `platform_event` whose `school_id` is this school, created in the last five years. Old and new values are never shown, because no source stores them. `account_event` is never shown in the school log.
- **AC-3** (actors): a member actor shows their name; an anonymised member shows "Slettet bruker"; a `platform_event` shows "Grønt Lys (support)" and never the admin's name or id; a `case_event` with the system actor shows "Grønt Lys (automatisk)". The role shown is the member's role at the time of the entry: the `from_role` of their first `role_changed` event after the entry, or their current role when there is none.
- **AC-4** (filters): "Person" (a searchable list of the school's members by name, anonymised members left out) matches entries where that member is the actor or the person acted on. "Område" is one of "Alle", "Personer" (`member_event`), "Skolen" (`school_event`), "Saker" (`case_event`), "Grønt Lys support" (`platform_event`) and "Innsyn og tilgang" (`audit_event`). "Fra" and "Til" are dates, both inclusive, as Europe/Oslo days. Filters live in the URL, so a filtered view can be bookmarked and the back button works. "Til" before "Fra" answers "Til-datoen kan ikke være før fra-datoen." and lists nothing; a filter with no match says "Ingen oppføringer passer filteret." and offers "Nullstill filter".
- **AC-5** (opened the school): when the `/s/<slug>` layout opens the school, one `audit_event` `school_opened` is recorded per session and school (later navigations in the same session record nothing). It is recorded for a closed school too, before its transaction turns read only. A refused open (not a member, paused, two factor setup owed) records nothing.
- **AC-6** (sensitive reads): opening the log records `audit_log_viewed` once per session. Opening another member's teacher card records `teacher_card_viewed` with that member as the subject, once per session per card. A person opening their own card ("Mitt lærerkort", or the leader's own card) records nothing. A read the permission check refuses records nothing. Both also record on a closed school.
- **AC-7** (who sees it): only the active faglig leder of the school opens the log; everyone else gets the not found page, like every leader only page (spec 0004). In the database, on the app role, `audit_event` is readable only by the active faglig leder of the school, and `platform_event` becomes readable to the app role only for the rows of the open school and only by its active faglig leder, and never its `actor_user_id` column. A member can insert an `audit_event` row only with their own member as the actor.
- **AC-8** (append only): a trigger refuses UPDATE and DELETE on `audit_event` for every role, except a DELETE by the owner role with `app.purge` set to `on` (the closed school purge) or set to `retention` on a row older than five years. The `member_event`, `school_event` and `platform_event` triggers gain the same `retention` exception; `platform_event` still refuses the closed school purge.
- **AC-9** (retention): the nightly cleanup job (spec 0006's `auth_cleanup`) deletes every row older than five years from `member_event`, `school_event`, `audit_event` and `platform_event`, through one database function that refuses any cutoff later than five years before its own clock, and adds the four counts to its log line. `case_event` is not deleted (it is the case's own history and follows the case's retention); the log simply stops showing case events older than five years. `account_event` keeps spec 0006's rules (IP and browser cleared after 90 days, rows deleted after five years).
- **AC-10** (next deletion date): when the log has entries, the page says "Oppføringer slettes når de er fem år gamle. Den eldste oppføringen er fra <dato> og slettes senest <dato>." The second date is the Europe/Oslo date of the oldest shown entry plus five years, plus one day.
- **AC-11** (own account events): `/konto` gets a "Hendelser på kontoen" section listing the signed in account's own `account_event` rows, newest first, 20 per page with "Eldre", each with the time, the event in bokmål (every kind, including a sign in failure's reason), the IP address and the browser and operating system as "Aktive økter" shows them, or "Ukjent" once cleared. Nobody sees another account's events here.
- **AC-12** (every kind has words): every kind in `memberEventKinds`, `schoolEventKinds`, `caseEventKinds`, `platformEventKinds`, `auditEventKinds` and `accountEventKinds` (with `signInFailedReasons`) has a bokmål message and an area; a unit test fails when a new kind (such as one #12 milestone 3 adds) lacks one.
- **AC-13** (no personal data in the new table): an `audit_event` row holds ids, a kind, a session id and a time; no names, emails, IP addresses, browsers or free text.
- **AC-14** (accessible): the log works by keyboard alone with visible focus, every filter has a label, the list reads as a table on wide screens and as stacked entries at 390px without sideways scrolling, and axe finds nothing on the log page and the new `/konto` section.

## Decision

**Chosen option**: Option 1: read the existing append only logs side by side in one leader only viewer, and add one small `audit_event` school table for the events nothing records yet (opening the school, opening the log, opening a teacher card); prune the logs at five years through one guarded database function called by the nightly cleanup job.

Nothing already written changes shape: every write path keeps recording its own event in its own transaction, the viewer reads them together, and the new table covers only reads.

**Implementation skills**: `tanstack-start`, `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration, numbered after #12's `0024` when it is built; regenerate it as the next free number if another migration merges first)

`audit_event` (new, `schoolTable`: `school_id`, `id`, `created_at` default `clock_timestamp()`, the touch and tenancy rules every school table has)

| Column | Type | Null | Notes |
|---|---|---|---|
| `actor_member_id` | uuid | no | composite FK (`school_id`, `actor_member_id`) → `member`, on delete restrict |
| `kind` | text | no | CHECK in `auditEventKinds`: `school_opened`, `audit_log_viewed`, `teacher_card_viewed` |
| `subject_member_id` | uuid | yes | composite FK → `member`, restrict; CHECK: not null exactly when `kind = 'teacher_card_viewed'` |
| `session_id` | uuid | yes | the Better Auth session; no FK (sessions are deleted long before the row); CHECK: not null for the three read kinds (all kinds today) |

- Unique index `audit_event_read_once` on (`school_id`, `session_id`, `kind`, `coalesce(subject_member_id, '00000000-0000-0000-0000-000000000000')`) where `session_id is not null`. Inserts use `on conflict do nothing`, which is how "once per session" holds even with two tabs racing.
- Index `audit_event_school_idx` on (`school_id`, `created_at`).
- Trigger `audit_event_append_only` (`BEFORE UPDATE OR DELETE`): raises `check_violation` naming itself unless the operation is a DELETE, `current_user` is the owner role, and either `current_setting('app.purge', true) = 'on'` or (`= 'retention'` and `old.created_at < now() - interval '5 years'`).
- Policies on the app role: SELECT restrictive `using (app_actor_is_faglig_leder())`; INSERT restrictive `with check (exists (select 1 from member m where m.school_id = audit_event.school_id and m.id = audit_event.actor_member_id and m.user_id = app_user_id()))`. No UPDATE or DELETE grant. The platform role gets nothing.

Changes to existing tables (same migration):
- `member_event_append_only`, `school_event_append_only`: add the `retention` branch above. `platform_event_append_only`: allow only the `retention` branch (it still refuses `on`, so its rows outlive a closed school's purge as spec 0008 wants).
- `platform_event`: app role gets column SELECT on (`id`, `kind`, `school_id`, `member_id`, `created_at`), not `actor_user_id`, and policy `platform_event_app_leader_select` (`using (school_id = app_school_id() and app_actor_is_faglig_leder())`). Enable and force RLS already hold.
- New indexes for the viewer's newest first scan per school: `member_event_school_idx` on (`school_id`, `created_at`), `case_event_school_idx` on (`school_id`, `created_at`), `platform_event_school_idx` on (`school_id`, `created_at`). `school_event_school_idx` exists.
- Function `prune_audit_log(p_cutoff timestamptz) returns table (table_name text, deleted bigint)`, `SECURITY DEFINER` owned by the owner role, `set search_path = public, pg_temp`, EXECUTE revoked from public and granted to `gront_lys_platform` only. It raises unless `p_cutoff <= now() - interval '5 years'`, sets `app.purge` to `retention` (transaction local), deletes rows with `created_at < p_cutoff` from the four tables, and returns the counts.
- The catalog guard lists `audit_event` like the other school tables.

Relationships: `member` 1:N `audit_event` as actor, `member` 1:N `audit_event` as subject.

**State transitions**: none (entries are written once and deleted only by retention or the closed school purge).

**The viewer's read** (`packages/db/src/audit.ts`, `listAuditEntries(tx, { schoolId, person?, area?, fromAt?, toAt?, cursor?, limit, now })`): one `UNION ALL` of the five sources, each projected to (`at`, `source`, `id`, `kind`, `actor_kind`, `actor_member_id`, `subject_member_id`, `case_id`, `from_role`, `to_role`), each branch filtered by `school_id`, `at >= now - 5 years`, the date range and the person, then ordered by (`at` desc, `source` desc, `id` desc) with the cursor as a row comparison and `limit + 1` to know whether "Eldre" exists. A branch whose area is filtered out is left out of the union. It runs on the app role inside `withSchool`, so each table's own row level policies apply (the leader sees every case, spec 0004). A second query on the same transaction joins the page's member ids to names, roles and `anonymised_at`, the page's case ids to type and number, and the actors' `role_changed` events after each entry for AC-3. `oldestAuditAt(tx, schoolId, now)` returns the minimum `at` over the same window for AC-10.

**Core** (`packages/core/src/audit/`, pure, exported as `@gront-lys/core/audit`): `auditEventKinds`, `auditSources`, `auditAreas` and the map from (source, kind) to area; `auditFilterSchema` (Zod: `person` uuid, `area`, `from` and `to` ISO dates, `cursor`), `auditRange(filter, zone)` → `Result<{ fromAt?, toAt? }, 'range_reversed'>` (Oslo midnight to midnight); `encodeAuditCursor` and `decodeAuditCursor`; `roleAt(currentRole, laterRoleChanges)`; `retentionCutoff(now)` (now minus five calendar years); `nextDeletionDate(oldestAt, zone)`; `isRecordedRead(actorMemberId, subjectMemberId)` (false for your own card). The `audit.view` permission key in `packages/core/src/access/school.ts` with `roles: leaderOnly`.

**Recording the reads** (AC-5, AC-6): `withSchool` gains an optional `record?: (scope) => AuditRecord | undefined`. After it sets the school context and before it switches a closed school to read only, it calls `record(scope)` and, when that returns a record, inserts it with `on conflict do nothing`. `schoolHandler` gains an option `audit?: { kind, subject?: (input) => string }`; when set, it passes a `record` that first runs the same `can` check the handler is about to run (with `targetMemberId` from the input for the card) and returns nothing when it is refused or when `isRecordedRead` is false, plus the `sessionId` it already has from `resolveSession`. `openSchool` declares `audit: { kind: 'school_opened' }`, the log's list function `audit_log_viewed`, the teacher card read `teacher_card_viewed` with its `targetMemberId`. The record is written in the same transaction as the read, so a failed read records nothing.

**API surface** (server functions in `apps/web/src/features/audit/server.ts` and `apps/web/src/features/account/server.ts`)

| Function | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `listAuditLog` | GET | `slug`, `person?`, `area?`, `from?`, `to?`, `cursor?` | `entries[]` (`at`, `actor` {name or kind, role}, `kind`, `source`, `object` {type, id, label}), `newerCursor?`, `olderCursor?`, `oldestAt?`, `nextDeletionOn?`, `people[]` (id, name) | `schoolHandler('audit.view', …, { audit: { kind: 'audit_log_viewed' } })` | `not_found` (not the leader), `range_reversed` |
| `openSchool` (changed) | GET | `slug` | as today | `schoolHandler('school.open', …, { audit: { kind: 'school_opened' } })` | as today |
| teacher card read (changed, spec 0013) | GET | `slug`, `targetMemberId` | as today | adds `audit: { kind: 'teacher_card_viewed', subject: (i) => i.targetMemberId }` | as today |
| `listMyAccountEvents` | GET | `cursor?` | `events[]` (`at`, `kind`, `reason?`, `ip?`, `browser?`), `olderCursor?` | `accountHandler` (no `requiresTwoFactor`, like the rest of `/konto`) | none |

Pages: `/s/$schoolSlug/logg` (new route, search params validated with `auditFilterSchema`; a bad param is dropped, never an error page), the "Logg" item in `AppShell` for the leader only, and the "Hendelser på kontoen" section on `/konto` below "Aktive økter".

**Value sourcing**

| Action | Value produced / displayed | Source |
|---|---|---|
| `listAuditLog` | the school | `withSchool` from `slug` (spec 0002) |
| `listAuditLog` | entries | the five tables, per the union above |
| `listAuditLog` | "the last five years" | `retentionCutoff(now)`, `now` from the handler's clock |
| `listAuditLog` | actor name | `member.given_name`, `family_name`; anonymised → message "Slettet bruker" |
| `listAuditLog` | actor for support and system | `source = platform_event` → "Grønt Lys (support)"; `case_event.actor_kind = 'system'` → "Grønt Lys (automatisk)" |
| `listAuditLog` | role at the time | `roleAt(member.role, member_event role_changed rows of that actor after the entry)` |
| `listAuditLog` | action words | Paraglide message per (source, kind); for `role_changed` the `from_role` and `to_role` columns; for a sign in failure the reason |
| `listAuditLog` | object | `member_event.member_id`, `platform_event.member_id`, `audit_event.subject_member_id` → person; `case_event.case_id` → `case_file.type`, `number`; `school_event` and platform school kinds → the school |
| `listAuditLog` | person link | the teacher card route when the member's role is `faglig_leder`, `deputy_lead` or `teacher` and not anonymised, else plain text |
| `listAuditLog` | the person list | the school's members not anonymised, ordered as the people page |
| `listAuditLog` | Oslo days for "Fra" and "Til" | `auditRange` with the fixed zone `Europe/Oslo` (the product's only zone) |
| `listAuditLog` | `oldestAt`, `nextDeletionOn` | `oldestAuditAt`, then `nextDeletionDate(oldestAt, 'Europe/Oslo')` |
| `openSchool`, card read, `listAuditLog` | `session_id` of the record | `resolveSession` in `schoolHandler` (spec 0006) |
| `openSchool`, card read, `listAuditLog` | `actor_member_id` | `scope.memberId` from `withSchool` |
| card read | `subject_member_id` | the input's `targetMemberId` |
| nightly cleanup | cutoff | `retentionCutoff(now)`, `now` taken once at job start |
| `listMyAccountEvents` | rows | `account_event` where `user_id = app_user_id()` (existing policy) |
| `listMyAccountEvents` | browser and OS | the same user agent parser "Aktive økter" uses (spec 0006) |

**Key invariants**
- An event is recorded only in the transaction of the change or read it describes; no event exists for a change that rolled back.
- The school log never shows another school's rows, an IP address, a browser, an admin's identity, or any old or new value.
- An `audit_event` row is never updated; it is deleted only by the closed school purge or by retention after five years. The same holds for `member_event`, `school_event` and `platform_event` (no purge for the last).
- Nothing deletes an entry younger than five years: the function refuses a later cutoff and the triggers refuse a younger row.
- A read is recorded at most once per session for the same kind and subject.

**Security model**: the active faglig leder reads the whole log of their school (tof § 6-6 (1) makes them answerable for the school's training and its records, and the log is how they check who did what). Nobody else reads it in the app; each member sees their own account events on `/konto`. Support actions on a school are shown to that school without naming the admin. Compliance scope is GDPR with the school as controller and Grønt Lys as processor (spec 0002). The basis is the school's legitimate interest in security and accountability (art. 6 (1) f) and the security duty of art. 32; no Norwegian rule requires an audit log, so the five years is a product choice by analogy with tof § 5-5 (4) and § 5-6 (4), justified to the school in the data processing agreement (#35). Data minimisation: the school log stores ids and kinds only; sign ins with IP and browser stay on the account and are cleared after 90 days. The log is for security and inspection, not for watching staff, and the page says so (arbeidsmiljøloven chapter 9 on monitoring measures is not yet in `docs/legal/`; see Follow-up). Audit logs are not optional here: every access control change, every support action and every read of the teacher card is recorded.

**Configuration required**: none.

**Critical test scenarios**
- Happy path (e2e): the leader opens the school, invites a teacher, opens the teacher's card, opens "Logg" and sees "Åpnet skolen", the invite, "Åpnet lærerkortet" and "Åpnet loggen" with their name and "faglig leder"; filters by the teacher and sees only the entries about them; axe passes at 390px and at desktop width; verifies **AC-1**, **AC-4**, **AC-5**, **AC-6**, **AC-14**.
- Sources (integration): one row in each of the five tables plus a `platform_event` of another school and a case event body with text; the leader's page shows five entries, support as "Grønt Lys (support)", no other school, no body text; verifies **AC-2**, **AC-3**.
- Role at the time (unit and integration): a teacher made deputy after an event shows "lærer" on the earlier entry and "faglig medansvarlig" on later ones; verifies **AC-3**.
- Once per session (integration): two `openSchool` calls in one session and two at once record one `school_opened`; a new session records another; a closed school records it and still refuses the next write with `25006`; a refused open records none; verifies **AC-5**, **AC-6**.
- Paging and filters (integration): 120 entries page as 50, 50, 20 with stable cursors while new entries arrive; "Til" before "Fra" answers `range_reversed`; Oslo day edges (an entry at 23:30 Oslo time belongs to that day); verifies **AC-1**, **AC-4**.
- Permission (integration and e2e): a teacher, a deputy and office staff get not found on `/s/<slug>/logg`; on the app role a teacher selects zero `audit_event` rows and zero `platform_event` rows, cannot read `actor_user_id` as the leader, and cannot insert an `audit_event` with another member as actor; verifies **AC-7**, **AC-13**.
- Append only and retention (integration): UPDATE and DELETE on `audit_event` fail for app, platform and owner; `prune_audit_log` with a cutoff of four years raises; with the real cutoff it deletes a six year old row from each of the four tables and keeps a four year old one; `platform_event` still refuses `app.purge = 'on'`; the cleanup job logs the counts; verifies **AC-8**, **AC-9**.
- Next deletion date (unit): oldest entry 2026-03-01 10:00 Oslo gives "slettes senest 02.03.2031"; across a daylight saving change; verifies **AC-10**.
- Own events (e2e): a member signs in, fails once, opens `/konto` and sees both with IP; another account's events never appear; verifies **AC-11**.
- Labels (unit): every kind of the six enums has a message and an area; verifies **AC-12**.

## Build plan

Tracer Bullet: a thin real log first (one migration with the whole target schema, so the migration lane is held once), then thicken it source by source and feature by feature. Two PRs: milestone 1 (tasks 1 to 3) carries the migration; milestone 2 (tasks 4 to 7) is code only.

1. **Thin thread.** The migration (the whole data model above: `audit_event`, its trigger and policies, the trigger changes, the `platform_event` grant and policy, the indexes, `prune_audit_log`, the catalog guard entry). Core `@gront-lys/core/audit` with `auditEventKinds`, cursor and `retentionCutoff`, and the `audit.view` key. `withSchool`'s `record` and `schoolHandler`'s `audit` option; `openSchool` records `school_opened`. `listAuditEntries` over `member_event` and `audit_event` only, `listAuditLog`, the `/s/$schoolSlug/logg` page with time, actor, action and paging, and the "Logg" nav item. Integration tests for the once per session rule, the closed school, the policies and the trigger. Satisfies **AC-1**, **AC-5**, **AC-7**, **AC-8**, **AC-13**.
2. **Every source and the words.** Add `school_event`, `case_event` and `platform_event` to the union; the actor rules, `roleAt`, the object links; the messages for every kind and the AC-12 guard test. Satisfies **AC-2**, **AC-3**, **AC-12**.
3. **Retention.** `pruneAuditLog` in `packages/db`, called from `auth_cleanup` with `retentionCutoff(now)` and its counts in the log line; `oldestAuditAt`, `nextDeletionDate` and the sentence on the page. Satisfies **AC-9**, **AC-10**.
4. **Filters.** `auditFilterSchema`, `auditRange`, the person list, the area, the dates, the URL search params, the empty and reversed states, "Nullstill filter". Satisfies **AC-4**.
5. **Sensitive reads.** `audit_log_viewed` on `listAuditLog`, `teacher_card_viewed` on the teacher card read with `isRecordedRead`. Satisfies **AC-6**.
6. **Own account events.** `listMyAccountEvents` and the "Hendelser på kontoen" section on `/konto`. Satisfies **AC-11**, **AC-12** (account kinds).
7. **Prove it.** Playwright and axe over the log (filters, paging, 390px) and the `/konto` section. Satisfies **AC-1**, **AC-4**, **AC-11**, **AC-14**.

## Consequences

**Positive**:
- The log is complete from day one: every people, school, case and support change since those tables existed shows up, with no backfill.
- No write path changes shape, so nothing built earlier can lose an event because of this feature.
- The school can see what the platform did to it, which is the only guard spec 0002 left on a few platform powers.
- The five year limit is enforced twice in the database, so a bug in the job cannot empty the log early.

**Negative / tradeoffs**:
- The viewer is a five way `UNION ALL`; every new event table later must be added to it and to the labels test, or it stays invisible.
- Old and new values are never shown ("changed the role", not "from what to what" except for roles), because the sources deliberately store kinds only.
- `case_event` lives longer than five years, so the log hides older case events rather than deleting them; the case page still shows them.
- The leader cannot see failed sign ins or IP addresses of staff; a suspected account takeover needs the person's own `/konto` or support.
- "Opened the school" is once per session, so it shows that someone worked in the school, not every page they saw.
- No PDF or CSV export until #33.

**Neutral**:
- `withSchool` and `schoolHandler` each gain one optional parameter.
- The closed school purge (scope Deferred) must delete `audit_event` before `member`, with `app.purge` on.
- `auth_cleanup` grows a fourth step and its log line four counts.

## Follow-up

- [ ] #33 archived PDF reports: export a filtered selection of the log as PDF, and record report and export events (`report_created`, `export_created`) in `audit_event`.
- [ ] #44 personal data access and deletion: include the person's log entries in an access request; anonymising keeps the member id, so entries show "Slettet bruker" with no change here.
- [ ] Support session for the system admin (scope Next): record the session in `platform_event` so it shows here.
- [ ] Purge closed schools (scope Deferred): add `audit_event` to the delete order, before `member`.
- [ ] #35 data processing agreement: list what the log records, why (security and inspection, not monitoring staff), and the five year period.
- [ ] Add arbeidsmiljøloven chapter 9 (monitoring measures) and Datatilsynet's guidance on log retention to `docs/legal/` (the faglig leder agent could not fetch them) and confirm the log is not a kontrolltiltak.
- [ ] Every later feature that adds an event kind or a new sensitive read declares it here (`auditEventKinds` or its own table in the union) and gives it words; the AC-12 test enforces the words.
