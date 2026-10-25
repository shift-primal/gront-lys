# 0029. Owner representative and the final export: a way in for the school's owner, a dated copy of everything before the purge, and cases about the faglig leder that the leader cannot see

**Date**: 2026-10-21
**Status**: Proposed

## Summary

Today only the faglig leder can open a closed school, so a school whose leader is gone when it closes is locked until its data is deleted five years later, and nobody can take a copy. This spec gives each school one **owner representative** (eierrepresentant: the person who acts for the owner, usually the daglig leder or styreleder), appointed by Grønt Lys support from `/admin`. While the school runs, the owner representative receives and leads the cases a teacher reports about the faglig leder, which the leader cannot see. Once the school closes, the owner representative and the last faglig leder can read everything (the leader except those cases), download a dated ZIP of all the school's data, and the owner representative can choose to delete it all now instead of waiting five years. It covers issue [#160](https://github.com/shift-primal/gront-lys-app/issues/160), in three milestones.

## Legal basis

From the faglig leder agent (2026-10-21), quoting [docs/legal](../../legal/). Lovdata links follow the pattern in [docs/legal/index.md](../../legal/index.md).

- **The owner** (law): tof § 5-3 (9) "Eieren av trafikkskolen har det overordnede ansvar for skolevirksomheten og skal legge forholdene til rette for opplæringen, herunder medvirke til at faglig leder uhindret kan oppfylle sine plikter." tof § 5-11 (5) makes "Eier av trafikkskole, faglig leder, ..." each owe Statens vegvesen information and documents "uten ugrunnet opphold". The owner is the legal person that holds the approval (§ 5-2 (2), with organisasjonsnummer); a person acts for it. No rule gives the owner a right or duty to read the faglig leder's guidance and control records (§ 6-6 (2) is the leader's own duty). So the owner's way in is a product choice, kept narrow while the school runs.
- **Concerns about the faglig leder** (law): no driving school rule names who receives them. Arbeidsmiljøloven § 2 A-2 (1) lets an employee report internally "til arbeidsgiver eller en representant for arbeidsgiver", and (2) always to a public authority such as Statens vegvesen. § 2 A-6 (1): "Virksomheter som jevnlig sysselsetter minst fem arbeidstakere, plikter å ha rutiner for intern varsling." Judgment: a route that bypasses the leader is needed, and the tool must not make the leader the only recipient. A lawyer should confirm the scope ([#120](https://github.com/shift-primal/gront-lys-app/issues/120) holds the open legal points).
- **After closing** (law): tof § 5-5 (4) and § 5-6 (4) keep the elevfortegnelse and opplæringskort five years "uavhengig av om trafikkskolen ... er avviklet"; the text names no person, so in practice the owner holds it. We hold neither record. § 6-6 (2) sets no period for guidance and control records; our five years stay a product choice (spec [0024](../0024-redaction-retention/index.md)).
- **Return or delete** (law): GDPR art. 28 (3) g: the processor "etter den behandlingsansvarliges valg, sletter eller tilbakeleverer alle personopplysninger". "Alle" means every record we hold for the school, not only PDFs. No format is set; a machine readable copy is the usual benchmark (art. 20's wording, which binds data subject requests, not this). So the export carries JSON plus the archived PDFs, and the owner can choose deletion.
- **Signed printouts** (law): § 5-11 (5) lets Statens vegvesen ask for "datert utskrift undertegnet av faglig leder", with no fallback once the leader is gone. The export is dated and says so; whether the owner may sign instead is for Statens vegvesen ([#119](https://github.com/shift-primal/gront-lys-app/issues/119)).

## Requirements

**User stories**:
- As the owner of a driving school, I want a login of my own in Grønt Lys, so that I can meet my overall responsibility (§ 5-3 (9)) and still reach the school's records when the faglig leder is gone.
- As a teacher, I want to report a concern about the faglig leder to the owner, so that the leader I am reporting does not read it.
- As the owner or the last faglig leder of a closed school, I want a dated copy of all the school's data, so that we can answer Statens vegvesen and keep our records after Grønt Lys deletes them.
- As the owner of a closed school, I want to delete the school's data now, so that the processor keeps nothing we no longer need (art. 28 (3) g).
- As Grønt Lys support, I want to appoint and replace the owner representative, so that the faglig leder never controls who can see complaints about them.

**Acceptance criteria** (the contract):

*Milestone 1: the owner representative*

- **AC-1** (data): `member` gains `owner_rep` (boolean, not null, default false). CHECK `member_owner_rep_live`: `not owner_rep or status in ('invited', 'active')`. Partial unique index `member_one_owner_rep` on (`school_id`) where `owner_rep` (the backstop; the error code comes from a read under the school lock, AC-2). The marker sits beside the role, so any member (faglig leder, deputy, teacher, office) can hold it; a person who does no other work at the school is an `office` member with the marker. `platform_member` gains `owner_rep`. `platformEventKinds` gains `owner_rep_invited`, `owner_rep_set` and `owner_rep_ended` (resend and withdraw reuse `invite_resent` and `invite_withdrawn`). `platformActions` gains `owner.invite`, `owner.resend`, `owner.withdraw`, `owner.end` and `owner.resetTwoFactor`.
- **AC-2** (appoint from `/admin`): the school page gets a section "Eierrepresentant" with the hint "Personen som handler for eieren av skolen (trafikkopplæringsforskriften § 5-3 (9)), ofte daglig leder eller styreleder. Personen mottar saker om faglig leder og kan åpne skolen etter at den er avsluttet." It shows "Ingen", "Invitert <e-post>, utløper <dato>" (or "lenken er utløpt"), or "Aktiv <e-post>", never a name. "Inviter eierrepresentant" takes email (valid, at most 254, lower cased) first. When that email is the account of an `active` member of this school, the form says "<e-post> er allerede med i skolen og blir eierrepresentant." and asks for no names; confirming sets `owner_rep` on that member (`owner_rep_set`, no invite). Otherwise it asks given name and family name (1 to 120 each), always inserts a new `invited` `office` member with `owner_rep` true (an old `no_login` row is never reused), and makes a link exactly as spec 0008 AC-8 and spec 0009 AC-12 do for a leader (template `owner_invite`, or the copy link), recording `owner_rep_invited`. Every write first runs `lockLeaderContext` and reads the school's owner marker under that lock, then refuses with "Registrer databehandleravtalen først" (`dpa_missing`), "Skolen er avsluttet" (`school_closed`), "Skolen har allerede en eierrepresentant" (`owner_rep_taken`, an active one), "Det finnes allerede en invitasjon" (`owner_rep_invite_pending`, an invited one), or "Personen er allerede med i skolen" (the email's member here is `invited`); a `member_one_owner_rep` violation from a race maps to `owner_rep_taken`. The platform policies and the SQL constants behind them (`platformMayTouch`, `member_invite`'s platform branch) gain the owner branch beside the leader one.
- **AC-3** (resend, withdraw, end): "Kopier ny lenke" or "Send ny lenke" and "Trekk tilbake" work on the owner invite as on the leader invite (spec 0008 AC-9; a withdrawn invite leaves the member `no_login` with `owner_rep` false). "Fjern som eierrepresentant" (confirm, step up) sets `owner_rep` false on the active one and records `owner_rep_ended`; the member keeps their role and status, and the leader may then deactivate them as any other member. To replace, you end, then invite or set the new one.
- **AC-4** (accept): the invite page and accept follow spec 0008 AC-10 to AC-13 unchanged: `invited` to `active`, `owner_rep` kept, landing in the school (or the paused page). The invite policies and `member_invite_issue_for_email` admit an `office` member with `owner_rep` true beside the first leader.
- **AC-5** (the leader cannot touch it): on the app role nobody changes `owner_rep` or inserts a member with it true, and the faglig leder changes no column of a member whose `owner_rep` is true. `member_app_guard` enforces it flat: its tuple compare and its accept branch both include `owner_rep`. A handover or stepping down goes through spec [0028](https://github.com/shift-primal/gront-lys-app/pull/183)'s `app_change_leader` (SECURITY DEFINER, runs as the owner, changes only `role`, never `owner_rep`), so the guard never sees it (issue [#158](https://github.com/shift-primal/gront-lys-app/issues/158)); until 0028 ships, a leader who holds the marker cannot hand over, which is fine since no handover screen exists yet. Core refuses first with `owner_rep_protected` ("Eierrepresentanten endres bare av Grønt Lys."), and `offeredActions` on `/s/<slug>/personer` offers no role change, deactivate or reset on that row. Deactivating yourself while you hold the marker (leaving with no successor, #158) is refused the same way.
- **AC-6** (shown in the school): the people page shows "Eier" beside the role of the owner representative ("Kontor · Eier", "Faglig leder · Eier"). The Logg (spec 0016) gets a message and an area for every new platform kind, so its words for every kind test passes. The three owner kinds show as "Grønt Lys (support)": "Inviterte eierrepresentant", "Gjorde <navn> til eierrepresentant", "Fjernet <navn> som eierrepresentant". Milestone 2's `school_exported`, `purge_requested` and `purge_withdrawn` show the acting member (the school member whose `user_id` is the event's `actor_user_id`), not support: "Lastet ned alle data", "Ba om sletting av skolen", "Angret sletting av skolen".
- **AC-7** (open school rights): while the school is open, the marker adds exactly what milestone 3 gives (owner cases) and nothing else; the owner representative otherwise has their role's rights.
- **AC-8** (closed school): `schoolAccess` opens a `closed` school `read_only` for its `active` faglig leder and its `active` owner representative, and `not_found` for everyone else as today. Landing (spec 0002 AC-8) treats it the same. Core gets one notion, `readsAsLeader` on the member actor (the active faglig leder, or the active owner representative when access is `read_only`), and every core read rule that today asks for the faglig leder asks it instead: `can` for every school action that is not `write`, `isCaseLeader`, `inAudience('leader')` and `audienceMatch` in `caseView` (so sections, notes and people show), the inbox's leader flag, and the navigation. The build lists every `role === 'faglig_leder'` read site and changes each. The database backs it with `app_actor_reads_as_leader()` (`STABLE SECURITY DEFINER`, true for the active faglig leder, or for the active owner representative when `app_school_is_closed()`), which replaces `app_actor_is_faglig_leder()` in every SELECT policy, the restrictive ones (`member_event_app_leader_select`, `audit_event_app_leader_select`) included; a shared policy constant used by both SELECT and write policies is split in two, and a `FOR ALL` policy is split into SELECT and the rest. INSERT, UPDATE and DELETE keep the old function. A catalog test fails when a SELECT or `FOR ALL` policy still calls `app_actor_is_faglig_leder()`. In a closed school the owner representative sees every case (AC-21).
- **AC-9** (closing with nobody left): "Avslutt skolen" in `/admin` reads whether the school has an active faglig leder or an active owner representative (a waiting invite does not count: accepting is a write, which a closed school refuses). With neither it shows "Ingen kan åpne skolen etter at den er avsluttet, og ingen kan laste ned dataene. Inviter en eierrepresentant før du avslutter." and closes only after "Avslutt likevel" is ticked (`closeSchool` answers `nobody_can_open` unless `confirmNobody` is true). Support cannot appoint anyone after closing, so "closed with nobody" lasts until the purge, as today.
- **AC-10** (two factor): `twoFactorRequired` (spec 0014 AC-4) also holds for the active owner representative of any school. Support's two factor reset (`resetLeaderTwoFactor`, spec 0014) also takes the active owner representative (`owner.resetTwoFactor`, step up, `platform_event` as for the leader); it touches account tables only, so it works in a closed school. The leader's own reset (spec 0014 AC-11) refuses that row with `account_protected`.

*Milestone 2: the final export, the notices, and deleting early*

- **AC-11** (the page): in a closed school the faglig leder and the owner representative get "Dataene" in the navigation, `/s/<slug>/data`, and a banner on every page: "Skolen ble avsluttet <dato>. Du kan lese og laste ned alt til og med <siste dag>. Natt til <slettedag> slettes alt." The page explains what the export holds and offers "Last ned alle data". In an open or paused school the route is `not_found`.
- **AC-12** (download): `school.export` allows the faglig leder and the owner representative, only in a `closed` school (`not_closed` otherwise); `schoolActions` rules gain `closedOnly` and an `ownerRep` flag for this. "Last ned alle data" first runs `prepareExport` (`schoolHandler('school.export', …, { stepUp: true })`, no side effects) through `withStepUp`, then `fetch`es `POST /s/<slug>/data/eksport` (a server route; POST so a cross site page cannot start it, with Better Auth's `SameSite=Lax` cookie) and saves the response blob as the file. The route resolves the session, runs `runSchoolAction('school.export')` and checks step up is still fresh (spec 0014's 10 minutes), so it never streams on its own authority, and answers JSON errors (`404` for `not_found`, `not_closed`, `forbidden`; `403` `step_up_required`; `429`) that the page shows as toasts. After those checks, and before reading any data, the route takes the export window: one export per school per 5 minutes (`rate_limit` key `export:<school id>`, written in its own short app role transaction outside the closed school's read only one; "En eksport ble nettopp laget. Prøv igjen om noen minutter."). It then reads and builds the ZIP, records `platform_event` `school_exported` (actor user id, school id, member id) in its own platform role transaction, and only then sends the first byte. An aborted download still uses the window. The server function guard test lists the route as checked.
- **AC-13** (what the ZIP holds): `gront-lys-<slug>-<yyyy-mm-dd>.zip` with `les-meg.txt`, `sjekksummer.txt` (one line per other file, `<sha256 hex>  <path>`, the `sha256sum` format), `data/skole.json` (the school row), `data/<table>.json` for each table in `exportTables`, and `pdf/` once [#145](https://github.com/shift-primal/gront-lys-app/issues/145) exists. Each table file is an array of the rows the downloader can read on the app role, with the columns the app role may SELECT (read from `information_schema.column_privileges` at build time, so column grants such as `platform_event`'s are respected) minus `exportOmit` (token hashes and expiries); `date` columns as `YYYY-MM-DD`, `timestamptz` as ISO 8601 UTC with `Z`; all read in one read only transaction so the files agree. Account emails (Better Auth's `user`, where Grønt Lys is controller) are not exported. Redacted text stays removed. `les-meg.txt` (bokmål) names the school, organisation number, closed date, purge date, export time (Europe/Oslo), who exported it (name, and role with ", eierrepresentant" when they hold the marker), one line per file from `exportTableLabels` in core (a test fails when a table has no label), and: "Dette er en datert kopi av skolens data i Grønt Lys. Skolen eier dataene; Grønt Lys er databehandler. Eksporten inneholder det du har tilgang til. Ber Statens vegvesen om en datert og undertegnet utskrift (trafikkopplæringsforskriften § 5-11 (5)), kan dere skrive ut fra disse filene." Only a faglig leder or an owner representative ever exports, and in a closed school both read every row of a visible case (AC-8), so the raw rows hold nothing `caseView` would hide from them; the leader's export leaves out owner cases (AC-21) through RLS, and the owner representative's is complete.
- **AC-14** (archived PDFs): `pdf/` holds only the archived reports the downloader may read, listed inside the same RLS transaction; #145 must store, per archived PDF, what lets RLS decide that (the cases it covers, or that it covers none), and a report that includes an owner case is never readable by the faglig leder.
- **AC-15** (nothing missed): a test fails when a table with `school_id` is in neither `exportTables` nor `exportSkipped` (`globalTablesWithSchoolId` aside), as `purgeOrder`'s test does. `exportSkipped` starts with `member_invite`, `email_delivery` and `rate_limit`, each with a one line reason.
- **AC-16** (the notices): `closeSchool` reads the account emails of the active faglig leder and active owner representative (`platform_member` and `platform_user`) before it sets `closed`, and queues `school_closed` to each (once per person) in the same transaction: "<Skole> er avsluttet i Grønt Lys. Du kan lese og laste ned alle dataene til og med <siste dag>. Etter det slettes alt." with a link to `/s/<slug>/data`. The nightly `retention` task, on the owner connection, queues `school_purge_reminder` to the same people once per school on the first run on or after 60 days before the retention purge day (`retainedUntil(closed_at)` plus one day; a purge request never moves it), unless an `email_delivery` row of that template for that school exists. It queues mail the way the worker already does (`app_queue_send_email`, spec 0009). `EMAIL_TRANSPORT=disabled` skips all three templates, as spec 0009 does.
- **AC-17** (delete now): in a closed school the owner representative alone sees "Slett alt nå" (`school.requestPurge`, owner representative only, `closedOnly`). It asks to type the slug ("Skriv <slug> for å bekrefte", `wrong_slug`) and steps up, then says "Alt slettes natt til <dato>, om 7 dager. Du kan angre til da." and `school.purge_requested_at` is set to `now`. "Angre sletting" clears it, allowed until the job has deleted the school. Both write through `school_request_purge(p_school_id, p_user_id, p_now, p_request boolean)` on the platform connection (`SECURITY DEFINER`, owner owned, EXECUTE to `gront_lys_platform` only; the closed school's own transaction is read only), which locks the school, checks it is `closed` and the user is its active owner representative (`forbidden` otherwise; a second request is `already_requested`), and writes `platform_event` `purge_requested` or `purge_withdrawn` in the same transaction. A request queues `school_purge_requested` to the leader and the owner representative. The banner then reads "Alt slettes natt til <dato>." The faglig leder gets the email and the banner but no veto: deletion is the controller's choice (art. 28 (3) g).
- **AC-18** (the job): `purgeDue(school, now)` in `packages/core/src/tenancy/retention.ts` is true when `isPastRetention(closed_at, now)`, or when `purge_requested_at` is set and `osloDay(now) >= addDays(osloDay(purge_requested_at), 7)`. `purgeClosedSchools` (spec 0024 AC-7) selects closed schools past the retention cutoff or with a request, and runs `purgeDue` in its locked recheck, so a request withdrawn before the run purges nothing. With `RETENTION_MODE` other than `apply` nothing is deleted; production runs `apply` (spec 0024 AC-8).

*Milestone 3: cases about the faglig leder*

- **AC-19** (the audience): `caseAudiences` gains `owner_rep`, "Bare eier og de som er med i saken" (named `owner_rep` so it never clashes with `CaseAudience`'s `owner`, the case owner, in `inAudience` and `audienceMatch`). A type allows it only when its `allowedAudiences` names it (a type with no list allows every audience except `owner_rep`); `deviation` (spec 0018) names it. `case_file_audience_valid` gains it. Spawning a case from an `owner_rep` case (`canSpawn`) is `cannot_spawn`.
- **AC-20** (reporting): "Meld avvik" shows "Gjelder saken faglig leder? Send den til eieren i stedet." when the school has an active owner representative who is not the active faglig leder, and the reporter is neither of them. Ticked, the case gets audience `owner_rep` and the owner representative as owner, and the form says "Saken går til <navn> (eier). Faglig leder ser den ikke. Du kan også alltid melde fra til Statens vegvesen." `canCreate` gets an explicit branch: any creator of the type may pick `owner_rep`, and the owner representative is then the required owner (not `activeLeaderId`). Sent with no such owner representative it answers `no_owner_rep` ("Skolen har ingen eierrepresentant. Meld fra til Statens vegvesen, eller snakk med eieren direkte.").
- **AC-21** (who sees it): `app_case_visible` gains an `owner_rep` branch, checked before the others: such a case is visible to the active owner representative and to members on it as a `case_person`, and never through being its owner (`p_owner`), `faglig_leder`, or a deputy area; in a closed school the owner representative sees every case, and the faglig leder still never sees an `owner_rep` case they are not on. The reporter stays on it as `reporter`. Lists, counts, the inbox (its SQL reads through RLS), readiness, links (`app_decision_linked`), `app_hospitering_counted` and the Logg's `case_event` branch follow, since they read through RLS; `audienceMatch` answers `all` for the owner representative on `owner_rep` cases so list queries include them.
- **AC-22** (who leads it): on an `owner_rep` case `isCaseLeader` is true for the active owner representative and false for the faglig leder and every deputy. `canCase` gets explicit `owner_rep` branches wherever it checks the role directly today: redact (spec 0024 AC-1), `changeAudience` and `changeClass` are for the owner representative there, not the faglig leder. The owner representative also moves steps, cancels, reopens, changes severity, adds people and shares entries. Owner changes on such a case may only name the active owner representative. The faglig leder may be added only as `affected` (spec 0018 AC-5), which shows them the spine and the entries shared with them, as for any affected teacher; any other role for them is `forbidden`. A teacher the owner representative adds as a person sees the case as on any other case. Only the owner representative may change the audience, and only away from `owner_rep` (confirm: "Faglig leder får se saken."); a change to `owner_rep` after create is `forbidden` for everyone.
- **AC-23** (a new owner representative): ending the marker takes the case away from the former owner representative at once (the owner branch does not count on these cases), unless they are on it as a person; the next owner representative sees and leads every `owner_rep` case at once and takes ownership through the owner change.

*All milestones*

- **AC-24**: every new page and dialog meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, 390px), passes axe, and every string is a Paraglide message (the email templates use `packages/email` as spec 0009 does). The role table test (spec 0004 AC-17) gains an owner representative column, open and closed.

## Decision

**Chosen option**: an `owner_rep` marker on `member`, set only by the platform; a closed school readable by the leader and the owner representative; a ZIP streamed on demand from the web app; deleting early by the owner representative with a seven day undo; and a new `owner_rep` case audience on deviations.

Picks: support appoints the owner representative (the leader must not choose who reads complaints about them); while open, the marker gives only the owner cases; the export is JSON plus archived PDFs plus a bokmål read me; the owner representative may delete early; the hidden cases are milestone 3 of this spec. Kasper took all five as recommended on 2026-10-21.

Decided in the spec: the marker sits on any member rather than a fifth role (one account has one member row per school, and owners often also teach or lead); at most one owner representative per school; the export exists only in a closed school (a leaving leader cannot take everything while the school runs, and closing is when the controller needs it); no stored copy (the ZIP is built per request, so no new bucket holds personal data); `fflate` builds the ZIP (pure JavaScript, no dependencies, streaming; runner up `archiver`); one reminder 60 days before the purge; a seven day undo on deleting early; two factor required for the owner representative; the export as a POST fetched by the page, so errors show as toasts.

**Implementation skills**: `tanstack-start` (`.claude/skills/tanstack-start/`) · `tanstack-form` (`.claude/skills/tanstack-form/`) · `neon-postgres` (`.claude/skills/neon-postgres/`) · `react-email` (`.claude/skills/react-email/`) · `two-factor-authentication-best-practices` (`.claude/skills/two-factor-authentication-best-practices/`)

## Rationale

Reasoning, options and the legal notes: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration per milestone that needs one; no new table):

| Change | Milestone | Detail |
|---|---|---|
| `member.owner_rep` | 1 | boolean, not null, default false; CHECK `member_owner_rep_live`; unique `member_one_owner_rep` (`school_id`) where `owner_rep` |
| `platform_member` | 1 | adds `owner_rep` |
| platform grants and policies on `member`, `member_invite` | 1 | UPDATE (`owner_rep`); `member_platform_insert` and `_update` admit an `office` member with `owner_rep` in `no_login` or `invited` in a school with an agreement that is not closed, and setting or clearing `owner_rep` on any member of such a school; the leader branches stay |
| `member_app_guard` | 1 | `owner_rep` in the tuple compare and the accept branch; refuses an app role INSERT with `owner_rep` true, any app role change of `owner_rep`, and any change by the leader to an `owner_rep` row (handovers run through spec 0028's `app_change_leader`, outside the guard) |
| `app_actor_reads_as_leader()` | 1 | new definer function; swapped into every SELECT policy (and the SELECT half of every split `FOR ALL` policy) that called `app_actor_is_faglig_leder()` |
| `app_case_visible` | 1, 3 | closed school branch for the owner representative (1); `owner_rep` audience branch, checked first (3) |
| `platform_event.kind` | 1, 2 | `owner_rep_invited`, `owner_rep_set`, `owner_rep_ended`, `owner_two_factor_reset` (1); `school_exported`, `purge_requested`, `purge_withdrawn` (2) |
| `email_delivery.template` | 1, 2 | `owner_invite` (1); `school_closed`, `school_purge_reminder`, `school_purge_requested` (2) |
| `school.purge_requested_at` | 2 | timestamptz, null; CHECK `school_purge_request_closed`: null unless `status = 'closed'`; written only by `school_request_purge` |
| `case_file_audience_valid` | 3 | adds `owner_rep` |

**State transitions**:
- Owner marker: none → invited (platform invite) → active (accept); none → active (platform sets it on an active member); invited → none (withdraw); active → none (platform ends it). Never set by the app role.
- Closed school: closed → purge requested (owner representative) → closed (undo, any time before the job deletes it) or deleted (first nightly run on or after seven Oslo days); closed → deleted (nightly job after `retainedUntil(closed_at)`).

**API surface**:

| Function | Pair | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `checkOwnerRepEmail` | platform | `schoolId`, `email` | `{ existingMember: boolean }` | `system_admin` | `school_closed` |
| `inviteOwnerRep` | platform | `schoolId`, `email`, `givenName?`, `familyName?` (required for a new person), `send` | `{ link? }` or `{ set: true }` | `system_admin` | `dpa_missing`, `school_closed`, `owner_rep_taken`, `owner_rep_invite_pending`, `already_member` |
| `resendOwnerRepInvite`, `withdrawOwnerRepInvite` | platform | `schoolId`, `memberId` | as the leader pair | `system_admin` | `not_found`, `school_closed` |
| `endOwnerRep` | platform, step up | `schoolId`, `memberId` | `{ ok }` | `system_admin` | `not_found` |
| `resetOwnerRepTwoFactor` | platform, step up | `schoolId`, `memberId` | `{ ok }` | `system_admin` | `not_found` |
| `closeSchool` (changed) | platform, step up | adds `confirmNobody?: boolean` | as today | `system_admin` | adds `nobody_can_open` |
| `prepareExport` | school `school.export`, step up | `slug` | `{ ok }` | leader or owner representative, closed school | `not_closed`, `forbidden`, `step_up_required` |
| `POST /s/<slug>/data/eksport` | server route via `runSchoolAction` | session cookie | the ZIP stream | as `prepareExport`, step up fresh | JSON: 404 (`not_found`, `not_closed`, `forbidden`), 403 `step_up_required`, 429 `rate_limited` |
| `requestPurge`, `withdrawPurge` | school `school.requestPurge` (read check, step up) then platform `school_request_purge` | `slug`, `confirmSlug` (request only) | `{ purgeOn }` | owner representative, closed school | `forbidden`, `wrong_slug`, `not_closed`, `already_requested` |
| `reportDeviation` (changed) | school `case.create` | adds `toOwnerRep?: boolean` | as today | as today | adds `no_owner_rep` |
| `reportOptions` (changed) | school `case.create` | as today | adds `ownerRep?: { name }` | as today | as today |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| `checkOwnerRepEmail`, `inviteOwnerRep` | whether the email is an active member here | `platform_user.email` joined to `platform_member` (`user_id`, `status`) |
| `inviteOwnerRep` | which error code | `platform_member` (`owner_rep`, `status`) read after `lockLeaderContext` |
| `closeSchool` | "nobody can open" | `school_has_active_faglig_leder(school_id)` and `platform_member` (`owner_rep`, `status = 'active'`) |
| `closeSchool` | notice recipients | `platform_user.email` of those two members, read before `status` changes |
| banner, page | closed date, last readable day, purge day | `school.closed_at`; `retainedUntil(closed_at)`; its next day; or, with a request, `addDays(osloDay(purge_requested_at), 7)` (`purgeDay` in core) |
| `les-meg.txt` | school name, org number | `school.display_name`, `org_number` |
| `les-meg.txt` | who exported, role | the actor's `member` row from `withSchool` (`given_name`, `family_name`, `role`, `owner_rep`) |
| `les-meg.txt` | one line per file | `exportTableLabels` in core |
| `les-meg.txt` | export time | `now` taken once at the edge, formatted Europe/Oslo |
| table files | columns | `information_schema.column_privileges` for `gront_lys_app`, minus `exportOmit` |
| ZIP file name | date | `osloDay(now)` |
| `school_purge_reminder` | when to send | `retainedUntil(closed_at)` plus one day, minus 60 days, compared with `osloDay(now)` in the task; dedupe on `email_delivery` (`template`, `school_id`) |
| retention notices | who receives | `user.email` of the school's active faglig leder and active owner representative, read on the owner connection |
| `reportOptions` | owner representative's name | `member.given_name`, `family_name` where `owner_rep` and `status = 'active'` |
| `school_request_purge` | the time | `p_now` from the edge, never `now()` in SQL |
| Logg | actor of a member written platform event | the school member whose `user_id` is `platform_event.actor_user_id` |

**Key invariants**:
- At most one owner representative per school, and only an `invited` or `active` member holds the marker.
- Only the platform sets or clears `owner_rep`; the faglig leder never changes the owner representative's member row.
- The faglig leder never sees an `owner_rep` case beyond what is shared with them as `affected`, in an open or a closed school, unless the owner representative changes its audience; no case spawns from one.
- A former owner representative loses an `owner_rep` case when the marker ends, unless they are on it as a person.
- A closed school is never written by the app role inside its own read only transaction; the rate limit uses its own short transaction, and the purge request goes through one definer function that checks the actor itself.
- The export runs only on the downloader's own rights (app role, RLS, `withSchool` read only); it never uses the owner or platform connection to read school data.
- Every export, purge request and undo leaves a `platform_event` that outlives the purge.
- No copy of an export is stored anywhere by Grønt Lys.

**Security model**:
- Owner representative in an open school: their role's rights plus `owner_rep` cases, with two factor required. In a closed school: every read the faglig leder has (`readsAsLeader`), plus every case, plus export and deleting early.
- Faglig leder in a closed school: as today, plus export; never `owner_rep` cases beyond what is shared with them.
- Platform (support): appoints and ends the marker by email and ids only, resets the owner representative's two factor, never reads a name or a case; cannot export or delete a school's data.
- Compliance: art. 28 (3) g (return or delete), art. 32 (two factor, step up and a rate limit on a bulk export of personal data, health data included), aml § 2 A-2 (a route around the leader). The processing agreement (`/databehandleravtale`, spec 0027 AC-4, whose "deletion at the end" says only the last leader can read a closed school) and `docs/privacy/records-of-processing.md` must name the export, deleting early and the owner representative.

**Configuration required**: none. The export uses the existing database roles, step up and `rate_limit`; the emails use spec 0009's setup.

**Critical test scenarios**:
- Happy path: support invites an owner representative, they accept and set up two factor, support closes the school, both get `school_closed`, the owner representative downloads the ZIP and every file's checksum matches `sjekksummer.txt`, verifies **AC-2**, **AC-4**, **AC-10**, **AC-12**, **AC-13**, **AC-16**
- Closed school with no leader: the owner representative opens it read only, reads a teacher card and a case's sections and notes; a teacher of that school gets `not_found`, verifies **AC-8**
- Delete now: a request, an undo on day 3 and the job on day 8 purges nothing; a second request and the run on the seventh Oslo day after it purges; the 60 day reminder still follows the retention date, verifies **AC-16**, **AC-17**, **AC-18**
- Hidden case: a teacher reports to the owner representative; the faglig leder's list, inbox count, Logg, readiness, a direct id and their export all show nothing; added as `affected`, they see only the shared entries; the old owner representative loses it when the marker ends, verifies **AC-13**, **AC-21**, **AC-22**, **AC-23**
- Auth: the faglig leder trying to deactivate the owner representative gets `owner_rep_protected` from core and from `member_app_guard` on a raw update, and a raw INSERT with `owner_rep` true fails; a teacher calling `prepareExport` gets `forbidden`; a stale step up on the export route gets 403 and a second export inside 5 minutes gets 429, verifies **AC-5**, **AC-12**
- Concurrency: two simultaneous owner invites for one school: one wins, the other gets `owner_rep_invite_pending` from the read under the lock, or `owner_rep_taken` from `member_one_owner_rep`, verifies **AC-2**

## Build plan

Tracer Bullet per milestone; one draft PR per milestone, each with its own migration. Milestone 1 builds after spec 0028's build (both touch the leader rules in `member`).

**Milestone 1: the owner representative**
1. Core: `ownerRep` and `readsAsLeader` on the member actor and `schoolAccess`; every faglig leder read site switched to `readsAsLeader` (listed in the PR); the `closedOnly` and `ownerRep` rule fields; `owner_rep_protected` in the member rules; `canInviteOwnerRep`; `twoFactorRequired` for the owner representative; the new platform kinds and actions, satisfies **AC-1**, **AC-5**, **AC-7**, **AC-8**, **AC-10**
2. Migration: `member.owner_rep` and its checks, `platform_member`, platform grants, policies and their SQL constants, `member_app_guard`, `app_actor_reads_as_leader()` with the split policies, the closed school branch of `app_case_visible`, `owner_invite`; catalog test for SELECT and `FOR ALL` policies, satisfies **AC-1**, **AC-2**, **AC-4**, **AC-5**, **AC-8**
3. Db and admin: `checkOwnerRepEmail`, `upsertOwnerRepInvite`, `setOwnerRep`, `endOwnerRep`, `resetOwnerRepTwoFactor`, the admin section, the `owner_invite` template, `closeSchool`'s `nobody_can_open`, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-9**, **AC-10**
4. Web in the school: the "Eier" badge, offered actions, landing, the closed school navigation, the Logg labels, satisfies **AC-5**, **AC-6**, **AC-8**
5. Tests: integration tests for the policies and guard, the role table column, e2e for invite, accept and the closed school open; axe, satisfies **AC-8**, **AC-24**

**Milestone 2: export, notices, deleting early**
6. Core: `purgeDay`, `purgeDue`, the `school.export` and `school.requestPurge` keys, `exportTables`, `exportSkipped`, `exportOmit`, `exportTableLabels` and the read me text builder (pure, from rows and `now`), satisfies **AC-13**, **AC-15**, **AC-18**
7. Migration: `school.purge_requested_at`, `school_request_purge`, the new platform kinds and templates, satisfies **AC-17**
8. Web: `/s/<slug>/data`, the banner, `prepareExport`, the POST route with `fflate` (columns from `column_privileges`), the rate limit in its own transaction, the `school_exported` event after the build, the guard test entry, the Logg words, satisfies **AC-6**, **AC-11**, **AC-12**, **AC-13**, **AC-14**
9. Notices and the job: `school_closed` from `closeSchool`, `school_purge_reminder` and `purgeDue` in `retention`, `school_purge_requested`, satisfies **AC-16**, **AC-17**, **AC-18**
10. Tests and docs: the table coverage and label tests, a retention integration test for request and undo, e2e for download and delete now; update `docs/privacy/records-of-processing.md`, the "deletion at the end" text of `/databehandleravtale` (spec 0027), and the [backups runbook](../../runbooks/backups.md) note that a purged school stays in backups up to 35 days, satisfies **AC-15**, **AC-24**

**Milestone 3: cases about the faglig leder**
11. Core: `owner_rep` in `caseAudiences`, the `allowedAudiences` default, `cannot_spawn`, the explicit `owner_rep` branches in `canCreate` and `canCase` (redact, `changeAudience`, `changeClass`, owner and person changes), `isCaseLeader`, `audienceMatch`, `deviation`'s list, satisfies **AC-19**, **AC-20**, **AC-22**, **AC-23**
12. Migration: `case_file_audience_valid`, the `owner_rep` branch of `app_case_visible`, satisfies **AC-19**, **AC-21**, **AC-23**
13. Web: the "Meld avvik" option, `reportOptions.ownerRep`, `no_owner_rep`, the audience change confirm, satisfies **AC-20**, **AC-22**
14. Tests: the role table test gains `owner_rep` cases; integration tests for every list, count and function the leader reads; e2e and axe, satisfies **AC-21**, **AC-24**

## Consequences

**Positive**:
- A school is never locked away from its owner, and the art. 28 (3) g choice is real: return (the export) or delete (now, or after five years).
- Teachers get a reporting route that bypasses the leader inside the tool, as aml § 2 A-2 expects.
- The export reuses the app role and RLS, so it can never hold more than the downloader may read.

**Negative / tradeoffs**:
- Every SELECT policy and core read rule that names the leader changes; a missed one leaves the owner representative partly blind in a closed school (the catalog test and the role table test catch most).
- "The faglig leder sees every case" (spec 0004) stops being true; any later read path that bypasses RLS, and any future archived report (#145), must respect `owner_rep`.
- Raw table JSON needs a technical reader; people read the closed school in the app for five years instead.
- The leader can notice a gap in case numbers where an `owner_rep` case sits (spec 0004's known limit).
- A school closed with nobody left stays unreachable until the purge; the close warning is the only guard.

**Neutral**:
- Three migrations, one per milestone, each taking the migration slot in turn (no cross PR conflicts).
- Spec 0024's purge rule widens to `purgeDue`; spec 0002 AC-18, spec 0004 AC-3 and AC-7, and spec 0014 AC-4 are amended by this spec.

## Follow-up

Open work is tracked in GitHub Issues:
- [Before the first school closes](https://github.com/shift-primal/gront-lys-app/issues/160) (this spec)
- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145) (the `pdf/` folder, and AC-14's rule on what each PDF covers)
- [A lawyer reads the legal pages once schools pay](https://github.com/shift-primal/gront-lys-app/issues/196) (aml § 2 A scope, who holds records after closing)
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119) (may the owner sign a § 5-11 (5) printout)
- [Faglig leder handover and leaving](https://github.com/shift-primal/gront-lys-app/issues/158) (handover and leaving with the marker, AC-5)
