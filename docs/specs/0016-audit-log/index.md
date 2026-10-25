# 0016. Audit log: one leader only viewer over the event logs the app already writes, a small `audit_event` table for opening the school and a few sensitive reads, and retention of five years for changes and one year for reads

**Date**: 2026-10-16 (retention amended 2026-10-21, [#194](https://github.com/shift-primal/gront-lys-app/issues/194))
**Status**: Accepted

## Summary

The faglig leder gets a "Logg" page that shows who did what in the school and when: people changes, school information changes, case changes, what Grønt Lys support did to the school, and who opened the school or looked at a teacher card. It reads the append only logs earlier specs already write (`member_event`, `school_event`, `case_event`, `platform_event`) side by side, and adds one small `audit_event` table for the few events nothing records yet. Changes are kept five years and reads (opening the school, the log or a teacher card) one year, then a nightly job deletes them, and the page says when the oldest of each goes. Sign ins, IP addresses and browsers stay out of the school log; each person sees their own on `/konto`.

## Requirements

**User stories**:
- As a faglig leder, I want to see who changed what in my school and when, so that I can answer an inspector, a worried teacher or my own doubts without guessing.
- As a faglig leder, I want to filter the log by person, area and dates, so that I find one change among thousands.
- As a faglig leder, I want to see what Grønt Lys support did to my school, so that the platform's powers over my data are visible to me.
- As any member, I want to see the sign ins and security changes on my own account, so that I can spot someone else using it.

**Acceptance criteria** (the contract):
- **AC-1** (page): the active faglig leder sees "Logg" in the school navigation and opens `/s/<slug>/logg`. It lists entries newest first, 50 per page, with "Nyere" and "Eldre" links (cursor paging, so entries added later do not shift the page you are on). Each entry shows the time (`dd.mm.yyyy HH:mm`, Europe/Oslo), who did it with their role at that time ("Kari Nordmann, faglig leder"), what was done in plain bokmål ("Endret rolle fra lærer til faglig medansvarlig", "Åpnet lærerkortet"), and the object it concerns, linked where a page exists: a person (to their teacher card when they have one), a case (as "<case type> <number>", to the case), or the school (to "Skolen"). Above the list the page says "Loggen viser hvem som gjorde hva i skolen, for sikkerhet og tilsyn. Den brukes ikke til å overvåke ansatte." An empty log says "Ingen oppføringer ennå."
- **AC-2** (sources): the log shows, for this school only, every row of `member_event`, `school_event`, every `case_event` (kind only, never its body or reason), and every `platform_event` whose `school_id` is this school, created in the last five years, and every `audit_event` created in the last year (under "Alle" only with "Vis innsyn" on or a person chosen, AC-4). Old and new values are never shown, because no source stores them. `account_event` is never shown in the school log.
- **AC-3** (actors): a member actor shows their name; an anonymised member shows "Slettet bruker"; a `platform_event` shows "Grønt Lys (support)" and never the admin's name or id; a `case_event` with the system actor shows "Grønt Lys (automatisk)". The role shown is the member's role at the time of the entry: the `from_role` of their first `role_changed` event after the entry, or their current role when there is none (also for a deactivated member, and for a first leader who joined without a `role_changed` row). Roles read "faglig leder", "faglig medansvarlig", "lærer" and "kontor". Support, the system and "Slettet bruker" show no role.
- **AC-4** (filters): "Person" (a searchable list of the school's members by name, anonymised members left out) matches entries where that member is the actor or the person acted on. "Område" is one of "Alle", "Personer" (`member_event`), "Skolen" (`school_event`), "Saker" (`case_event`), "Grønt Lys support" (`platform_event`) and "Innsyn og tilgang" (`audit_event`). "Fra" and "Til" are dates, both inclusive, as Europe/Oslo days. Under "Alle" the reads (`audit_event`: who opened the school, the log or a card) are left out unless "Vis innsyn" is on (`innsyn=vis` in the URL, core's `reads`; any other value is ignored) or a person is chosen (who opened their card is what one asks about a person, so the switch is then hidden), through core's `logSources`, so the changes an inspector asks about come first; "Innsyn og tilgang" shows the reads whatever the switch says. With the reads hidden, an empty log says "Ingen endringer ennå. Slå på «Vis innsyn» for å se hvem som har åpnet skolen." (critique of 2026-10-23). "Vis innsyn" sits on the page and applies at once; "Person", "Område", "Fra" and "Til" sit in the Filtrer sheet, as in Saker (spec 0032, AC-15: a bottom sheet on a phone, a dialog from 1024px), and apply together on "Vis loggen", with "Nullstill" to clear them and "Filtrer (n)" counting the ones set (polish of 2026-10-23). Filters live in the URL, so a filtered view can be bookmarked and the back button works; a malformed value in the URL is ignored, never an error page. "Til" before "Fra" says "Til-datoen kan ikke være før fra-datoen." under "Til" in the sheet and is not applied; such a range that arrives in the URL lists nothing and shows the same words with "Nullstill filter". A filter with no match says "Ingen oppføringer passer filteret." and offers "Nullstill filter".
- **AC-5** (opened the school): when the `/s/<slug>` layout opens the school, one `audit_event` `school_opened` is recorded per session and school (later navigations in the same session record nothing). A refused open (not a member, paused, two factor setup owed) records nothing. A closed school records nothing: spec 0002 AC-22 refuses every app role insert into a closed school, and only its last leader can open it, read only.
- **AC-6** (sensitive reads): opening the log records `audit_log_viewed` once per session (paging, filtering and "Vis innsyn" record nothing more). Only the first open, with no cursor, no filter and the reads hidden, records it, so a bookmarked filtered view records no opening; that was the rule before "Vis innsyn" too, and the opening of the school (AC-5) is recorded either way. Opening another member's teacher card (`getTeacherCard`) records `teacher_card_viewed` with that member as the subject, once per session per card. A person opening their own card (`getMyTeacherCard`, or the leader's own card) records nothing, and neither does saving a card. A read the permission check or a gate refuses records nothing. A closed school records nothing (AC-5).
- **AC-7** (who sees it): only the active faglig leder of the school opens the log; everyone else gets the not found page, like every leader only page (spec 0004). In the database, on the app role, `audit_event` is readable only by the active faglig leder of the school, and `platform_event` becomes readable to the app role only for the rows of the open school and only by its active faglig leder, and never its `actor_user_id` column. A member can insert an `audit_event` row only with their own member as the actor.
- **AC-8** (append only): a trigger refuses UPDATE and DELETE on `audit_event` for every role, except a DELETE by the owner role with `app.purge` set to `on` (the closed school purge) or set to `retention` on a row older than one year (a printout of spec 0036: five years). The `member_event`, `school_event` and `platform_event` triggers gain the same `retention` exception for a row older than five years; `platform_event` still refuses the closed school purge.
- **AC-9** (retention): the nightly cleanup job (spec 0006's `auth_cleanup`) deletes every row older than five years from `member_event`, `school_event` and `platform_event`, and every row older than one year from `audit_event` (a printout kind of spec 0036 at five years, AC-16 there), through one database function that computes the cutoffs from its own clock (`now() - interval '5 years'`, `now() - interval '1 year'`) and takes no input, and adds the four counts to its log line. `case_event` is not deleted (it is the case's own history and follows the case's retention); the log simply stops showing case events older than five years. `account_event` keeps spec 0006's rules (IP and browser cleared after 90 days, rows deleted after one year).
- **AC-10** (next deletion date): the page says "Endringer og utskrifter slettes når de er fem år gamle." (amended by spec 0036) and, when the school has entries in `member_event`, `school_event`, this school's `platform_event` or a printout in `audit_event` (spec 0036), "Den eldste er fra <dato> og slettes senest <dato>."; then "Oppføringer om at noen åpnet skolen, loggen eller et lærerkort, slettes når de er ett år gamle." and, when the school has `audit_event` rows, the same "Den eldste …" sentence for those; then "Hendelser i saker følger saken." Filters are ignored. The first date is the Europe/Oslo day of the oldest such entry; the second is that day plus five years for changes or one year for reads (29 February becomes 28 February, as in Postgres), plus one day.
- **AC-11** (own account events): `/konto` gets a "Hendelser på kontoen" section listing the signed in account's own `account_event` rows by `at`, newest first, 20 per page with "Eldre", each with the time, the event in bokmål (every kind, including a sign in failure's reason), the IP address and the browser and operating system from `browserLabel` as "Aktive økter" shows them, or "Ukjent" once cleared. Nobody sees another account's events here.
- **AC-12** (every kind has words): every kind in `memberEventKinds`, `schoolEventKinds`, `caseEventKinds`, `platformEventKinds`, `auditEventKinds` and `accountEventKinds` (with `signInFailedReasons`) has a bokmål message and an area; a unit test fails when a new kind (such as one #12 milestone 3 adds) lacks one.
- **AC-13** (no personal data in the new table): an `audit_event` row holds ids, a kind, a session id and a time; no names, emails, IP addresses, browsers or free text.
- **AC-14** (accessible): the log works by keyboard alone with visible focus, every filter has a label, the list reads as a table on wide screens and as stacked entries at 390px without sideways scrolling, and axe finds nothing on the log page and the new `/konto` section.

## Decision

**Chosen option**: Option 1: read the existing append only logs side by side in one leader only viewer, and add one small `audit_event` school table for the events nothing records yet (opening the school, opening the log, opening a teacher card); prune the logs (changes at five years, reads at one) through one guarded database function called by the nightly cleanup job.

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
| `kind` | text | no | CHECK in `auditEventKinds`: `school_opened`, `audit_log_viewed`, `teacher_card_viewed`; spec 0036 adds `plan_printed`, `case_printed`, `approvals_printed` (with `subject_plan_id`, `subject_case_id` and `with_notes`, migration 0043), left out of `audit_event_read_once` |
| `subject_member_id` | uuid | yes | composite FK → `member`, restrict; CHECK `audit_event_subject_by_kind`: `(subject_member_id is not null) = (kind = 'teacher_card_viewed')` |
| `session_id` | uuid | no | the Better Auth session (`SignedIn.sessionId`, always present for a school function); no FK, since sessions are deleted long before the row |

- Unique index `audit_event_read_once` on (`school_id`, `session_id`, `kind`, `coalesce(subject_member_id, '00000000-0000-0000-0000-000000000000'::uuid)`). Inserts use `on conflict do nothing` with no `returning`, which is how "once per session" holds even with two tabs racing, and which needs no SELECT right, so a teacher who cannot read the table can still record (tested).
- Index `audit_event_school_idx` on (`school_id`, `created_at`).
- Trigger `audit_event_append_only` (`BEFORE UPDATE OR DELETE`), and the replaced bodies of `member_event_append_only` and `school_event_append_only` (migrations 0018 and 0020): raise `check_violation` with the message `<table> is append only` unless `tg_op = 'DELETE'` and `current_user = (select pg_get_userbyid(relowner) from pg_class where oid = tg_relid)` and either `current_setting('app.purge', true) = 'on'` or (`current_setting('app.purge', true) = 'retention'` and `old.created_at < now() - interval '5 years'`, `'1 year'` for `audit_event` since migration 0040). `platform_event_append_only` gets only the `retention` branch, so it still refuses `on` and its rows outlive a closed school's purge as spec 0008 wants.
- `schoolTable` gives `audit_event` its usual `audit_event_app_all` (school scoped) and the three restrictive open school policies (so a closed school refuses inserts, AC-5). Added through `extras`: restrictive `audit_event_app_leader_select` (`for select using (app_actor_is_faglig_leder())`) and restrictive `audit_event_app_own_insert` (`for insert with check (exists (select 1 from member m where m.school_id = audit_event.school_id and m.id = audit_event.actor_member_id and m.user_id = app_user_id()))`). Grants to the app role: SELECT and INSERT only. The platform role gets nothing. The touch trigger the guard requires stays, though nothing updates a row.

Changes to existing tables (same migration):
- `platform_event`: the app role gets column SELECT on (`id`, `kind`, `school_id`, `member_id`, `created_at`), never `actor_user_id`, and policy `platform_event_app_leader_select` (`for select to gront_lys_app using (school_id = app_school_id() and app_actor_is_faglig_leder())`), declared in the Drizzle schema too. RLS is already enabled and forced (migration 0016). Every app query on it names its columns.
- New indexes for the viewer's newest first scan per school: `member_event_school_idx` on (`school_id`, `created_at`), `case_event_school_idx` on (`school_id`, `created_at`), `platform_event_school_idx` on (`school_id`, `created_at`). `school_event_school_idx` exists.
- Function `prune_audit_log() returns table (table_name text, deleted bigint)`, `SECURITY DEFINER`, created by the migration (so owned by the owner role, the owner of the four tables), `set search_path = public, pg_temp`, EXECUTE revoked from PUBLIC and granted to `gront_lys_platform` only. It runs `set_config('app.purge', 'retention', true)`, deletes rows with `created_at < now() - interval '5 years'` from `member_event`, `school_event` and `platform_event` and with `created_at < now() - interval '1 year'` from `audit_event` (since migration 0040), and returns the four counts. It takes no cutoff, so no clock outside the database can move it.
- The function, the trigger bodies and the column grant are hand written in the migration (`drizzle-kit generate --custom`); the schema files (`audit-event.ts`, the `platform_event` policy, the new indexes) must leave `pnpm db:generate` with no drift.
- Catalog guard (`packages/db/src/catalog.ts` and its fixtures): `audit_event` joins `appendOnlyTriggerTables`; a new rule that the app role's only column grants on a `platformLogTables` table are the five named above (so `actor_user_id` can never be granted); a check that `prune_audit_log`'s owner is the owner of the four tables (`proowner = relowner`).

Relationships: `member` 1:N `audit_event` as actor, `member` 1:N `audit_event` as subject.

**State transitions**: none (entries are written once and deleted only by retention or the closed school purge).

**The viewer's read** (`packages/db/src/audit.ts`, `listAuditEntries(tx, { schoolId, person?, area?, fromAt?, toAt?, cursor?, limit })`): one `UNION ALL` of the five sources projected to (`at`, `at_text`, `source`, `id`, `kind`, `actor_kind`, `actor_member_id`, `subject_member_id`, `case_id`, `from_role`, `to_role`). Each branch filters `school_id`, `created_at` within its retention (`now() - interval '5 years'`, or `'1 year'` for `audit_event`), the date range and the person, orders by its own (`created_at`, `id`) desc and takes `limit + 1` (so each uses its `(school_id, created_at)` index instead of scanning five years); the outer query orders by (`at` desc, `source` desc, `id` desc) and keeps `limit + 1` to know whether another page exists. A branch whose area is filtered out is left out. It runs on the app role inside `withSchool`, so each table's own row level policies apply (the leader sees every case, spec 0004). A second query on the same transaction reads the page's members (names, current role, `anonymised_at`), the page's cases (type, number), and the actors' `role_changed` events after the page's oldest entry, for AC-3.

| Source (`source` code) | Actor | Object shown | Subject for the "Person" filter | Notes |
|---|---|---|---|---|
| `member_event` (`m`) | `actor_member_id` | the person `member_id` | `actor_member_id = p or member_id = p` | `role_changed` shows both roles, `member_invited` the invited role |
| `school_event` (`s`) | `actor_member_id` | the school | `actor_member_id = p` | |
| `case_event` (`c`) | `actor_member_id`, or the system when `actor_kind = 'system'` | the case `case_id` | `actor_member_id = p` | the branch never selects `body` or `reason`; a redacted event shows like any other |
| `platform_event` (`p`) | "Grønt Lys (support)" | the person `member_id`, else the school | `member_id = p` | only rows with this `school_id`; rows with none (such as `admin_created`) never show |
| `audit_event` (`a`) | `actor_member_id` | the person `subject_member_id`, else the school | `actor_member_id = p or subject_member_id = p` | |

**Cursor**: `encodeAuditCursor({ direction: 'older' | 'newer', at, source, id })` with `at` as the database's own text for `created_at` (`to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`), so microseconds survive (a JS `Date` would drop them and repeat or skip rows); "Nyere" reverses the order and the page is flipped back. `member_event` and `school_event` default to the transaction start time, so a long transaction can commit an entry with an earlier time after a page was shown; it then appears on an older page. That is accepted.

`oldestAuditAt(tx, schoolId)` returns `{ changes?, reads? }`: the minimum `created_at` over `member_event`, `school_event` and this school's `platform_event`, and over `audit_event`, filters ignored, for AC-10.

**Core** (`packages/core/src/audit/`, pure, exported as `@gront-lys/core/audit`): `auditEventKinds`, `auditSources`, `auditAreas` and the map from (source, kind) to area; `auditFilterSchema` (Zod: `person` uuid, `area`, `from` and `to` ISO dates, `cursor`; the route drops a value that fails, field by field), `auditRange(filter)` → `Result<{ fromAt?, toAt? }, 'range_reversed'>` as a half open range from `osloMidnight(from)` to `osloMidnight(addDays(to, 1))` (23 and 25 hour days come out right); `encodeAuditCursor` and `decodeAuditCursor`; `roleAt(currentRole, laterRoleChanges, at)`; `auditRetentionYears` (`{ changes: 5, reads: 1 }`) and `nextDeletionDay(oldestAt, years)` = `addDays(addYears(osloDay(oldestAt), years), 1)`; `isRecordedRead(actorMemberId, subjectMemberId)` (false for your own card). New in `packages/core/src/oslo.ts`: `osloMidnight(day)` → the instant Oslo's day starts, and `addYears(day, n)` (29 February becomes 28 February, as Postgres `interval '5 years'` does). `tenancy/retention.ts` (`retainedUntil`, the end of the fifth year for closed schools) is a different rule and is not reused. The permission key is the existing `auditLog.read` (`roles: leaderOnly`).

**Recording the reads** (AC-5, AC-6): `schoolHandler` gains an option `audit?: { kind: AuditEventKind }`. `runSchoolAction` writes the record after the two factor and step up gates and after `can` has allowed the action (so a refusal or an owed gate records nothing), before the handler body, in the same transaction (so a failed read records nothing): `insert into audit_event … on conflict do nothing`, with `actor_member_id` from `scope.memberId`, `session_id` from `resolveSession`, and `subject_member_id` from the handler's existing `target` option when `kind` is `teacher_card_viewed`. It skips the write when `scope.access` is `read_only` (a closed school, AC-5) or when `isRecordedRead` is false. `withSchool` does not change. `openSchool` declares `audit: { kind: 'school_opened' }`, `listAuditLog` declares `audit_log_viewed` but records only on a request with no `cursor`, no filters and no `reads` (the first open, `isFirstOpen`), and `getTeacherCard` declares `teacher_card_viewed` with `target: (d) => d.memberId`. `getMyTeacherCard` and `saveTeacherContact` declare nothing. Every navigation in a school now runs one `insert … on conflict do nothing` (one index probe); a pre-check is not possible, since non leaders cannot read the table.

**API surface** (server functions in `apps/web/src/features/audit/server.ts` and `apps/web/src/features/account/server.ts`)

| Function | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `listAuditLog` | GET | `slug`, `person?`, `area?`, `from?`, `to?`, `reads?`, `cursor?` | `entries[]` (`at`, `actor` {name or kind, role?}, `kind`, `source`, `fromRole?`, `toRole?`, `object` {type, id, label}), `newerCursor?`, `olderCursor?`, `oldestDay?`, `deletesBy?`, `people[]` (id, name) | `.validator(schoolInput(…))` and `.handler(schoolHandler('auditLog.read', …, { hideForbidden: true, audit: { kind: 'audit_log_viewed' } }))`, written literally in the chain for the server function guard test | `not_found` (not the leader), `range_reversed` |
| `openSchool` (changed) | GET | `slug` | as today | adds `audit: { kind: 'school_opened' }` | as today |
| `getTeacherCard` (changed, spec 0013) | GET | `slug`, `memberId` | as today | adds `target: (d) => d.memberId` (if not already set) and `audit: { kind: 'teacher_card_viewed' }` | as today |
| `listMyAccountEvents` | GET | `cursor?` | `events[]` (`at`, `kind`, `reason?`, `ip?`, `browser?`), `olderCursor?` | `.validator(accountInput(…))`, `.handler(accountHandler(…))`, no `requiresTwoFactor`, like the rest of `/konto` | none |

Pages: `/s/$schoolSlug/logg` (new route, search params `person`, `omrade`, `fra`, `til`, `innsyn`, `side` validated with `auditFilterSchema`; a bad param is dropped, never an error page), the "Logg" item in `AppShell` for the leader only, and the "Hendelser på kontoen" section on `/konto` below "Aktive økter".

**Value sourcing**

| Action | Value produced / displayed | Source |
|---|---|---|
| `listAuditLog` | the school | `withSchool` from `slug` (spec 0002) |
| `listAuditLog` | entries | the five tables, per the union above |
| `listAuditLog` | "the last five years" (one for `audit_event`) | `now() - interval '5 years'` or `'1 year'` in the query (the database clock, as the prune uses) |
| `listAuditLog` | actor name | `member.given_name`, `family_name`; anonymised → message "Slettet bruker" |
| `listAuditLog` | actor for support and system | `source = platform_event` → "Grønt Lys (support)"; `case_event.actor_kind = 'system'` → "Grønt Lys (automatisk)" |
| `listAuditLog` | role at the time | `roleAt(member.role, member_event role_changed rows of that actor after the entry)` |
| `listAuditLog` | action words | Paraglide message per (source, kind); for `role_changed` the `from_role` and `to_role` columns; for a sign in failure the reason |
| `listAuditLog` | object | `member_event.member_id`, `platform_event.member_id`, `audit_event.subject_member_id` → person; `case_event.case_id` → `case_file.type`, `number`; `school_event` and platform school kinds → the school |
| `listAuditLog` | person link | the teacher card route when the member's role is `faglig_leder`, `deputy_lead` or `teacher` and not anonymised, else plain text |
| `listAuditLog` | the person list | the school's members not anonymised, ordered as the people page |
| `listAuditLog` | role words | Paraglide messages per `memberRoles` value |
| `listAuditLog` | Oslo days for "Fra" and "Til" | `auditRange` with `osloMidnight` (Europe/Oslo, the product's only zone) |
| `listAuditLog` | `retention.changes`, `retention.reads` (each `oldestDay`, `deletesBy`) | `oldestAuditAt`, then `osloDay` and `nextDeletionDay` with `auditRetentionYears` |
| `openSchool`, `getTeacherCard`, `listAuditLog` | `session_id` of the record | `SignedIn.sessionId` from `resolveSession` in `schoolHandler` (spec 0006) |
| `openSchool`, `getTeacherCard`, `listAuditLog` | `actor_member_id` | `scope.memberId` from `withSchool` |
| `getTeacherCard` | `subject_member_id` | the input's `memberId`, through `target` |
| nightly cleanup | cutoffs | inside `prune_audit_log()`: `now() - interval '5 years'`, and `'1 year'` for `audit_event` |
| `listMyAccountEvents` | rows | `account_event` where `user_id = app_user_id()` (existing policy), ordered by (`at`, `id`) desc |
| `listMyAccountEvents` | browser and OS | `browserLabel(user_agent)` (`packages/core/src/auth/browser.ts`), as "Aktive økter" |

**Key invariants**
- An event is recorded only in the transaction of the change or read it describes; no event exists for a change that rolled back.
- The school log never shows another school's rows, an IP address, a browser, an admin's identity, or any old or new value.
- An `audit_event` row is never updated; it is deleted only by the closed school purge or by retention after one year. The same holds for `member_event`, `school_event` and `platform_event` after five years (no purge for the last).
- Nothing deletes a change younger than five years or a read younger than one: the function takes its cutoffs from the database clock and the triggers refuse a younger row.
- A read is recorded at most once per session for the same kind and subject.

**Security model**: the active faglig leder reads the whole log of their school (tof § 6-6 (1) makes them answerable for the school's training and its records, and the log is how they check who did what). Nobody else reads it in the app; each member sees their own account events on `/konto`. Support actions on a school are shown to that school without naming the admin. Compliance scope is GDPR with the school as controller and Grønt Lys as processor (spec 0002). The basis is the school's legitimate interest in security and accountability (art. 6 (1) f) and the security duty of art. 32; no Norwegian rule requires an audit log, so the five years for changes is a product choice by analogy with tof § 5-5 (4) and § 5-6 (4), justified to the school in the data processing agreement (#35). Reads serve security only, and `school_opened` per session is in practice a record of when each employee worked, so they keep one year (art. 5 (1) e, the log as a likely kontrolltiltak under aml ch. 9; NSM recommends at least a year for security logs), decided by Kasper on 2026-10-21 ([#120](https://github.com/shift-primal/gront-lys-app/issues/120), L2; [#194](https://github.com/shift-primal/gront-lys-app/issues/194)). Data minimisation: the school log stores ids and kinds only; sign ins with IP and browser stay on the account and are cleared after 90 days. The log is for security and inspection, not for watching staff, and the page says so (arbeidsmiljøloven chapter 9 on monitoring measures is not yet in `docs/legal/`; see Follow-up). Audit logs are not optional here: every access control change, every support action and every read of the teacher card is recorded.

**Configuration required**: none.

**Critical test scenarios**
- Happy path (e2e): the leader opens the school, invites a teacher, opens the teacher's card, opens "Logg", turns on "Vis innsyn" and sees "Åpnet skolen", the invite, "Åpnet lærerkortet" and "Åpnet loggen" with their name and "faglig leder"; filters by the teacher and sees only the entries about them; axe passes at 390px and at desktop width; verifies **AC-1**, **AC-4**, **AC-5**, **AC-6**, **AC-14**.
- Sources (integration): one row in each of the five tables plus a `platform_event` of another school and a case event body with text; the leader's page shows five entries, support as "Grønt Lys (support)", no other school, no body text; verifies **AC-2**, **AC-3**.
- Role at the time (unit and integration): a teacher made deputy after an event shows "lærer" on the earlier entry and "faglig medansvarlig" on later ones; verifies **AC-3**.
- Once per session (integration): two `openSchool` calls in one session and two at once record one `school_opened`; a new session records another; a closed school records nothing and opens read only as before; a refused open, an owed two factor setup and a refused card read record none; a teacher (who cannot read `audit_event`) records `school_opened` without error; verifies **AC-5**, **AC-6**.
- Paging and filters (integration): 120 entries page as 50, 50, 20 with stable cursors while new entries arrive; "Til" before "Fra" answers `range_reversed`; Oslo day edges (an entry at 23:30 Oslo time belongs to that day); verifies **AC-1**, **AC-4**.
- Permission (integration and e2e): a teacher, a deputy and office staff get not found on `/s/<slug>/logg`; on the app role a teacher selects zero `audit_event` rows and zero `platform_event` rows, cannot read `actor_user_id` as the leader, and cannot insert an `audit_event` with another member as actor; verifies **AC-7**, **AC-13**.
- Append only and retention (integration): UPDATE and DELETE on `audit_event` fail for app, platform and owner; an owner DELETE with `app.purge = 'retention'` of an eleven month old `audit_event` or a four year old `member_event` fails; `prune_audit_log()` on the platform role deletes a six year old row (inserted by the owner with a backdated `created_at`) from each of the four tables, and a thirteen month old `audit_event`, and keeps a four year old change and an eleven month old read; the app role cannot execute it; `platform_event` still refuses `app.purge = 'on'`; the catalog guard fails on a granted `actor_user_id`; the cleanup job logs the counts; verifies **AC-8**, **AC-9**.
- Next deletion date (unit): oldest change 2026-03-01 10:00 Oslo gives "slettes senest 02.03.2031", the oldest read that day "02.03.2027"; across a daylight saving change; verifies **AC-10**.
- Own events (e2e): a member signs in, fails once, opens `/konto` and sees both with IP; another account's events never appear; verifies **AC-11**.
- Labels (unit): every kind of the six enums has a message and an area; verifies **AC-12**.

## Build plan

Tracer Bullet: a thin real log first (one migration with the whole target schema, so the migration lane is held once), then thicken it source by source and feature by feature. Four milestones, one PR each: tasks 1 and 2 (the only migration), task 3, tasks 4 to 6, task 7.

1. **Thin thread.** The migration (the whole data model above: `audit_event`, its trigger and policies, the trigger changes, the `platform_event` grant and policy, the indexes, `prune_audit_log`, the catalog guard entry). Core `@gront-lys/core/audit` with `auditEventKinds` and the cursor. `schoolHandler`'s `audit` option, written in `runSchoolAction`; `openSchool` records `school_opened`. `listAuditEntries` over `member_event` and `audit_event` only, `listAuditLog`, the `/s/$schoolSlug/logg` page with time, actor, action and paging, and the "Logg" nav item. Integration tests for the once per session rule, the closed school, the policies, the trigger and the catalog guard. Satisfies **AC-1**, **AC-5**, **AC-7**, **AC-8**, **AC-13**.
2. **Every source and the words.** Add `school_event`, `case_event` and `platform_event` to the union; the actor rules, `roleAt`, the object links; the messages for every kind and the AC-12 guard test. Satisfies **AC-2**, **AC-3**, **AC-12**.
3. **Retention.** `pruneAuditLog` in `packages/db`, calling `prune_audit_log()` as the last step of `auth_cleanup` (a failure fails the job and its Crons check in, like the other steps), its four counts added to the job's counts type and log line, and the job test updated; `osloMidnight`, `addYears`, `oldestAuditAt`, `nextDeletionDay` and the sentence on the page. Satisfies **AC-9**, **AC-10**.
4. **Filters.** `auditFilterSchema`, `auditRange`, the person list, the area, the dates, the URL search params, the empty and reversed states, "Nullstill filter". Satisfies **AC-4**.
5. **Sensitive reads.** `audit_log_viewed` on `listAuditLog`, `teacher_card_viewed` on the teacher card read with `isRecordedRead`. Satisfies **AC-6**.
6. **Own account events.** `listMyAccountEvents` and the "Hendelser på kontoen" section on `/konto`. Satisfies **AC-11**, **AC-12** (account kinds).
7. **Prove it.** Playwright and axe over the log (filters, paging, 390px) and the `/konto` section. Satisfies **AC-1**, **AC-4**, **AC-11**, **AC-14**.

## Consequences

**Positive**:
- The log is complete from day one: every people, school, case and support change since those tables existed shows up, with no backfill.
- No write path changes shape, so nothing built earlier can lose an event because of this feature.
- The school can see what the platform did to it, which is the only guard spec 0002 left on a few platform powers.
- The five year and one year limits are enforced twice in the database, so a bug in the job cannot empty the log early.

**Negative / tradeoffs**:
- The viewer is a five way `UNION ALL`; every new event table later must be added to it and to the labels test, or it stays invisible.
- Old and new values are never shown ("changed the role", not "from what to what" except for roles), because the sources deliberately store kinds only.
- `case_event` lives longer than five years, so the log hides older case events rather than deleting them; the case page still shows them.
- The leader cannot see failed sign ins or IP addresses of staff; a suspected account takeover needs the person's own `/konto` or support.
- "Opened the school" is once per session, so it shows that someone worked in the school, not every page they saw. Reads go after a year, so the log cannot answer who opened a teacher card longer ago than that.
- No PDF or CSV export until #33.

**Neutral**:
- `schoolHandler` gains one optional parameter (`audit`); `withSchool` is unchanged.
- Every navigation in a school adds one small insert attempt to the layout's transaction.
- Spec 0002's plan to record "opened the school" on a closed school is dropped: its AC-22 refuses the insert, and the closed school has one possible reader, its last leader.
- The closed school purge (scope Deferred) must delete `audit_event` before `member`, with `app.purge` on.
- `auth_cleanup` grows a fourth step and its log line four counts.

## Follow-up

Open work is tracked in GitHub Issues:
- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145)
- [Personal data access and deletion](https://github.com/shift-primal/gront-lys-app/issues/137)
- [Ideas parked for later](https://github.com/shift-primal/gront-lys-app/issues/162)
- [Build the landing, privacy and terms pages](https://github.com/shift-primal/gront-lys-app/issues/128)
- [A lawyer reads the legal pages once schools pay](https://github.com/shift-primal/gront-lys-app/issues/196)
- Every later feature that adds an event kind or a new sensitive read declares it (`auditEventKinds` or its own table in the union) and gives it words; the AC-12 test enforces the words.
