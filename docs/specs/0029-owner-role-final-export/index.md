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

- **AC-1** (data): `member` gains `owner_rep` (boolean, not null, default false). CHECK `member_owner_rep_live`: `not owner_rep or status in ('invited', 'active')`. Partial unique index `member_one_owner_rep` on (`school_id`) where `owner_rep`. The marker sits beside the role, so any member (faglig leder, deputy, teacher, office) can hold it; a person who does no other work at the school is an `office` member with the marker. `platform_member` gains `owner_rep`. `platformEventKinds` gains `owner_rep_invited`, `owner_rep_set` and `owner_rep_ended` (resend and withdraw reuse `invite_resent` and `invite_withdrawn`). `platformActions` gains `owner.invite`, `owner.resend`, `owner.withdraw` and `owner.end`.
- **AC-2** (appoint from `/admin`): the school page gets a section "Eierrepresentant" with the hint "Personen som handler for eieren av skolen (trafikkopplæringsforskriften § 5-3 (9)), ofte daglig leder eller styreleder. Personen mottar saker om faglig leder og kan åpne skolen etter at den er avsluttet." It shows "Ingen", "Invitert <e-post>, utløper <dato>" (or "lenken er utløpt"), or "Aktiv <e-post>", never a name. "Inviter eierrepresentant" takes given name, family name (1 to 120 each) and email (valid, at most 254, lower cased). When that email is the account of an `active` member of this school, the form says "<e-post> er allerede med i skolen og blir eierrepresentant." and confirming sets `owner_rep` on that member (`owner_rep_set`, no invite). Otherwise it inserts an `invited` `office` member with `owner_rep` true and a link exactly as spec 0008 AC-8 and spec 0009 AC-12 do for a leader (template `owner_invite`, or the copy link), recording `owner_rep_invited`. Refused with "Registrer databehandleravtalen først" (`dpa_missing`), "Skolen er avsluttet" (`school_closed`), "Skolen har allerede en eierrepresentant" (`owner_rep_taken`), "Det finnes allerede en invitasjon" (`owner_rep_invite_pending`), or "Personen er allerede med i skolen" (an email whose member here is not `active` and not a reusable `no_login` row).
- **AC-3** (resend, withdraw, end): "Kopier ny lenke" or "Send ny lenke" and "Trekk tilbake" work on the owner invite as on the leader invite (spec 0008 AC-9; a withdrawn invite leaves the member `no_login` with `owner_rep` false). "Fjern som eierrepresentant" (confirm, step up) sets `owner_rep` false on the active one and records `owner_rep_ended`; the member keeps their role and status, and the leader may then deactivate them as any other member. To replace, you end, then invite or set the new one.
- **AC-4** (accept): the invite page and accept follow spec 0008 AC-10 to AC-13 unchanged: `invited` to `active`, `owner_rep` kept, landing in the school (or the paused page). The invite policies and `member_invite_issue_for_email` admit an `office` member with `owner_rep` true beside the first leader.
- **AC-5** (the leader cannot touch it): on the app role nobody changes `owner_rep`, and the faglig leder changes no column of a member whose `owner_rep` is true. `member_app_guard` enforces it flat, with no exception: a handover or stepping down goes through spec 0028's `app_change_leader` (SECURITY DEFINER, runs as the owner, changes only `role`, never `owner_rep`), so the guard never sees it (issue [#158](https://github.com/shift-primal/gront-lys-app/issues/158)). The invitee's own accept stays allowed as today; core refuses first with `owner_rep_protected` ("Eierrepresentanten endres bare av Grønt Lys."), and `offeredActions` on `/s/<slug>/personer` offers no role change, deactivate or reset on that row. Deactivating yourself while you hold the marker (leaving with no successor, #158) is refused the same way.
- **AC-6** (shown in the school): the people page shows "Eier" beside the role of the owner representative ("Kontor · Eier", "Faglig leder · Eier"). The Logg (spec 0016) shows the three new platform kinds as "Grønt Lys (support)": "Inviterte eierrepresentant", "Gjorde <navn> til eierrepresentant", "Fjernet <navn> som eierrepresentant".
- **AC-7** (open school rights): while the school is open, the marker adds exactly what milestone 3 gives (owner cases) and nothing else; the owner representative otherwise has their role's rights.
- **AC-8** (closed school): `schoolAccess` opens a `closed` school `read_only` for its `active` faglig leder and its `active` owner representative, and `not_found` for everyone else as today. Landing (spec 0002 AC-8) treats it the same. In a closed school `can` lets the owner representative through every school action that is not `write` and that the faglig leder passes, and they see every case (AC-21). The database backs it with `app_actor_reads_as_leader()` (`STABLE SECURITY DEFINER`, true for the active faglig leder, or for the active owner representative when `app_school_is_closed()`), which replaces `app_actor_is_faglig_leder()` in every SELECT policy; INSERT, UPDATE and DELETE policies keep the old function. A catalog test fails when a SELECT policy still calls `app_actor_is_faglig_leder()`.
- **AC-9** (closing with nobody left): "Avslutt skolen" in `/admin` reads whether the school has an active faglig leder or an active owner representative. With neither it shows "Ingen kan åpne skolen etter at den er avsluttet, og ingen kan laste ned dataene. Inviter en eierrepresentant før du avslutter." and closes only after "Avslutt likevel" is ticked (`closeSchool` answers `nobody_can_open` unless `confirmNobody` is true).

*Milestone 2: the final export, the notices, and deleting early*

- **AC-10** (the page): in a closed school the faglig leder and the owner representative get "Dataene" in the navigation, `/s/<slug>/data`, and a banner on every page: "Skolen ble avsluttet <dato>. Du kan lese og laste ned alt til og med <siste dag>. Natt til <slettedag> slettes alt." The page explains what the export holds and offers "Last ned alle data". In an open or paused school the route is `not_found`.
- **AC-11** (download): "Last ned alle data" runs `prepareExport` (`schoolHandler('school.export', …, { stepUp: true })`), then the browser fetches `GET /s/<slug>/data/eksport.zip`, a server route that resolves the session, runs `runSchoolAction('school.export')` and checks step up is still fresh (spec 0014's 10 minutes), so it never streams on its own authority. `school.export` allows the faglig leder and the owner representative, only when the school is `closed` (`not_closed` otherwise). One export per school per 5 minutes (`rate_limit` key `export:<school id>`; "En eksport ble nettopp laget. Prøv igjen om noen minutter."). Before the first byte it records `platform_event` `school_exported` (actor user id, school id, member id) in its own platform role transaction. The server function guard test lists the route as checked.
- **AC-12** (what the ZIP holds): `gront-lys-<slug>-<yyyy-mm-dd>.zip` with `les-meg.txt`, `sjekksummer.txt` (SHA-256 of every other file), `data/<table>.json` for each table in `exportTables`, and `pdf/` with every archived report from [#145](https://github.com/shift-primal/gront-lys-app/issues/145), byte for byte, once #145 exists. Each JSON file is an array of the rows the downloader can read on the app role, every column except those in `exportOmit` (token hashes and expiries), dates as ISO 8601, read in one read only transaction so the files agree. Redacted text stays removed. `les-meg.txt` (bokmål) names the school, organisation number, closed date, purge date, export time (Europe/Oslo), who exported it (name and role), one line per file saying what it holds, and: "Dette er en datert kopi av skolens data i Grønt Lys. Skolen eier dataene; Grønt Lys er databehandler. Eksporten inneholder det du har tilgang til. Ber Statens vegvesen om en datert og undertegnet utskrift (trafikkopplæringsforskriften § 5-11 (5)), kan dere skrive ut fra disse filene." The leader's export leaves out owner cases (AC-21); the owner representative's is complete.
- **AC-13** (nothing missed): a test fails when a table with `school_id` is in neither `exportTables` nor `exportSkipped` (`globalTablesWithSchoolId` aside), as `purgeOrder`'s test does. `exportSkipped` starts with `member_invite`, `email_delivery` and `rate_limit`, each with a one line reason.
- **AC-14** (the notices): closing a school queues `school_closed` to the account email of its active faglig leder and active owner representative (once per person): "<Skole> er avsluttet i Grønt Lys. Du kan lese og laste ned alle dataene til og med <siste dag>. Etter det slettes alt." with a link to `/s/<slug>/data`. The nightly `retention` task queues `school_purge_reminder` to the same people once per school, on the first run 60 days or less before the purge day, unless an `email_delivery` row of that template for that school exists. `EMAIL_TRANSPORT=disabled` skips both, as spec 0009 does.
- **AC-15** (delete now): in a closed school the owner representative alone sees "Slett alt nå". It asks to type the slug ("Skriv <slug> for å bekrefte") and steps up, then says "Alt slettes natt til <dato>, om 7 dager. Du kan angre til da." and `school.purge_requested_at` is set to `now`. "Angre sletting" clears it. Both write through `school_request_purge(p_school_id, p_user_id, p_now, p_request boolean)` on the platform connection (`SECURITY DEFINER`, owner owned, EXECUTE to `gront_lys_platform` only), which locks the school, checks it is `closed` and the user is its active owner representative (`forbidden` otherwise), and writes `platform_event` `purge_requested` or `purge_withdrawn` in the same transaction. A request queues `school_purge_requested` to the leader and the owner representative. The banner then reads "Alt slettes natt til <dato>."
- **AC-16** (the job): `purgeDue(school, now)` in `packages/core/src/tenancy/retention.ts` is true when `isPastRetention(closed_at, now)`, or when `purge_requested_at` is set and seven Oslo days have passed since it. `purgeClosedSchools` (spec 0024 AC-7) uses it in its query and its locked recheck, so a request withdrawn before the run purges nothing.

*Milestone 3: cases about the faglig leder*

- **AC-17** (the audience): `caseAudiences` gains `owner`, "Bare eier og den som melder". A type allows it only when its `allowedAudiences` names it (a type with no list allows every audience except `owner`); `deviation` (spec 0018) names it. `case_file_audience_valid` gains it.
- **AC-18** (reporting): "Meld avvik" shows "Gjelder saken faglig leder? Send den til eieren i stedet." when the school has an active owner representative who is not the active faglig leder, and the reporter is neither of them. Ticked, the case gets audience `owner` and the owner representative as owner, and the form says "Saken går til <navn> (eier). Faglig leder ser den ikke. Du kan også alltid melde fra til Statens vegvesen." Sent with no such owner representative it answers `no_owner_rep` ("Skolen har ingen eierrepresentant. Meld fra til Statens vegvesen, eller snakk med eieren direkte.").
- **AC-19** (who sees it): `app_case_visible` gains an `owner` branch: such a case is visible to the active owner representative, its owner, and members on it as a `case_person`, and never through being `faglig_leder` or a deputy area. Lists, counts, the inbox, readiness, links (`app_decision_linked`) and the Logg's `case_event` branch follow, since they read through RLS.
- **AC-20** (who leads it): on an `owner` case `isCaseLeader` is true for the active owner representative and false for the faglig leder and every deputy, so the owner representative moves steps, cancels, reopens, changes severity, owner and class, adds people, shares entries and redacts (spec 0004 AC-7, spec 0024 AC-1). Only the owner representative may change its audience, and only away from `owner` (confirm: "Faglig leder får se saken."); a change to `owner` after create is `forbidden` for everyone.
- **AC-21** (closed school): in a closed school the owner representative sees every case; the faglig leder still never sees an `owner` case.
- **AC-22** (a new owner representative): ending the marker leaves `owner` cases with their owner; the next owner representative sees and leads them at once and may take ownership through the existing owner change.

*All milestones*

- **AC-23**: every new page and dialog meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, 390px), passes axe, and every string is a Paraglide message (the email templates use `packages/email` as spec 0009 does).

## Decision

**Chosen option**: an `owner_rep` marker on `member`, set only by the platform; a closed school readable by the leader and the owner representative; a ZIP streamed on demand from the web app; deleting early by the owner representative with a seven day undo; and a new `owner` case audience on deviations.

Picks: support appoints the owner representative (the leader must not choose who reads complaints about them); while open, the marker gives only the owner cases; the export is JSON plus archived PDFs plus a bokmål read me; the owner representative may delete early; the hidden cases are milestone 3 of this spec. These are the recommended answers put to Kasper on 2026-10-21; his replies amend this spec before it is approved.

Decided in the spec: the marker sits on any member rather than a fifth role (one account has one member row per school, and owners often also teach or lead); at most one owner representative per school; the export exists only in a closed school (a leaving leader cannot take everything while the school runs, and closing is when the controller needs it); no stored copy (the ZIP is built per request, so no new bucket holds personal data); `fflate` builds the ZIP (pure JavaScript, no dependencies, streaming; runner up `archiver`); one reminder 60 days before the purge; a seven day undo on deleting early.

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
| `member_app_guard` | 1 | refuses any app role change of `owner_rep`, and any change by the leader to an `owner_rep` row (handovers run through spec 0028's `app_change_leader`, outside the guard) |
| `app_actor_reads_as_leader()` | 1 | new definer function; swapped into every SELECT policy that called `app_actor_is_faglig_leder()` |
| `app_case_visible` | 1, 3 | closed school branch for the owner representative (1); `owner` audience branch (3) |
| `platform_event.kind` | 1, 2 | `owner_rep_invited`, `owner_rep_set`, `owner_rep_ended` (1); `school_exported`, `purge_requested`, `purge_withdrawn` (2) |
| `email_delivery.template` | 1, 2 | `owner_invite` (1); `school_closed`, `school_purge_reminder`, `school_purge_requested` (2) |
| `school.purge_requested_at` | 2 | timestamptz, null; CHECK `school_purge_request_closed`: null unless `status = 'closed'`; written only by `school_request_purge` |
| `case_file_audience_valid` | 3 | adds `owner` |

**State transitions**:
- Owner marker: none → invited (platform invite) → active (accept); none → active (platform sets it on an active member); invited → none (withdraw); active → none (platform ends it). Never set by the app role.
- Closed school: closed → purge requested (owner representative) → closed (undo) or deleted (nightly job after seven days); closed → deleted (nightly job after `retainedUntil(closed_at)`).

**API surface**:

| Function | Pair | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `inviteOwnerRep` | platform | `schoolId`, `givenName`, `familyName`, `email`, `send` | `{ link? }` or `{ set: true }` | `system_admin` | `dpa_missing`, `school_closed`, `owner_rep_taken`, `owner_rep_invite_pending`, `already_member` |
| `resendOwnerRepInvite`, `withdrawOwnerRepInvite` | platform | `schoolId`, `memberId` | as the leader pair | `system_admin` | `not_found`, `school_closed` |
| `endOwnerRep` | platform, step up | `schoolId`, `memberId` | `{ ok }` | `system_admin` | `not_found` |
| `closeSchool` (changed) | platform, step up | adds `confirmNobody?: boolean` | as today | `system_admin` | adds `nobody_can_open` |
| `prepareExport` | school `school.export`, step up | `slug` | `{ ok }` | leader or owner representative, closed school | `not_closed`, `forbidden`, `step_up_required`, `rate_limited` |
| `GET /s/<slug>/data/eksport.zip` | server route via `runSchoolAction` | session cookie | the ZIP stream | as `prepareExport`, step up fresh | 404 (`not_found`, `not_closed`, `forbidden`), 403 `step_up_required`, 429 |
| `requestPurge`, `withdrawPurge` | school `school.requestPurge` (read check) then platform `school_request_purge`, step up | `slug`, `confirmSlug` (request only) | `{ purgeOn }` | owner representative, closed school | `forbidden`, `wrong_slug`, `not_closed`, `already_requested` |
| `reportDeviation` (changed) | school `case.create` | adds `toOwner?: boolean` | as today | as today | adds `no_owner_rep` |
| `reportOptions` (changed) | school `case.create` | as today | adds `ownerRep?: { name }` | as today | as today |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| `inviteOwnerRep` | whether the email is an active member here | `platform_user.email` joined to `platform_member` (`user_id`, `status`) |
| `closeSchool` | "nobody can open" | `school_has_active_faglig_leder(school_id)` and `platform_member` (`owner_rep`, `status = 'active'`) |
| banner, page | closed date, last readable day, purge day | `school.closed_at`; `retainedUntil(closed_at)`; its next day; or `purge_requested_at` plus seven Oslo days (`purgeDay` in core) |
| `les-meg.txt` | school name, org number | `school.display_name`, `org_number` |
| `les-meg.txt` | who exported, role | the actor's `member` row from `withSchool` (`given_name`, `family_name`, `role`, `owner_rep`) |
| `les-meg.txt` | export time | `now` taken once at the edge, formatted Europe/Oslo |
| ZIP file name | date | `osloDay(now)` |
| `school_purge_reminder` | when to send | `purgeDay` minus 60 days compared with `osloDay(now)` in the task; dedupe on `email_delivery` (`template`, `school_id`) |
| notices | who receives | the account email (`user.email`) of the school's active faglig leder and active owner representative, read on the owner connection |
| `reportOptions` | owner representative's name | `member.given_name`, `family_name` where `owner_rep` and `status = 'active'` |
| `school_request_purge` | the time | `p_now` from the edge, never `now()` in SQL |

**Key invariants**:
- At most one owner representative per school, and only an `invited` or `active` member holds the marker.
- Only the platform sets or clears `owner_rep`; the faglig leder never changes the owner representative's member row.
- The faglig leder never sees an `owner` case, in an open or a closed school, unless the owner representative changes its audience.
- A closed school is never written by the app role; the purge request goes through one definer function that checks the actor itself.
- The export runs only on the downloader's own rights (app role, RLS, `withSchool` read only); it never uses the owner or platform connection to read school data.
- Every export, purge request and undo leaves a `platform_event` that outlives the purge.
- No copy of an export is stored anywhere by Grønt Lys.

**Security model**:
- Owner representative in an open school: their role's rights plus owner cases. In a closed school: every read the faglig leder has, plus every case, plus export and deleting early.
- Faglig leder in a closed school: as today, plus export; never owner cases.
- Platform (support): appoints and ends the marker by email and ids only, never reads a name or a case; cannot export or delete a school's data.
- Compliance: art. 28 (3) g (return or delete), art. 32 (step up and a rate limit on a bulk export of personal data, health data included), aml § 2 A-2 (a route around the leader). The processing agreement (`/databehandleravtale`, spec 0027 AC-4, whose "deletion at the end" says only the last leader can read a closed school) and `docs/privacy/records-of-processing.md` must name the export, deleting early and the owner representative.

**Configuration required**: none. The export uses the existing database roles, step up and `rate_limit`; the emails use spec 0009's setup.

**Critical test scenarios**:
- Happy path: support invites an owner representative, they accept, support closes the school, both get `school_closed`, the owner representative downloads the ZIP and every file's checksum matches `sjekksummer.txt`, verifies **AC-2**, **AC-4**, **AC-11**, **AC-12**, **AC-14**
- Closed school with no leader: the owner representative opens it read only and reads a teacher card; a teacher of that school gets `not_found`, verifies **AC-8**
- Delete now: a request, an undo on day 3 and the job on day 8 purges nothing; a second request and the job seven days later purges, verifies **AC-15**, **AC-16**
- Hidden case: a teacher reports to the owner; the faglig leder's list, inbox count, Logg and a direct id all show nothing, and the leader's export lacks it, verifies **AC-18**, **AC-19**, **AC-12**
- Auth: the faglig leder trying to deactivate the owner representative gets `owner_rep_protected` from core and from `member_app_guard` on a raw update; a teacher calling `prepareExport` gets `forbidden`; a stale step up on the GET route gets 403, verifies **AC-5**, **AC-11**
- Concurrency: two simultaneous owner invites for one school: one wins, the other gets `owner_rep_taken` or `owner_rep_invite_pending` from `member_one_owner_rep`, verifies **AC-2**

## Build plan

Tracer Bullet per milestone; one draft PR per milestone, each with its own migration.

**Milestone 1: the owner representative**
1. Core: `ownerRep` on the access actor and `schoolAccess`; the closed school rule in `can`; `owner_rep_protected` in the member rules; `canInviteOwnerRep` (`dpa_missing`, `school_closed`, `owner_rep_taken`, `owner_rep_invite_pending`, `already_member`); the new platform kinds and actions, satisfies **AC-1**, **AC-5**, **AC-7**, **AC-8**
2. Migration: `member.owner_rep` and its checks, `platform_member`, platform grants and policies, `member_app_guard`, `app_actor_reads_as_leader()` swapped into the SELECT policies, the closed school branch of `app_case_visible`, `owner_invite`; catalog test for the SELECT policies, satisfies **AC-1**, **AC-4**, **AC-5**, **AC-8**
3. Db and admin: `upsertOwnerRepInvite`, `setOwnerRep`, `endOwnerRep`, the admin section and functions, the `owner_invite` template, `closeSchool`'s `nobody_can_open`, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-9**
4. Web in the school: the "Eier" badge, offered actions, landing, the Logg labels, satisfies **AC-5**, **AC-6**, **AC-8**
5. Tests: integration tests for the policies and guard, e2e for invite, accept and the closed school open; axe, satisfies **AC-23**

**Milestone 2: export, notices, deleting early**
6. Core: `purgeDay`, `purgeDue`, the `school.export` and `school.requestPurge` keys, `exportTables`, `exportSkipped`, `exportOmit` and the read me text builder (pure, from rows and `now`), satisfies **AC-12**, **AC-13**, **AC-16**
7. Migration: `school.purge_requested_at`, `school_request_purge`, the new platform kinds and templates, satisfies **AC-15**
8. Web: `/s/<slug>/data`, the banner, `prepareExport`, the ZIP route with `fflate`, the rate limit, the `school_exported` event, the guard test entry, satisfies **AC-10**, **AC-11**, **AC-12**
9. Notices and the job: `school_closed` from `closeSchool`, `school_purge_reminder` and `purgeDue` in `retention`, `school_purge_requested`, satisfies **AC-14**, **AC-15**, **AC-16**
10. Tests and docs: the table coverage test, a retention integration test for request and undo, e2e for download and delete now; update `docs/privacy/records-of-processing.md`, the "deletion at the end" text of `/databehandleravtale` (spec 0027), and the [backups runbook](../../runbooks/backups.md) note that a purged school stays in backups up to 35 days, satisfies **AC-13**, **AC-23**

**Milestone 3: cases about the faglig leder**
11. Core: `owner` in `caseAudiences`, the `allowedAudiences` default, `isCaseLeader` and `changeAudience` rules, `deviation`'s list, satisfies **AC-17**, **AC-20**, **AC-22**
12. Migration: `case_file_audience_valid`, the `owner` branch of `app_case_visible`, satisfies **AC-17**, **AC-19**, **AC-21**
13. Web: the "Meld avvik" option, `reportOptions.ownerRep`, `no_owner_rep`, the audience change confirm, satisfies **AC-18**, **AC-20**
14. Tests: the role table test gains the owner representative; integration tests for every list and count the leader reads; e2e and axe, satisfies **AC-19**, **AC-21**, **AC-23**

## Consequences

**Positive**:
- A school is never locked away from its owner, and the art. 28 (3) g choice is real: return (the export) or delete (now, or after five years).
- Teachers get a reporting route that bypasses the leader inside the tool, as aml § 2 A-2 expects.
- The export reuses the app role and RLS, so it can never hold more than the downloader may read.

**Negative / tradeoffs**:
- Every SELECT policy that names the leader changes in one migration; a missed one leaves the owner representative blind in a closed school (the catalog test catches it).
- "The faglig leder sees every case" (spec 0004) stops being true; any later read path that bypasses RLS must respect `owner`.
- Raw table JSON needs a technical reader; people read the closed school in the app for five years instead.
- The leader can notice a gap in case numbers where an `owner` case sits (spec 0004's known limit).

**Neutral**:
- Three migrations, one per milestone, each taking the migration slot in turn (no cross PR conflicts).
- Spec 0024's purge rule widens to `purgeDue`; spec 0002 AC-18 and spec 0004 AC-3 are amended by this spec.

## Follow-up

Open work is tracked in GitHub Issues:
- [Before the first school closes](https://github.com/shift-primal/gront-lys-app/issues/160) (this spec)
- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145) (the `pdf/` folder)
- [Ask a lawyer the GDPR questions](https://github.com/shift-primal/gront-lys-app/issues/120) (aml § 2 A scope, who holds records after closing)
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119) (may the owner sign a § 5-11 (5) printout)
- [Faglig leder handover and leaving](https://github.com/shift-primal/gront-lys-app/issues/158) (handover and leaving with the marker, AC-5)
