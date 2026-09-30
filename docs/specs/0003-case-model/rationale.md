# 0003. One case model: rationale

Back to [the build spec](index.md).

## Context

The old system has seven kinds of case (follow ups, general deviations, TEA deviations, office reports, meetings, hospitering, vehicle actions), each with its own status words, three severity scales between them, a legacy status still shown to users, and a dashboard tile ("0 high or critical") that is wrong because it cannot count across the scales (F-087, F-008). Every later slice of the new product (the inbox #8 and #29, search #26, links #27, reports #33, and each case type from #19 to #25 and #41) reads cases. Whatever shape they share has to be settled before the first one is built, or each type grows its own again.

The record must be trustworthy. The faglig leder's guidance and control "skal dokumenteres skriftlig" (tof § 6-6 (2)), and an inspector judges that documentation by whether it could have been changed after the fact. The old system keeps an append only history per case and asks for a reason when a deadline moves or a case reopens (F-083). It also carries hidden `expected_updated_at` and `submission_token` fields to stop silent overwrites and double submits, though its conflict message was never seen (F-084). The new version keeps both promises and must make them hold even if a later piece of code gets them wrong.

The same record holds personal data. Teachers are named in cases; students must stay pseudonymous; people type health details and names into free text despite the warnings on every field. GDPR asks for minimisation (art. 5 (1) (c)), privacy by design (art. 25), special care with health data (art. 9), and correction and erasure rights (art. 16, art. 17), limited where the school has a legal duty to keep the record (art. 17 (3) (b)). A strictly append only timeline collides with erasure when the thing to erase is a mistake.

The forces on the build: a solo builder, no deadline, schools with 5 to 30 people and hundreds of cases a year (not millions), Postgres with forced RLS already in place (spec 0002), a functional core that must stay free of I/O, and a Tracer Bullet approach that wants a thin real thread first. Most of what this spec decides is product choice, not law: the legal index lists deviations as cases, severity scales, triage and meetings as choices the law never makes (`docs/legal/index.md`, "Not in the law"; in the law "avvik" is only a breach Statens vegvesen orders corrected, tof § 5-12 (1)).

## Options considered

### Option 1: One spine table, JSON sections checked in core, one guarded event table

`case_file` holds the shared fields; each type's own content lives in `case_section` rows as JSON validated by the type's Zod schema, or as entries on the timeline; `case_event` is the only history, append only by trigger and grants. Types are declarations in a core registry, and the database checks the triples, reasons and append only rule it can express.

**Pros**:
- A new type needs no hand written table or SQL, only a declaration and a generated CHECK change.
- The inbox, lists and search read one table with one stage set and one severity scale.
- Sections as rows give per section versions and let #5 hide a section whole.
- The strongest promises (append only, valid steps, reasons) are enforced in the database for every role.

**Cons**:
- Type specific fields in JSON have no database constraints or cheap indexes; anything filtered on must move to the spine.
- Schemas must change additively, since old snapshots stay on the timeline.
- Validation of section content lives only in core; a raw SQL write could store content the schema would refuse.

### Option 2: One table per case type

Each type gets its own table with its own columns and status column (the old system's shape, made cleaner), plus a shared timeline table keyed by type and id.

**Pros**:
- Every field is a real column with real constraints and indexes.
- Each type can be designed and changed without thinking about the others.

**Cons**:
- Every cross type read (the inbox, search, "high or critical", reports) is a `UNION` over all tables, rewritten each time a type is added.
- Shared rules (stages, severity, reasons, freeze, conflicts) are copied per table and drift, which is exactly the old system's failure.
- A timeline keyed by `(type, id)` cannot have a real foreign key to its case.

### Option 3: Spine table plus a typed detail table per type

`case_file` as in option 1, plus one 1:1 table per type (`tea_deviation_detail`, `meeting_detail`, …) with typed columns for that type's fields.

**Pros**:
- Shared reads stay on one table, and type fields still get real columns and constraints.
- Filtering on a type field (the TEA discovery date) is a plain indexed join.

**Cons**:
- Every type is a hand designed migration and a join everywhere its fields are read.
- Wide tables of optional columns, since most fields belong to one step or one section.
- No natural home for per section versions or per section visibility (hospitering voices, the meeting's private note); those would need a second mechanism anyway.

### Option 4: Event sourcing

The timeline is the only stored truth; the case's current state is rebuilt from its events (a projection) on read or into a derived table.

**Pros**:
- History and state can never disagree; the timeline is complete by construction.
- Any past state can be replayed for an inspector.

**Cons**:
- Every read needs a projection, and every projection change needs a rebuild; a solo builder carries the tooling alone.
- Redaction, which GDPR needs, breaks replay unless every event is designed to survive losing its body.
- Unique numbers, conflict checks and RLS on a projection all need extra machinery that plain rows get for free.

## Rationale

Option 1 fits the forces best. The whole point of F-087 is that cross type reads are simple and rules are shared; option 2 recreates the old system's seven vocabularies by design, and option 4 trades that simplicity for projection machinery a solo builder would operate forever, with redaction fighting replay. Between 1 and 3, the deciding force is where type specific content actually sits: in sections written by different people (the observer's observation, the teacher's reflection, the leader's note, minutes), with different visibility, saved one section at a time. Option 3 gives those fields columns but no section boundary, so per section saving and hiding would need a second mechanism on top. Option 1 makes the section the unit, which is what #5 and #6 need. Its real cost, no constraints on JSON fields, is contained by one rule: anything the inbox, a list or a check filters on goes on the spine through `/architect`, never inside a section.

The timeline is one table rather than history per section because an inspector reads a case as one story, and because the append only guarantee is easiest to prove on one table: one trigger, one grant set, one catalog rule. Making it bind the owner too (like `school_closed_is_final` in 0002) means a careless migration or a dev tool session cannot quietly rewrite evidence; the cost is that a deliberate fix needs a reviewed migration, which is the right friction. Redaction is the single exception because GDPR does not allow the alternative: correction entries alone would keep mistyped health data forever, and "delete the row" would break the record. Blanking the text and keeping a visible marker satisfies both the documentation duty (tof § 6-6 (2)) and art. 17 as limited by art. 17 (3) (b).

The smaller calls follow the same forces:
- **Stages** are four because "who must act" comes from the owner and the section writers, not a stage; a `waiting` stage would overlap with steps and split the inbox logic.
- **Severity** has four levels and is optional per type, since meetings have none.
- **References** are a type prefix and a per school, per type counter (AVV-17): short to say out loud, searchable, and gap free because the counter increments in the create transaction, which a Postgres sequence cannot promise.
- **One owner** is always set, so the inbox never needs an "untriaged, anyone" rule.
- **People** are members only; students and outside parties stay pseudonymous text inside sections (art. 5 (1) (c), art. 25), which keeps them out of the purge and access problems.
- **One class** per case covers every type except a cross class meeting, which leaves it empty.
- **Conflicts** use the `version` column `schoolTable` already provides, per case and per section, with the events since the user's last view as "here is what changed". Locking would strand sections behind closed laptops, and last write wins would lose text.
- **Double submits** reuse the "pass ids in" rule from `AGENTS.md`: the id made when the form opens is the idempotency key, so no token table is needed.
- **Due dates** are calendar dates in Europe/Oslo, matching how 0002 stores dates and how people read "within four days".
- **Deletion** is never done by the app: a mistaken case is cancelled with a reason, which keeps the reference numbers without gaps an inspector would ask about.
- **Tracer bullet**: #4 builds the spine with one real type and no UI, the same shape as #3, and `case_link` waits for its first caller.

Some calls were left for the builder, each with its runner up:
- **The redaction guard is a trigger plus column grants**, not a `SECURITY DEFINER` function the app calls. The trigger binds every role and every path, including a future one that forgets the function; a definer function would add another object to the catalog guard's definer rules with no extra protection.
- **The timeline order is `(created_at, id)`**, not a per case sequence number. A sequence would need a counter row per case, locked on every note, which is exactly the contention notes should avoid.
- **Payload sizes are capped at 64 KB per section and snapshot** instead of left open, so a pasted document cannot bloat every snapshot. That is far above any real minutes.
- **`case_person` may be deleted by the app** (with a `person_removed` event) rather than soft removed with `removed_at`. The event is the history; a `removed_at` column would pollute every "cases about me" query.
- **Redaction is recorded on the event itself**, not as a separate `redacted` event. The marker sits where the text was, which is where a reader looks. A separate event would duplicate the who, when and why.

### Legal basis

| Rule in this spec | Basis | Law or choice |
|---|---|---|
| The timeline is append only and complete | tof § 6-6 (2): "Gjennomført veiledning og kontroll skal dokumenteres skriftlig" | law for guidance and control; the same promise extended to every case is a product choice |
| Cases as a model, stages, severity, triage, meetings, follow ups | `docs/legal/index.md`, "Not in the law" | product choice |
| No student or outside person table, pseudonymous references | GDPR art. 5 (1) (c), art. 25 | law |
| Redaction of mistyped health data or names | GDPR art. 9, art. 17 (1) (d) (unlawful processing), limited by art. 17 (3) (b) | law |
| Correction entries and section saves as rectification | GDPR art. 16 | law |
| Cases kept until the school purge | follows spec 0002's five year floor (tof § 5-5 (4), § 5-6 (4)) until #44 decides more | product choice resting on 0002 |
| Reasons for moved deadlines, reopen, cancel | the old system's rule (F-083), which makes the record explainable to an inspector | product choice |
