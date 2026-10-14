# 0011. School information and teaching offer: rationale

Back to [the spec](index.md).

## Context

The faglig leder needs one place to keep the school's legal identity and its teaching offer current (scope #15, features F-070 and F-071). Spec 0002 already designed and migrated every school column (legal name, org number, approval reference, visiting and postal address, a general contact) and designed `class_offered` for #15 to migrate. Spec 0008 moved the org number edit from the admin page to #15, and spec 0004 gave the edit to the faglig leder alone (`school.editInfo`, tof § 6-6 (1) h). What was left: which further details F-070 lists are worth storing, how the page saves, how the class offer behaves, what history #38 (the change notice) needs, and who the database lets write.

Today the app role's `school_app_update` policy lets any member of a school update its row; only the server functions keep teachers out. That was fine while only the platform edited schools, but #15 is the first school side edit, so the database backstop spec 0010 added for members is owed here too.

Compliance scope: GDPR (the contact fields may name a person; the school is controller, Grønt Lys processor under the spec 0008 agreement) and trafikkopplæringsforskriften (what a school must have and notify).

### The legal basis (faglig leder agent, 2026-10-06, from `docs/legal/`)

| Rule | What it says | What it means here |
|---|---|---|
| tof § 5-2 (2) | The application names "skolens forretningsnavn, organisasjonsnummer og faste forretningssted … samt hvilket opplæringstilbud skolen vil tilby" | Legal name, org number, visiting address and `class_offered` are the legally required details; all exist |
| tof § 5-3 (2) | The school must have an office at its fixed place of business | The visiting address is that place |
| tof § 6-6 (1) h | The faglig leder is the school's contact person towards Statens vegvesen | The leader is a member role; `contact_*` is the general contact, and the page says so |
| tof § 5-3 (6) | Written notice "straks" on closure, move, new owner, new faglig leder "eller andre forhold som har hatt betydning for godkjenningen" | Name, org number and place of business changes are logged for #38; class changes are covered by `class_offered` periods (the agent reads § 5-3 (6) as probably covering them, not confirmed) |
| tof § 5-3 (5) | Working from more than one place needs advance written notice | No separate approval is required for a branch; one address per school record, branches as separate records |
| tof § 5-3 (3) | Opening hours are notified in writing | Not in #15; a follow up |
| tof § 5-5 (4), § 5-6 (4) | 5 years for the student register and training cards | No rule covers past school details or offers; the history kept here is a product choice |
| none | Website, sub unit number, ownership type and date, owner contact, billing address, daglig leder | Not required by law |

Not confirmed in the law: whether a new org number needs a new approval, and the deadline for name, org number and class changes. The page therefore advises ("Avklar med Statens vegvesen"), never asserts.

## Options considered

### Option 1: leader only page on the existing columns, `class_offered` as designed, a narrow `school_event` log (chosen)

**Pros**: no new school columns; every legal detail covered; #38 gets class periods and the other reportable changes; the database keeps non leaders out.
**Cons**: no owner or billing fields yet; the log holds no old values.

### Option 2: the full F-070 profile

