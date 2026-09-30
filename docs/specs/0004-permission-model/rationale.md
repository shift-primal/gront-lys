# 0004. Permission model: rationale

Back to [the build spec](index.md).

## Context

Four roles log in from the first release: faglig leder, deputy lead (faglig medansvarlig), teacher and office. Until now every member of a school sees everything in it: spec 0002 draws the line at the school, and spec 0003 left a `writers` slot on each section and a Follow-up for #5 to decide who sees and does what. Slice 1 (#7, #8) puts real people in front of real cases, so the rules must exist before the first server function does.

The cases are sensitive in a way school boundaries do not cover. A deviation names a teacher, and the teacher who reported it is often a colleague. An office report can be about a deputy lead. A hospitering has voices that belong to different people (the observer's observation, the observed teacher's reflection, the leader's comment). The domain research's role table (`docs/domain-research/roles-and-data.md`) records what the old system did: deputy leads with extended rights in their own area, standard or extended team visibility, a private leader note on meetings, office staff never reading leader notes, and facts shared one by one with the affected teacher. Only the faglig leder's view was seen; the other columns come from page text, and several cells say "not stated".

The law sets few of these rules. tof § 6-6 (5) lets a faglig medansvarlig share the work for AM146, A1, A2, A and T while the faglig leder "har likevel hovedansvaret"; the rest (who sees a deviation, whether a reporter is shown) is product choice. GDPR sets the frame: data minimisation (art. 5 (1) (c)), integrity and confidentiality (art. 5 (1) (f)), and privacy by default (art. 25 (2)), which asks that personal data is not by default made available to an unlimited number of people. A school of 30 where every teacher reads every deviation fails that default.

The scope names the call to make ("rules as data or in code") and the done line: every read and write goes through one check, the domain research's role table is expressible, and a denied action never leaks that a hidden case exists. The forces on the build are the same as in 0002 and 0003: a solo builder, schools of 5 to 50 people with hundreds of cases a year, forced RLS already on every school table, a functional core with no I/O, and a Tracer Bullet approach. The last clause of the done line is the hard one: search (#26), the inbox (#29), reports (#33) and notifications (#30, #32) will all be written later, and any of them could forget a filter.

## Options considered

### Option 1: Visibility in RLS, actions and reading in one pure core check, rules as typed declarations (chosen)

A `SECURITY DEFINER` SQL function behind restrictive policies decides whether a member may see a case at all. Inside a visible case, one pure `can` in core decides every action and a `caseView` decides which sections, notes, entries and people are read, both driven by a school role matrix and by rules each case type declares.

**Pros**:
- A forgotten filter cannot leak a hidden case: every query on the app role, written today or by a later feature, goes through the policy, the same way tenancy already does.
- The rich rules (writers per section, masking, sharing) stay in TypeScript, where they are unit tested in milliseconds and read like the type declarations they come from.
- A new case type states its permissions next to its steps and sections, so #19 to #25 and #41 write no permission code.
- The UI's list of allowed actions comes from the same `can` that enforces, so a button never offers what will fail.

**Cons**:
- Rules in two languages: a change to who sees a case is a migration with integration tests, not a unit test.
- Hiding inside a visible case is enforced by core only; a raw query inside a visible case returns everything.
- A policy function per row costs something, which must be measured if lists ever reach thousands.

### Option 2: Everything in core, the database keeps the school boundary only

`can` and a `visibleCases(actor)` filter in core decide everything; db helpers apply the filter to each query.

**Pros**:
- One language, one place, all fast unit tests.
- No SQL function to keep in step with core.

**Cons**:
- Every query that lists, counts or searches cases must remember the filter. The first one that forgets (a count on the dashboard, a search index, a notification fan out) leaks a hidden case, which is exactly what the done line forbids.
- Nothing stops a later feature from reading `case_file` directly, and review is the only guard.

### Option 3: Everything in RLS

Visibility, section readers, notes, people and even actions as policies and column rules in Postgres.

**Pros**:
- The strongest guarantee: even a raw query inside a visible case is filtered.

**Cons**:
- Section and note hiding depends on per type declarations (readers per section, notes readers, people readers, share state folded from events). Expressed in SQL it becomes generated policies per type, masking of actors in event bodies, and a share fold in a function; hard to test and hard to read.
- Actions (who may cancel, who may move the class) are checks on a change, not on a row; RLS `with check` sees the new row, not the intent, so the reasons (`forbidden` versus `stale` versus `case_frozen`) would be lost.
- The UI still needs `allowed`, which would need a second copy of the rules in core.

### Option 4: An authorization library or service

CASL or a similar library in core, or a relationship based service (OpenFGA, SpiceDB, Oso Cloud) holding the rules and answering checks.

**Pros**:
- A known model and vocabulary; relationship services scale to complex sharing.

**Cons**:
- A library adds its own rule language in front of rules that are a few dozen lines of plain functions, and core is meant to stay free of framework imports.
- A service is another system to run and keep in step with Postgres, and its checks cannot filter a SQL list, so hidden cases would still need a database filter.
- Neither changes the leak risk in lists, which is the deciding force.

### Option 5: Rules as data in the database

A `permission` table per school (role, action, allowed), edited by the faglig leder.

**Pros**:
- Schools could tune rules without a release.

**Cons**:
- Nobody asked for per school rules, and every school tuning them differently makes support and the legal story harder: the privacy default must hold for all.
- Rules in rows cannot express "writer of this section" or "leader of this case's area" without becoming a small language.
- Rules become data that must be migrated, audited and tested per school.

## Rationale

Option 1 fits the forces best because it puts each rule where it is safest and cheapest. The one rule whose failure is a data leak, whether a member may know a case exists, lives in the database next to tenancy, so every future query inherits it. The many rules whose failure is a wrong button or a refused save live in core, where they are plain functions over the type declaration and are tested in milliseconds. Option 2 was the close runner up; it loses only on the done line, since it relies on every future list remembering a filter. Option 3 buys a guarantee for section hiding that costs generated SQL per type and still needs core for `allowed`; the leak it prevents (a raw query inside a case the member already sees) is guarded by the rule that server functions only use `readCase` and `updateCase` (AC-14). Options 4 and 5 add machinery without touching the deciding force.

Rules in code as typed declarations, not data, because the scope asked the question and the answer follows from who changes them: a release changes them, not a school. The declarations sit beside what they guard (steps, sections, person roles), and `validateCaseType` can refuse a declaration that contradicts itself, such as a writer who cannot read.

The visibility function reads its tables as the owner (`SECURITY DEFINER`) for the same reason as `app_school_is_closed` in 0002: a policy that queries a table with its own policies recurses. Child tables follow their case through an `exists` on `case_file`, so there is one visibility rule, not four. The system actor is an explicit `app.actor = 'system'` setting that only `setContext` writes, so a job sees its school's cases and a context with no member sees nothing (fail closed).

### Sub decisions and runners up

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| Where rules live | Code, typed declarations | changed by a release, not a school; one privacy default for all | rules as rows per school |
| Where enforced | Visibility in RLS, actions and reading in core | a forgotten filter cannot leak a case; rich rules stay testable | everything in core |
| Build or buy | Hand rolled pure functions | a few dozen lines; no framework in core | CASL |
| Deputy lead | Leader in own areas, teacher elsewhere | tof § 6-6 (5): shares the work in those classes, faglig leder keeps the main responsibility | leader everywhere |
| Teacher sees | Cases they own or are on, plus `team` cases | privacy by default; `team` is the old "extended team" | every case |
| Office sees | Only cases they own or are on, whatever the audience | office never needs pedagogical data about teachers | as teacher |
| Audience | Three steps on the case: `restricted`, `standard`, `team` | covers the domain research's standard and extended team, plus a report about a deputy | a flag per case |
| Changing audience | Faglig leder any way; deputy only `standard` → `team` | a deputy can open up their own work, never hide it from themselves | leaders any way |
| Picking audience at create | Anyone may narrow, only leaders widen | a teacher reporting their deputy must be able to restrict | default only |
| Reading inside a case | Each section declares `readers` and `writers` | the hospitering voices and the private leader note need it | one reader list per type |
| Notes | Declared per type, default leader plus owner | notes are working talk, not the record | everyone who sees the case |
| People list | Declared per type, default leader plus owner | the affected teacher should not learn who reported them | everyone who sees the case |
| Actors on events | Masked when the reader cannot read the people list | "created by Ola" would undo the people rule | shown always |
| Spine and its reasons | Read by everyone who sees the case | a case you see but cannot understand helps nobody; the title warning (#19) covers it | reasons for leaders only |
| Sharing facts | Per entry, to every person with role `affected`, by a leader | the domain research's rule; one audience keeps it simple | per person shares |
| Unsharing | Allowed, with an event | a mistake must be fixable; the timeline keeps the trace | share is final |
| Share storage | Timeline events only, folded in core | 0003: the timeline is the only history | a `case_share` table |
| Owner who is not a leader | Works the case (step, title, due, people), does not reshape it | a teacher owning a follow up must move it; cancel, severity and owner stay with leaders | full rights |
| Creating | `creators` per type | office may file some types and not others (domain research) | anyone creates anything |
| Redaction | Faglig leder only | 0003's default; redaction removes evidence | leaders |
| Denied answer | `not_found` if hidden, `forbidden` if visible | never confirms a hidden case exists | `forbidden` always |
| Deputy moving the class | Only between classes in their own areas | a deputy cannot lose sight of a case by their own action | any class |
| Ensuring every function checks | `schoolInput` and `schoolHandler` on every `createServerFn` chain, plus a CI guard (a factory was the plan; the Start compiler forbids it) | a forgotten check fails CI, not production | review only |
| School actions | Full matrix now, wired as code lands | #7 to #17 each call a key that already exists | each feature adds its own |
| Denial logging | pino `warn` by ids now, #13 persists | no personal data in logs; audit table comes later | wait for #13 |
| `deputy_area_assignment` | Migrated now in #5, no UI, history rows | the deputy rule needs it; #17 builds the dialog; #38 reads history | wait for #17 |
| Worker jobs | Explicit system flag in `app.actor` | fail closed when neither member nor system | treat no member as system |

Calls left for the builder, each with its runner up:
- **No INSERT visibility policy on `case_file` and `case_person`**, because a teacher's `restricted` case is invisible until its reporter row exists; `can` has already approved the create. Runner up: a deferred check, which Postgres policies do not support.
- **Masking also covers people who were once on the case**, read from `person_added` events, because removing the reporter must not unmask them. Runner up: only current people.
- **`allowed` is computed by running `can` over every case action key**, not a separate table, so the two can never disagree.

### Known limits

- **Gapless references.** A teacher who sees AVV-12 and AVV-14 learns that some AVV-13 exists. They learn nothing else about it, and gap free numbers are 0003's promise to inspectors. Recorded, not fixed.
- **A case about the faglig leder.** The faglig leder sees every case, including a report about themselves. The way around them is the deferred Owner role (0002); until then the product says so rather than pretending otherwise.
- **Reporter masking and access requests.** Masking is a product choice. An access request under art. 15 (#44) may still have to disclose who reported, and the faglig leder decides that case by case.

### Legal basis

| Rule in this spec | Basis | Law or choice |
|---|---|---|
| Deputy lead is leader in own area, faglig leder keeps full sight | tof § 6-6 (5): faglig medansvarlig for AM146, A1, A2, A and T; the faglig leder "har likevel hovedansvaret" | law for the split; grouping by area and leader rights inside it are product choices (0002) |
| Cases hidden by default from those with no part in them | GDPR art. 5 (1) (c), art. 25 (2) | law |
| Visibility enforced in the database, refusals logged by ids | GDPR art. 5 (1) (f) | law for the goal; the mechanism is a choice |
| Reporter masked from the affected teacher | none | product choice, limited by art. 15 |
| Roles and rules from the domain research's role table | `docs/domain-research/roles-and-data.md` | the old system's behaviour, kept as product choice |
| Redaction by the faglig leder only | 0003's default | product choice |
