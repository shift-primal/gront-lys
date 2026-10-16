# 0018. General deviations: rationale

Back to [the spec](index.md).

## Context

Slice 1 (spec 0007) built a deliberately thin deviation: a title, a text, an optional severity and class, facts the leader can share with an affected teacher, and three steps. #19 is where it becomes the record the faglig leder actually works in (F-050, F-051, F-052): what kind of deviation it is, when and how it was found, who it concerns, what people said, what the leader thinks, and what was concluded. General deviations are the school's own quality routine, not a duty in the regulation, but the record is what the leader shows when a complaint or an inspection asks what was done.

Three forces shape it. First, spec 0003 put every case in one table and every type specific value in JSON sections, with one rule: whatever a list filters or sorts on goes on the case row. F-050 filters deviations by type, and #20 (TEA error type), #21 (follow up type) and #22 (meeting type) will each want the same. Second, spec 0004 decides who sees a case by row level security and who reads each section by the type's declaration; anyone added to the case as a person sees it. A report that names a colleague, or a list of parties that names a witness, must not quietly open the case to them. Third, GDPR: the record holds personal data about teachers and sometimes students, and must never hold health data, sick leave or criminal matters (art. 5 (1) (c), art. 9, art. 25).

Spec 0007 also left the leader blind to one thing: cases in handling owned by someone else never reach the leader's inbox. The deviation list is where they find them.

## Options considered

### Option 1: shared category column, typed sections, a per move section rule, a spine only list (chosen)

Add one nullable `category` to `case_file` with a generated CHECK of `(type, category)` pairs. Keep everything else in sections under spec 0004's readers and writers, add a registry rule that a move needs a saved section, and build the list from spine columns only.

**Pros**: the type filter is an indexed column for every type, declared like steps; nothing new can leak because no new read path touches sections; one migration.
**Cons**: a generic column on every case that some types will leave empty; each new category list is a migration (as steps are).

### Option 2: a deviation specific `deviation_detail` table

A one to one table for the deviation's category, date, vehicle and how found, with its own columns and RLS.

**Pros**: real columns for every report value, so the list can filter and sort on the date and vehicle too.
**Cons**: breaks spec 0003's "a new type never touches the spine"; every later type would want its own table, with its own RLS, grants and catalog guard; the timeline would no longer be the only history.

### Option 3: filter on JSON inside the description section

Keep the category in the description and filter the list with a JSON expression (and an expression index).

**Pros**: no spine change at all.
**Cons**: the description is readable only by leaders, the owner and the reporter (spec 0004), and row level security works per case, not per section; a list that filters on section content would let an affected teacher learn a category they may not read, and every later type would repeat the expression index.

## Rationale

Option 1 follows the rule spec 0003 already set: filterable values belong on the row. A single generic `category`, declared per type, costs one column and gives #20 to #22 their filters for free, while option 2 would fork the case model the first time a type needs a column. Option 3 is ruled out by spec 0004: sections are guarded in core, not in the database, so a list that reads them is a leak waiting to happen.

The design picks made with Kasper (2026-10-16), each recorded with its runner up:
- **Category on the spine** (runner up: no type filter). One small change now saves three later.
- **The leader adds the affected teacher** (runner up: the reporter adds them at once). The reporter's pick is only a suggestion inside the description, which the affected teacher cannot read. The leader decides when a colleague learns about a report, which avoids conflict before anything is checked.
- **Statements are recorded by the leader or owner** (runner up: the affected teacher writes a reply). It fits the permission model as built; a reply section read by every affected teacher would let two affected teachers read each other. Statements can be shared one by one, like facts.
- **A conclusion is needed to close from handling; a close from reported needs a reason** (runner up: conclusion optional). A closed deviation with no outcome is a weak record, and the reason path keeps dismissing a non deviation quick.
- **A fixed health data reminder** (runner up: a word check while typing). A word list misses most cases and flags harmless text; the reminder plus redaction covers it.
- **Parties are listed with no access** (runner up: colleagues become case people). Naming a witness must not open the case to them.

Decided in the spec without a question (each with its runner up):
- **The reporter's severity goes straight onto the case** (runner up: a "suggested severity" in the description). F-051 says the reporter suggests and the leader adjusts; severity changes are already leader only, and a critical report then goes to the top of the inbox at once.
- **Assessment has no separate risk scale** (runner up: F-052's risk field). Two scales for the same thing drift; the case's severity is the risk.
- **Parties as one document section** (runner up: an entries section). Parties are a short list that is corrected, not a log; a document with snapshots keeps the history without correction entries.
- **The list is paged with keyset "Vis flere", no total** (runner up: numbered pages with a count). Counting under row level security costs a full scan per page and a count is not needed to work the list.
- **Date, how found and vehicle stay in the description** (runner up: spine columns). Nothing filters on them yet; they move when a list needs them.
- **The teacher picker lists teaching staff by name to every reporter** (runner up: only leaders see it). Colleague names inside one school are not sensitive, and the suggestion is useless if the reporter cannot pick.

## Cross check (2026-10-16)

Another model read the draft against the code and found 7 blocking and 13 minor gaps; Kasper chose to apply every recommended fix. The main ones: the list pages on case `number` instead of `created_at` (microsecond timestamps break a millisecond cursor, and the number index already exists); "Meldt av" is decided on each row's full `CaseTarget`, so `listCases` loads the page's people; every place `changeCategory` touches is named; `invalid_category` is checked in core at create and change; one save path for every document section; member status and role for the suggestion and parties are read at the edge and passed in; "not in the future" is checked on the server against the Oslo date. The full list is in the project's `specs/0018-cross-check.md`.
