# 0018. General deviations: a shared category on every case, the full report form, four new sections, a conclusion before closing, and the deviation list

**Date**: 2026-10-16
**Status**: In Progress

## Summary

This thickens the deviation from slice 1 into the full record the faglig leder works in. Every case gets one optional category on its row (for a deviation: vehicle incident, broken equipment, incident with a student, broken routine, near miss or other), so lists can filter by it, and the later case types (#20 to #22) reuse the same column. The report form asks for the category, when it happened, how it was found, a vehicle, and which teacher it concerns (a suggestion only the leader acts on). The case gains four sections the leader and owner write (statements, parties, assessment, conclusion), closing from handling needs a saved conclusion, and a new "Avvik" page lists every deviation the viewer may see, filtered by status, severity, class and category.

## Requirements

**User stories**:
- As any member of the school, I want to report a deviation with its type, date, how it was found and the teacher it concerns, so that the faglig leder gets a usable report the first time.
- As a faglig leder, I want to build a fair record (facts, statements, parties, my assessment and a conclusion) on one timeline, so that what happened and what I decided can be shown later.
- As a faglig leder, I want to decide when the affected teacher learns about a report, and share single facts with them, so that colleagues are not set against each other before anything is checked.
- As a faglig leder, I want one list of every deviation, filtered by status, severity, class and type, so that I find cases in handling that someone else owns (they never reach my inbox, spec 0007).
- As the builder of #20 to #22, I want a category on the case row I can declare per type, so that their type filters need no new column.

**Acceptance criteria** (the contract):
- **AC-1** (category on the spine): `case_file` gains `category` (text, nullable). Each case type declares `categories` (a list of keys, possibly empty) and `fields.category` (`required`, `optional` or `absent`). The CHECK `case_file_type_category` allows null or a `(type, category)` pair the registry lists, generated like `case_file_type_step`. `validateCaseType` refuses `absent` with categories listed, and `required` or `optional` with none. `createCase` applies the rule as for severity (`field_required`, `field_not_allowed`) and refuses a category the type does not list (`invalid_category`, a new `CaseError` member with its own message), and the `created` body gains `category?` (additive). `changeFields` takes `category` (key left out means unchanged, `null` clears it, `field_required` when the rule is `required`), writes `category_changed` with `{ from?, to? }`, and a category the type does not list returns `invalid_category`. `changeCategory` is a new case action, leader only like `changeSeverity` (spec 0004 AC-7): it joins `caseActionKeys`, `fieldActions` (`category: 'changeCategory'`), `eventActions` (`category_changed`, so `canChange` checks it), `canCase`, `allowedActions`, and the spec 0004 role matrix test. Existing rows keep `category` null and show "Ikke satt".
- **AC-2** (deviation categories): `deviation` declares `categories` `vehicle_incident` ("Hendelse med kjøretøy"), `equipment` ("Utstyr i stykker"), `student_incident` ("Hendelse med elev i bilen"), `broken_routine` ("Brutt rutine"), `near_miss` ("Nestenulykke"), `other` ("Annet"), and `fields.category: 'required'`.
- **AC-3** (report form): "Meld avvik" (spec 0007) asks, in this order: "Hva slags avvik?" (required select of AC-2, "Velg hva slags avvik det er"), "Kort tittel" with the hint "Alle som har tilgang til saken ser tittelen. Ikke skriv navn eller helseopplysninger.", "Når skjedde det?" (optional date, default today as `reportOptions` returns it, not after today in Europe/Oslo by the server's clock: `date_in_future`, "Datoen kan ikke være frem i tid"), "Kjøretøy" (shown only for `vehicle_incident`, optional, 1 to 40 characters, hint "Registreringsnummer eller bilens navn i skolen"; a value typed and then hidden by a category change is dropped before save), "Hvordan ble det oppdaget?" (optional select: `own_observation` "Egen observasjon", `teacher_report` "Melding fra lærer", `student_feedback` "Tilbakemelding fra elev", `hospitering` "Under hospitering", `office_report` "Melding fra kontoret", `routine_control` "Rutinekontroll", `other` "Annet"), "Gjelder det en lærer?" (optional select of AC-6's list, "Ingen bestemt" first, hint "Faglig leder bestemmer når læreren får se saken."), then the existing severity (still "Ditt forslag, faglig leder vurderer det."), class and "Hva skjedd?" fields. Every free text field carries AC-12's hint. The case, its reporter and the description with these values are written in one transaction as today, and the repeat rule (spec 0007 AC-2) holds.
- **AC-4** (description section): the `description` section's schema gains optional `occurredOn` (`YYYY-MM-DD`), `foundBy` (the AC-3 keys), `vehicle` (1 to 40) and `suggestedAffectedMemberId` (uuid), additively; saved content without them stays valid. Its readers and writers are unchanged (readers `leader`, `owner`, `reporter`; writers `owner`, `reporter`). The case page shows these values in "Hva det gjelder", and its edit form lets its writers change them with the same rules (`occurredOn` checked against today on the server, `date_in_future`). Every document section, the description included, saves through one server function, `saveDeviationSection`; `updateCaseFields` loses its `description` branch. A `vehicle` saved while the category is not `vehicle_incident` is kept and shown; it is never cleared for them.
- **AC-5** (adding the affected teacher): the reporter's suggestion never puts anyone on the case. When `suggestedAffectedMemberId` is set, the member is still `active` and not already on the case as `affected`, a reader of the description who may `addPerson` (leaders and the owner, spec 0004 AC-7) sees "Foreslått berørt lærer: <navn>" with "Legg til som berørt", which runs `addPerson` with role `affected` (the role and status are checked again at that moment). The reporter may suggest themselves; once added they are both reporter and affected. The leader can also add or remove any active member as `affected` from "Personer" on the case page. Adding writes `person_added` (spec 0003); from then on the affected teacher sees the spine and the shared facts and statements (spec 0004 AC-12), including entries shared before they were added; the add confirm says "<Navn> får se saken og alt som er delt med berørt lærer."
- **AC-6** (who can be picked): the report form's teacher list and "Personer" list every `active` member whose role is `teacher`, `deputy_lead` or `faglig_leder`, by name, read by a new query `activeTeachingMembers` (role filter in SQL, not after). Picking yourself is allowed. Every reporter, office included, sees these names; colleague names inside one school are not treated as sensitive.
- **AC-7** (statements): a new `statements` section (`entries`, readers and writers `leader`, `owner`, `shareTo: 'affected'`), "Uttalelser". Each entry is `{ text (1 to 4000), givenBy }`, where `givenBy` is `affected_teacher` "Berørt lærer", `other_teacher` "Annen lærer", `student` "Elev", `office` "Kontoret" or `other` "Annen". Entries follow spec 0003 (never edited, corrected by a new entry) and can be shared one by one with the affected teacher, as facts are.
- **AC-8** (parties): a new `parties` section (`document`, readers and writers `leader`, `owner`), "Parter": `{ parties: [{ role, memberId?, label? }] }`, at most 20, with `role` from AC-7's `givenBy` keys; `affected_teacher`, `other_teacher` and `office` take a `memberId` (an active or deactivated member of the school; the edge reads each one's status in the same transaction and core answers `member_not_found` otherwise, the same for another school's member as for none), and `student` and `other` take a `label` (1 to 80, hint "Skriv elev-ID, ikke navn."); anything else is `invalid_content`. A party is never a `case_person`, so naming someone here gives them no access. The section shows each party's role and the member's name ("Navn fjernet" when anonymised) or the label.
- **AC-9** (assessment): a new `assessment` section (`document`, readers and writers `leader`, `owner`), "Vurdering": `{ text (1 to 10000), finding, immediateAction }`, where `finding` is `deviation` "Avvik", `guidance_need` "Behov for veiledning", `complaint` "Klage", `misunderstanding` "Misforståelse" or `other` "Annet", and `immediateAction` is a boolean "Krever strakstiltak". When `immediateAction` is true and the case has no severity or a severity before `high` in the `severities` order, the section shows, without blocking, "Vurder å sette alvorlighet til høy eller kritisk, så saken kommer øverst i innboksen." The risk scale from F-052 is the case's severity, not a second scale.
- **AC-10** (conclusion): a new `conclusion` section (`document`, readers and writers `leader`, `owner`), "Konklusjon": `{ text (1 to 10000), outcome }`, where `outcome` is `confirmed` "Bekreftet", `partly_confirmed` "Delvis bekreftet", `not_confirmed` "Ikke bekreftet" or `reclassified` "Omklassifisert".
- **AC-11** (closing): the registry gains `sectionRequired`, a list of `{ from, to, section }` moves that need a saved `document` section; `validateCaseType` refuses an unknown step or a section that is not a `document` section of the type. `changeStep` returns `section_required` (writing nothing) when the section has no `case_section` row (a redacted snapshot still counts). Checks run in the order `invalid_transition`, `section_required`, `reason_required`. `CasePageData` carries, per allowed move, the missing section and whether a reason is needed, so the dialog never reads the registry; the optional note field stays. `deviation` declares `sectionRequired: [{ from: 'handling', to: 'closed', section: 'conclusion' }]` and `reasonRequired: [{ from: 'reported', to: 'closed' }]`. The move dialog shows "Skriv konklusjonen før du lukker saken." with a link to the section instead of the close button while there is none, and asks "Hvorfor lukkes saken uten behandling?" (required) on a close straight from "Meldt". Reopen (spec 0003) is unchanged and keeps the conclusion; closing again needs no new save.
- **AC-12** (health data reminder): every free text field on a deviation (title, description, facts, statements, assessment, conclusion, notes, reasons and party labels) shows the hint "Ikke skriv helseopplysninger, sykefravær eller straffbare forhold. Skriv elev-ID, ikke navn." (the title uses AC-3's hint, which says the same and who sees it). Nothing checks the text; a mistake is removed by redaction (spec 0003 AC-8).
- **AC-13** (deviation list): a new page "Avvik" at `/s/<slug>/avvik`, in the main navigation for every role, lists the deviations the viewer can see (row level security, spec 0004 AC-3), newest first by case `number` (allocated in creation order), 50 per page with "Vis flere" (keyset on `number`, served by `case_file_number_unique`). There is no severity or age sort; the inbox already sorts by severity. Columns: reference (`caseReference`, link to the case), "Meldt" (created date, Europe/Oslo), "Hva slags" (category or "Ikke satt"), "Klasse" ("Uten klasse" when none), "Tittel", "Alvorlighet", "Status" (the step), "Ansvarlig" (owner name, "Navn fjernet" when anonymised), "Alder" (Europe/Oslo calendar days since the created date, open cases only), and "Meldt av" (the reporter's name, "Navn fjernet" when anonymised, only on rows where `inAudience(actor, target, peopleReaders)` holds for the row's full `CaseTarget`, or the viewer is the reporter; empty otherwise). At 390px wide each row becomes a card with reference, title, status, severity and owner.
- **AC-14** (filters): above the list, "Status" (`open` "Åpne" (new or in progress, the default), `new` "Meldt", `in_progress` "Under behandling", `closed` "Lukket", `cancelled` "Avbrutt", `all` "Alle"), "Alvorlighet" (any number of the four levels and "Ikke satt", or all; repeated as `?severity=high&severity=critical`), "Klasse" (one licence class, "Uten klasse", or all) and "Hva slags" (one category, "Ikke satt", or all). The "none" choices are the sentinel `_none`, never a class code. The status filter works on the stage; the column shows the step. Filters live in the URL search params, validated with Zod (an unknown value falls back to the default, never an error), and run in SQL. The page cursor is not in the URL: going back shows the first page again, and a malformed cursor falls back to page one. An empty result says "Ingen avvik passer filteret." with "Nullstill filter"; an empty school says "Ingen avvik er meldt ennå." with "Meld avvik".
- **AC-15** (permissions): the list uses the school action `case.list` (every role); visibility is row level security only, so a teacher sees exactly the deviations they report, own or are on (plus area cases for a deputy lead), and office sees only theirs. On a case the viewer can see, the new sections follow their readers and writers (spec 0004 AC-10): the affected teacher sees shared facts and shared statements only, never the description, parties, assessment, conclusion or the suggestion. `changeCategory` is for leaders; `addPerson` for leaders and the owner, as today.
- **AC-16** (no new access paths): the deviation list and the case page leak nothing the viewer may not read: no section content, no suggestion, no reporter name outside AC-13's rule, and a filter on a class or category never reveals a count of cases the viewer cannot see.

## Decision

**Chosen option**: Option 1: one shared, nullable `category` column on `case_file` with per type values, the deviation's report and work sections as typed sections under the existing permission model, a per move "section required" rule in the registry, and a list page over the spine only.

Every filterable value sits on the case row; everything else stays in sections the permission model already guards, so nothing new can leak, and the next three case types only declare categories and sections.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`, search params for the filters) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

Conventions from specs 0002 and 0003 hold. One migration.

**Changed `case_file`**

| Column | Type | Null | Notes |
|---|---|---|---|
| `category` | text | yes | `case_file_type_category`: CHECK `category is null or (type, category) in (…)`, generated from `caseTypeCategories` (the `(type, category)` pairs of the registry) |

The app role's UPDATE column grant on `case_file` gains `category`. The app role gets INSERT and UPDATE on `category`. No new index: the list pages on `case_file_number_unique (school_id, type, number)`. The generated CHECK must stay valid for a type with no categories (a fixture type tests it). No backfill: existing deviations keep `category` null.

**Changed `case_event`**: `caseEventKinds` gains `category_changed` (body `{ from?, to? }`, no reason, not redactable); the generated kind CHECK changes. The `created` body gains `category?`.

**No new table.** The new sections are rows in `case_section` (documents) and `entry_added` events (entries), as spec 0003 designs.

**Type registry** (`packages/core/src/cases/define.ts`, `registry.ts`)

| Field | Type | `deviation` |
|---|---|---|
| `categories` | `readonly string[]` | AC-2's six keys |
| `fields.category` | `FieldRule` | `required` |
| `sectionRequired` | `readonly { from, to, section }[]` | `[{ from: 'handling', to: 'closed', section: 'conclusion' }]` |
| `reasonRequired` | existing | `[{ from: 'reported', to: 'closed' }]` |

**Deviation sections after this spec**

| Key | Kind | Content | Readers | Writers | Share |
|---|---|---|---|---|---|
| `description` | document | `{ text, occurredOn?, foundBy?, vehicle?, suggestedAffectedMemberId? }` | leader, owner, reporter | owner, reporter | |
| `facts` | entries | `{ text }` (unchanged) | leader, owner | leader, owner | affected |
| `statements` | entries | `{ text, givenBy }` | leader, owner | leader, owner | affected |
| `parties` | document | `{ parties: { role, memberId?, label? }[] }`, max 20 | leader, owner | leader, owner | |
| `assessment` | document | `{ text, finding, immediateAction }` | leader, owner | leader, owner | |
| `conclusion` | document | `{ text, outcome }` | leader, owner | leader, owner | |

Value lists (`as const` in `packages/core/src/cases/types/deviation.ts`): `deviationCategories`, `deviationFoundBy`, `deviationPartyRoles` (also `givenBy`), `deviationFindings`, `deviationOutcomes`. Text uses `caseText(max)`. `occurredOn` uses the date schema already used for `due_on`.

Page order on the case: "Hva det gjelder", "Fakta", "Uttalelser", "Parter", "Vurdering", "Konklusjon", then "Historikk". A section the viewer cannot read is left out (spec 0004).

### State transitions

Steps unchanged: `reported` (new) → `handling` (in progress) → `closed`, `reported` → `closed`, `cancelled`, reopen to `handling`. New guards:
- `handling` → `closed`: needs a saved `conclusion` (`section_required`).
- `reported` → `closed`: needs a reason (`reason_required`), no conclusion.
- Cancel and reopen keep their reason (spec 0003).

### API surface

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `createCase`, `changeFields` (`core/cases/case.ts`, extended) | pure | `category?` | `created` with `category`; `category_changed` | `can` (`changeCategory` for the change) | `field_required`, `field_not_allowed`, `invalid_category` |
| `changeStep` (extended) | pure | as 0003 | as 0003 | as 0003 | `section_required` |
| `deviationReport` (`core/cases/flows.ts`, extended) | pure | `category`, `occurredOn?`, `foundBy?`, `vehicle?`, `suggestedAffectedMemberId?` plus today's fields | the create change with the description's first save | n/a | as above, `invalid_content` |
| `reportDeviation` (server fn, extended) | POST | the form (AC-3) | `{ reference }` | `case.create` | as today, `invalid_category`, `member_not_found` (suggested member not an active teaching member) |
| `reportOptions` (server fn, extended) | GET | none | `{ classes, teachers: MemberOption[], today }` (AC-6; `today` is the Europe/Oslo date of the server's clock) | `case.create` | none |
| `saveDeviationSection` (server fn, new, `features/cases/server.ts`; replaces `updateCaseFields.description`) | POST | `caseId`, `seenEventId?`, `key` (`description`, `parties`, `assessment`, `conclusion`), `content`, `expectedSectionVersion?`; the edge reads status and role of the suggestion and each party member and passes them in | the case view or `stale` | `case.update` then `saveSection` through `can` | `forbidden`, `invalid_content`, `stale`, `case_frozen` |
| `addDeviationEntry` (server fn, new) | POST | `caseId`, `id` (from the form), `key` (`facts`, `statements`), `content`, `share?` | the case view | `case.update` then `addEntry` | `forbidden`, `invalid_content`, `not_shareable`, `case_frozen` |
| `shareCaseEntry` (server fn, new) | POST | `caseId`, `key`, `entryEventId`, `shared` | the case view | `shareEntry` | `invalid_share` |
| `changeCasePerson` (server fn, new) | POST | `caseId`, `memberId`, `role: 'affected'`, `add: boolean` | the case view | `addPerson` or `removePerson` | `member_not_found`, `person_not_found`, `forbidden` |
| `updateCaseFields` (existing) | POST | gains `category` in `fields` | as today | `changeCategory` per field | as above |
| `moveCase` (existing) | POST | as today | as today | as today | `section_required`, `reason_required` |
| `listDeviations` (server fn, new, `features/cases/list.ts`) | GET | `status`, `severity[]` (`_none` for not set), `classCode` (`_none` for no class), `category` (`_none` for not set), `after?` (the last row's `number`) | `{ rows: DeviationRow[], next? }` | `case.list` | none (bad filters fall back) |
| `listCases(tx, { type, filters, after, limit })` (`packages/db/src/case-list.ts`, new) | read | the filters as SQL | spine rows with audience and `licence_class.deputy_area`, owner names, and the page's `case_person` rows (one query) so each row has a full `CaseTarget` | inside `withSchool` (RLS) | none |

`DeviationRow`: `reference`, `createdAt`, `category?`, `classLabel?`, `title`, `severity?`, `stage`, `step`, `ownerName`, `ageDays?`, `reporterName?`.

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| report | category options and labels | `deviationCategories`; Paraglide `case_category_deviation_<key>` |
| report, description save | "Når skjedde det?" default and "not after today" | `reportOptions.today` for the default; the server checks against the Europe/Oslo date of `ctx.now` (`oslo.ts`) in `deviationReport` and the description save |
| report | teacher list | `activeTeachingMembers` (roles `teacher`, `deputy_lead`, `faglig_leder`, filtered in SQL) (AC-6) |
| report | suggested member valid | `member.status = 'active'` and role in that list, read by the edge in the same transaction |
| case page | "Foreslått berørt lærer" shown | description content plus `case_person` rows (not already `affected`) plus the member's status |
| case page | party name | `memberNames` (0002's "Navn fjernet" rule) |
| case page | assessment severity hint | `immediateAction` and the case's `severity` |
| close | whether a conclusion exists | the loaded case's sections (`loadCase`) |
| list | rows visible | row level security on `case_file` (spec 0004) |
| list | "Meldt" date, "Alder" | `case_file.created_at` read as a Europe/Oslo date; days between that date and today (calendar dates, as `daysLeft`) |
| list | owner name | `memberNames(owner_member_id)` |
| list | "Meldt av" | the reporter's `case_person` row, shown when `inAudience(actor, target, type.peopleReaders)` is true for the row's full target (audience, area, people from `listCases`) or the viewer is the reporter |
| list | class label | `licence_class.label` |
| list | page boundary | the last row's `number`, sent back as `after` |
| filters | allowed values | Zod enums from the core value lists; `licence_class` codes checked against the table |

### Key invariants

- A case's `category` is null or one its type lists (database CHECK).
- A deviation never closes from handling without a saved conclusion; a close from reported always has a reason.
- Naming a teacher on the report, or a party in "Parter", never gives anyone access to the case; only `case_person` does, and only leaders and the owner add one.
- The list shows only spine columns; no section content ever appears in a list.
- Section schemas change additively (spec 0003), so every old `section_saved` snapshot still reads.

### Security model

- **Tenancy and visibility**: unchanged (specs 0002, 0004). The list runs inside `withSchool` on the app role, so RLS decides every row.
- **Who may**: AC-15. Category is a leader change; the sections are leader and owner only, except shares to the affected teacher; the description stays with its reporter.
- **Compliance scope: GDPR.** Deviations hold personal data about teachers and sometimes students. Data minimisation (art. 5 (1) (c)) and privacy by design (art. 25): students only by reference in text, parties by label, no new person table, no student column, the health data reminder on every text field, and redaction for mistakes (art. 9 data must not be stored here). The affected teacher's right of access (art. 15) is served by the shared entries now and by #44 later.
- **Audit**: the case timeline records every change (spec 0003). Reads of deviations go to #13's audit log when it is built.
- **Logs**: pino and `pg_notify` carry ids and kinds only.

### Configuration required

None.

### Critical test scenarios

- Happy path: a teacher reports a near miss with a date, how found and a suggested colleague; the leader adds the colleague as affected, writes a fact and shares it, adds a statement, parties, an assessment and a conclusion, and closes it; the colleague sees the spine and the shared fact only, verifies **AC-3**, **AC-4**, **AC-5**, **AC-7** to **AC-11**, **AC-15**.
- Category: a raw insert with `(deviation, 'unknown')` fails `case_file_type_category`; a create with no category returns `field_required`; a fixture type with `absent` and a category returns `field_not_allowed`; a malformed declaration is refused; a deputy without the area gets `forbidden` on `changeCategory`, verifies **AC-1**, **AC-2**.
- Closing: handling to closed with no conclusion returns `section_required` and writes nothing; reported to closed without a reason returns `reason_required`; after reopen, closing again works without a new save, verifies **AC-11**.
- Suggestion: the suggested member gets no row and sees nothing until added; a deactivated suggested member shows no button; the affected teacher never sees the suggestion, verifies **AC-5**, **AC-15**.
- Parties: a `memberId` from another school returns `member_not_found`; a `label` on `other_teacher` or a `memberId` on `student` returns `invalid_content`; a named colleague cannot open the case, verifies **AC-8**.
- List: a teacher sees only their own and their affected cases; a deputy sees area cases; office sees only theirs; filters combine; paging by number returns each row once across "Vis flere"; "Meldt av" is empty on rows where the viewer is only affected; a bad filter value shows the default, verifies **AC-13**, **AC-14**, **AC-16**.
- Accessibility: axe on the report form, the case page with every section, and the list at 390px wide and on desktop, verifies **AC-3**, **AC-13**.

## Build plan

Tracer Bullet: task 1 is a thin, real thread through core, migration, server function and screen (the category from report to list); each later task thickens one strand. One migration, in task 1.

1. **Category end to end.** Registry `categories`, `fields.category`, `caseTypeCategories`, `validateCaseType` rules; `createCase` and `changeFields` with `category`, `category_changed`, `invalid_category` (a `CaseError` with its message); `changeCategory` in `caseActionKeys`, `fieldActions`, `eventActions`, `canCase`, `allowedActions` and the spec 0004 matrix test; `category` in `caseFieldsChange`, `ChangeFieldsInput`, `CaseRow`, `CreateCaseInput`, the `createCaseRecord` and `updateCase` patch mapping, `deviationReport`, the `created` body and the state for the first description save. Migration: `case_file.category` with the generated CHECK (valid with no categories), INSERT and UPDATE grants, the new event kind in the kind CHECK; `migration-check.ts`. The report form's "Hva slags avvik?"; "Avvik" page with the category column and filter only, paged; the nav entry. Satisfies **AC-1**, **AC-2**, **AC-13**, **AC-15**.
2. **Report form and description.** The description's new fields, `deviationReport` extended with the `date_in_future` check, `reportOptions` with teachers and `today`, `activeTeachingMembers`, the title and text hints, the description edit form through `saveDeviationSection` (removing `updateCaseFields.description`). Satisfies **AC-3**, **AC-4**, **AC-6**, **AC-12**.
3. **Affected teacher.** "Foreslått berørt lærer", "Personer" add and remove for `affected`, `changeCasePerson`, `addDeviationEntry` and `shareCaseEntry` for facts (none of these exist in `apps/web` yet). Satisfies **AC-5**, **AC-15**.
4. **The four sections.** `statements`, `parties`, `assessment`, `conclusion` declarations, their forms on the case page, `saveDeviationSection`, `addDeviationEntry`, `shareCaseEntry`. Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-12**.
5. **Closing rule.** `sectionRequired` in the registry and `changeStep` (check order of AC-11), the deviation's two rules, `CasePageData` and `movesTo` carrying the missing section and reason need, the move dialog's states. Satisfies **AC-11**.
6. **Full list.** The rest of the columns and filters, `listCases` with the page's people for "Meldt av", empty states, the 390px card layout, e2e and axe. Paraglide keys for every label in the ACs: categories, found by, given by, findings, outcomes, section headings and empty states, `invalid_category`, `section_required`, `date_in_future`, the people add and remove words, and the AC-12 hint on move, cancel and redact reasons. Satisfies **AC-13**, **AC-14**, **AC-16**.

## Consequences

**Positive**:
- #20 to #22 get a type filter by declaring categories; no further spine change for it.
- The leader finds every deviation, including those in handling owned by others, which spec 0007 left to this list.
- Nothing new can leak: the list reads only the spine, and the new sections sit under the permission rules already tested.
- A closed deviation always carries an outcome or a reason, which is what an inspector or a later complaint needs.

**Negative / tradeoffs**:
- One more migration in the shared lane, and every later type's categories change the generated CHECK (a migration each time, as steps already do).
- `occurredOn`, `foundBy` and `vehicle` live in the description, so the list cannot filter or sort on them; moving one to the spine later needs a migration and a backfill from the latest snapshot.
- The affected teacher cannot write a reply in Grønt Lys; the leader records statements. If leaders ask for it, a reply section is a later spec (it needs a "read your own entries" rule).
- The vehicle is free text until vehicles exist (deferred), so the same car can be written two ways.
- The list has no total count, only "Vis flere", no sort other than newest first, and the loaded pages are lost on back navigation.
- Row level security runs `app_case_visible` per row, so a narrow filter still reads every deviation of the school. Fine at driving school size (spec 0004's known limit).

**Neutral**:
- Existing deviations keep `category` null and show "Ikke satt"; nothing is backfilled.
- The case page grows four sections; long cases scroll more on a phone.
- "Create a follow up" from the conclusion, "escalate to a meeting" and "create a hospitering" are not here: #21, #22 and #25 add them on top of this case page.

## Follow-up

- [ ] #21 follow ups: "Opprett tiltak" from a deviation's conclusion, using `case_link` (`created_from`) designed in spec 0003.
- [ ] #22 meetings: "Ta opp i møte" from a deviation.
- [ ] #20, #21, #22: declare `categories` and `fields.category` (TEA error type, follow up type, meeting type).
- [ ] #41 office reports: converting a report into a deviation keeps the report as the first fact.
- [ ] #13 audit log: reads of deviations, especially restricted ones.
- [ ] #44: the affected teacher's access to their own data beyond the shared entries.
- [ ] Later, if leaders ask: a reply section the affected teacher writes.