Add sub unit number, website, owner, ownership type, owner contact, ownership date and billing address.
**Pros**: matches the feature research list; no later migration if schools ask.
**Cons**: eight fields no law asks for, a longer form for every new school (and in guided setup, #47), and owner contact is more personal data to protect.

### Option 3: a full audit log of every school field

Log every section save with old and new values.
**Pros**: a complete trail; #38 could write "from X to Y".
**Cons**: stores old contact names, phones and emails forever, against data minimisation; the law asks for no history; more than #38 needs.

### Option 4: no log, #38 diffs snapshots

#38 compares the school row with what it last sent.
**Pros**: no new table now.
**Cons**: loses the date a change happened, and a change made and undone between letters vanishes; #38 would need its own snapshot table anyway.

## Rationale

The law asks for five things and spec 0002 already stores all of them, so the cheapest correct page is a set of forms over existing columns. Extra fields are easy to add later as nullable columns, while removing a field schools have filled is not; so they wait for a real need (Kasper chose this on 2026-10-06). The class offer follows 0002's design exactly, because it was built for the two readers that matter (#18 derives readiness, #38 lists periods); the overlap check and the frozen removed row keep those periods trustworthy.

The log is shaped by #38's need, not by a wish for an audit trail: tof § 5-3 (6) wants notice of changes "at once", so #38 needs to know that and when the name, org number or place of business changed. Kinds and times, with no values, give that without keeping old personal data. Class changes need no event because each period is its own row.

The new database guard repeats spec 0010's reasoning: a bug in a server function must not let a teacher rewrite the school's legal identity, so the database checks `app_actor_is_faglig_leder()` (built by 0010) on every school and class write.

### Why the school guard is a trigger, not a policy (updated 2026-10-06, found while building)

This spec first named a restrictive policy, `school_app_leader_update` (`FOR UPDATE … USING (app_actor_is_faglig_leder())`). The build showed it cannot work. Postgres checks an UPDATE policy's USING not only on UPDATE but also on `SELECT … FOR UPDATE` and `FOR NO KEY UPDATE`, and a row that fails it is simply not returned. `lockLeaderContext` (`packages/db/src/member.ts`) takes exactly that lock on the school row, and the invitee's accept (`packages/db/src/invite.ts`) calls it while the invitee is not yet an active leader: a teacher accepting, or the first leader accepting before any leader exists. Under the policy the lock would find no row and the accept would answer `not_found`.

So the guard became `school_app_guard`, a `BEFORE UPDATE` row trigger built like spec 0010's `member_app_guard`: SECURITY INVOKER, it acts only when `current_user` is `gront_lys_app`, lets the active faglig leder through, and raises 42501 for anyone else. A SELECT fires no trigger, so the lock is unaffected; the platform and owner roles are unaffected. A side benefit: the policy would have made a non leader's versioned save match zero rows, which the edge would read as `stale`; the trigger fails loudly instead, which is what a bug that slipped past `schoolHandler` should do.

The guard needs no "nothing changed" exception (`member_app_guard` lets an UPDATE through when it leaves the guarded member columns alone): the only app role UPDATE of `school` is the leader's section save, and the unchanged save writes nothing (AC-2).

A restrictive policy split across its two clauses would also work: `FOR UPDATE TO gront_lys_app USING (true) WITH CHECK (app_actor_is_faglig_leder())`. USING passes, so the lock sees the row, and WITH CHECK raises 42501 on the write. It lost to the trigger for two reasons. First, its correctness hangs on that split: a reader who "tidies" it into `USING (app_actor_is_faglig_leder())` silently breaks every invitee's accept, and no error points at the cause. Second, the trigger matches `member_app_guard`, so both app role guards read the same way.

The guard does not also check `OLD.id = app_school_id()`. The `school_app_update` policy (`USING (id = app_school_id())`) already limits the app role to its own school row before any trigger fires, so the check would add nothing.

### Sub decisions

Kasper confirmed the field set, who reads the page, class dates, the wrong class undo, the log's shape and the org number dialog on 2026-10-06; the rest are recommendations.

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| Field set | Existing columns only | covers the law, smallest form | add owner name and type |
| Page shape | One page, five sections, a save each | the scope asks for section saves; one URL for guided setup (#47) to link | a page per section |
| Who reads the page | Faglig leder only (`school.viewInfo`) | matches the people page; #18 can widen it | every leader role read only |
| Concurrency | `school.version` per save | the existing pattern (`renameSchool`) | a version per section (new columns) |
| Org number change | A confirm dialog with an "avklar" note | F-070 asks for a confirmation; the new approval question is unconfirmed | block until a reason is given |
| Addresses | All three or none, a DB check | a half address is useless on #38's letter | each field free |
| Postal same as visiting | A copy button, not a link | no extra column or sync rule | a `postal_same` flag |
| Phone | Spaces removed, `+` and 8 to 15 digits | Norwegian and foreign numbers | `libphonenumber` (a dependency for one field) |
| Class dates | Not after today (Oslo) | records what happened; planned changes are not tracked | allow future dates |
| Re adding a class | A new row; its start not before the last removal | periods never overlap for #38 | reopen the old row |
| Wrong class added | Removed with a reason, never deleted | keeps the trail honest | delete within a grace period |
| TEA date | Settable, changeable and clearable while current | a leader can fix a typo | set once only |
| Event kinds | Legal name, org number, place of business | the § 5-3 (6) changes; approval reference is Statens vegvesen's own data | log all sections |
| Old values in the log | None | data minimisation; #38 states the new value | old and new values |
| School guard mechanism | The `school_app_guard` trigger | an UPDATE policy's USING also hides the row from the invitee's `FOR NO KEY UPDATE` lock; a trigger does not fire on a SELECT | a restrictive policy `USING (true) WITH CHECK (app_actor_is_faglig_leder())` (works, but one "tidy up" of USING breaks every accept) |
