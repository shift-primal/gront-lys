# 0002. Data model and tenancy: rationale

Decision record for [index.md](index.md). `/develop` does not read this file.

## Context

Grønt Lys is sold to many Norwegian driving schools. Each school is a separate data controller under GDPR, and Grønt Lys is their processor for what the school records. For accounts and sign in security Grønt Lys is itself the controller (added by the 2026-09-29 amendment). Records include teachers' health certificate dates, deviations naming teachers, and pseudonymous student references. One school seeing another's data would be a reportable breach, and the scope names this model "the costliest thing to redo".

The legal frame shapes the model directly (see *Legal basis* below). Trafikkopplæringsforskriften § 5-3 requires every driving school to have a faglig leder, and § 6-6 lists the faglig leder's duties, including written documentation of the guidance and control of every teacher. Statens vegvesen approves the school (§ 5-2) and its teachers, and its TEA system holds the school's approved class offer. Schools report changes to Statens vegvesen themselves (§ 5-3).

A person can work at two schools and must keep one login (F-080). The old system linked an existing account rather than duplicating it, but showed a person on several rows, one per role, which the domain research flagged. Schools also need records for people who never sign in: teachers who left years ago (bulk import, #34) and people not yet invited.

The stack is fixed by spec 0001: one Neon Postgres database (18.6, Frankfurt), Drizzle with `pg` through Neon's PgBouncer in transaction mode, a web process and a worker, and Better Auth (from #7) with its tables in the same database. Spec 0001 left two questions to this spec: how tenancy is enforced (RLS or an application filter), and whether schools use Better Auth's organization plugin or tables of our own. A check during this design found that the only database role, `gront_lys_owner`, has `BYPASSRLS` (Neon grants it to roles created in the console), and both connection strings use it today.

The builder works alone, at no fixed deadline. There will be tens to low hundreds of schools with 5 to 50 people each, so volume is small and the risk is correctness. This feature lands before sign in (#7), so the tenancy layer must be provable by tests before any route uses it.

### Legal basis

Each rule in the model and the law or authority behind it. Checked against the current text on Lovdata on 2026-09-29 (trafikkopplæringsforskriften as last amended by FOR-2026-02-25-278, in force 1 March 2026). The first draft took its paragraph references from the domain research, and two of them were wrong, so cite Lovdata, not the domain research.

| Source | What it requires | Where it lands in the model |
|---|---|---|
| Trafikkopplæringsforskriften § 5-3, first paragraph | "Trafikkskolene må ha en faglig leder": every driving school has a faglig leder. The text is singular but never says "only one"; one per school is our reading, which § 6-6 supports ("den faglige lederen", and "Faglig leder har likevel hovedansvaret" in its fifth paragraph) | At most one `active` `faglig_leder` per school, and at most one `invited` successor (partial unique indexes). Core refuses to deactivate the only active one without an explicit "no successor" (`last_faglig_leder`) |
| Trafikkopplæringsforskriften § 6-6, first paragraph letter c, and second paragraph | The faglig leder guides and controls every teacher they are responsible for, makes a yearly plan for it, and documents the guidance and control in writing | Members are school records with composite keys, so plans (#23) and executions (#24) always point at the right school's teachers |
| Trafikkopplæringsforskriften § 6-6 second paragraph, § 5-5, § 5-6, and § 5-3 fourth paragraph | Guidance and control are documented in writing. The student register (elevfortegnelse) and training cards (opplæringskort) are kept for five years. The register, teaching plans and training cards are available to the inspecting authority at the school's office. No retention period is set for the guidance and control documentation | Members are never hard deleted, because that documentation names them; anonymisation keeps the row with the names removed ("Navn fjernet"); `ON DELETE RESTRICT` everywhere. A teacher attests each lesson on the training card (§ 5-6 (1)), so names are kept until 31 December five years after the member was deactivated (`retainedUntil`), and the guidance documentation, which has no period in law, follows the same rule. The law gives the five years no start date; counting from leaving is our choice |
| Trafikkopplæringsforskriften § 6-6, first paragraph letter h | The faglig leder is the school's contact person for Statens vegvesen | The faglig leder is a member role, not a free text contact field; `school.contact_*` is the general school contact |
| Trafikkopplæringsforskriften § 6-6, fifth paragraph (faglig medansvarlig) | The school may teach AM146, A1, A2, A and T without the faglig leder's competence in that class, if another teacher at the school is faglig medansvarlig for it, with teaching rights and at least 3 years of teaching practice in that class. The faglig leder keeps the main responsibility. The rule is per class, and it does not say "at most one" | `deputy_lead` role now; `licence_class.deputy_area` groups the five classes into `mc` (A1, A2, A), `am146` and `tractor` (T), and `deputy_area_assignment` (#17) holds one deputy per area. Grouping by area and one holder per area are our choices, not the law's; #17 revisits them |
| Trafikkopplæringsforskriften § 5-2 (approval of the school) | The school must be approved by Statens vegvesen. The application gives its business name, organisation number, fixed place of business and the training it will offer. The approval is registered in the TSK register | `school.approval_reference` stores the approval; `org_number` identifies the legal entity (not unique, since branches may share one) |
| Statens vegvesen: approval of teachers | Teachers are approved per class by the road authority | Authorisations (#17) and approvals (#40) hang off the school's own `member`, never off the global account |
| Statens vegvesen: TEA holds the approved class offer | "The school's own tick is a claim; TEA is the truth" | `class_offered.tea_confirmed_on` records when the faglig leder saw the class in TEA; readiness (#18) derives the state instead of storing the school's claim |
| Trafikkopplæringsforskriften § 5-3, sixth and seventh paragraphs (change notices) | The school tells Statens vegvesen in writing, at once, about a change of owner, faglig leder or anything else that mattered for the approval, and within two weeks when teaching staff start or leave. We read a change of classes as one of these, since the § 5-2 application names the training offered | `class_offered` keeps one row per offering period, so #38 can list what changed and when; teacher employment dates (#16) start the two week clock |
| Førerkortforskriften § 3-1, with § 3-5, § 3-16 and § 4-3 (licence classes) | § 3-1 lists the classes AM, A1, A2, A, B, BE, C1, C1E, C, CE, D1, D1E, D, DE and the national classes S and T. Some are taught split by code: AM with code 146 or 147 (§ 3-16), B with code 96 (§ 3-5, first paragraph no. 4), and B limited to automatic transmission (§ 4-3 (4); code 78 on the licence, from vedlegg 4 (førerkortkoder), which the legal library does not hold). Codes 78 and 96 are licence codes, not classes in § 3-1. Trafikkopplæringsforskriften splits AM the same way (chapters 10 and 13) | `licence_class` is one global seeded table of the 19 teaching units a school can offer (the classes, with AM split into AM146 and AM147, plus B78 and B96), not a per school list. B1 (only by exchange) and AM code 145 have no training chapter, so they are left out |
| GDPR (personvernforordningen), Norwegian law through personopplysningsloven § 1 | Each school is a controller; Grønt Lys is the processor for what the school records (article 28). Trafikkopplæringsforskriften § 32-3 also names the school as controller for data Statens vegvesen discloses to it. For accounts and sign in security Grønt Lys decides purpose and means, so it is the controller there (article 4 (7), articles 24 and 25) | Only the login is shared across schools; all personal facts are per school; the platform role can read account emails but never names (`platform_user`, `platform_member`), and can only create or withdraw a faglig leder invite in an open school with no active leader (article 28 (3)(b), article 32) |
| GDPR article 9 | Special care for data concerning health | Health certificate dates live in `teacher_health`, apart from the profile |
| GDPR article 15 | Right of access | Per school member rows give #44 one place to gather what a school holds about a person |
| GDPR article 17(3)(b) and article 5 (1)(e) | Erasure yields to a legal obligation to keep records, and data is not kept longer than needed | Anonymise in place instead of deleting, which fits the written documentation duty in § 6-6, second paragraph; refused before `retainedUntil(deactivated_at)`, allowed after |
| GDPR article 4 (5) and recital 26 | Data that can be linked back to a person with extra information is pseudonymised, and is still personal data | Our "anonymised" member keeps its id, role and dates, so the spec calls it pseudonymised and the UI never says "deleted" or "anonymous" |
| Trafikkopplæringsforskriften § 5-5 (4) and § 5-6 (4), § 5-3 (4), § 5-11 (5); GDPR article 28 (3)(g) | The student register and training cards are kept five years "uavhengig av om trafikkskolen ... er avviklet", and must be available to the inspecting authority; the owner and the faglig leder must hand over what Statens vegvesen asks for. The processor's contract says what happens to the data when the service ends | A closed school opens read only for its active faglig leder, and the purge job waits until `retainedUntil(closed_at)` has passed |

Notes from the Lovdata check:
- Deviations and meeting minutes are the school's own routines (the old system has them), not a duty in trafikkopplæringsforskriften.
- Lovdata names the register for school approvals the TSK register (§ 5-2, fourth paragraph). The name TEA, for the system that holds the approved class offer, comes from the domain research and is not in the regulation. Confirm it with Statens vegvesen before user facing text names it.
- The regulation has two stale cross references today: § 6-6 letter j points to the faglig medansvarlig "etter fjerde ledd", which is now the fifth paragraph, and § 5-3 points to § 6-14 for approval of the faglig leder, which is repealed.

## Options considered

### Option 1: Shared tables, application filter only

Every school table has `school_id`, and a `withSchool` helper adds `where school_id = ?` to queries. The app keeps using the owner role.

**Pros**:
- The fewest moving parts: one role, one connection string, no policies.
- Easy to debug; queries do exactly what they say.

**Cons**:
- One missed filter in any query, report or worker task leaks another school's data, and nothing catches it but review.
- A foreign key can still point at another school's row.

### Option 2: Shared tables, Postgres RLS on a role that cannot bypass it, scoped helpers, composite foreign keys (chosen)

The same tables, plus forced RLS policies keyed on a transaction local setting. The app connects as a role without `BYPASSRLS`, helpers set the context, and composite keys make links across schools impossible.

**Pros**:
- The database refuses the leak even when code forgets. It fails closed with no context set.
- The same guarantee covers the web, the worker and future report code.
- The catalog test makes tenancy a CI rule for every future table.

**Cons**:
- Three roles and connection strings, plus a runbook step for passwords.
- An extra statement per request, and every school query inside a transaction.
- Harder to debug empty results; policies are a new pattern to learn.

### Option 3: A schema per school

Each school gets its own Postgres schema with identical tables, and the connection's `search_path` picks the school.

**Pros**:
- Strong separation; a dump or restore of one school is simple.

**Cons**:
- Every migration runs once per school, and drift between schemas is a real failure mode.
- Drizzle needs its schema switched per request, and `search_path` on a pooled transaction connection is error prone.
- Cross school lists (the switcher, the worker's fan out) need dynamic SQL.

### Option 4: Better Auth organization plugin as the tenancy layer

Schools are Better Auth organizations, memberships are its `member` rows with extra fields, the active organization is stored on the session, and its access control handles roles.

**Pros**:
- A ready made invitation flow and member management API.
- Less schema of our own to write.

**Cons**:
- Every member must be a user, which rules out people without a login (import, no invite yet).
- The active organization lives on the session, so two tabs can't safely show two schools.
- Its role checks would sit beside the permission model (#5), and RLS policies and composite keys still have to be added by hand.

## Rationale

The force that decides this is the cost of a leak. A breach across schools is a GDPR incident for customers whose whole product promise is trustworthy records, and a solo builder has no second reviewer to catch a missing `WHERE`. Option 2 moves that guarantee from every query to the database, where one catalog test can prove it for every table, now and in later slices. Option 1 is simpler on day 1 but pays that back on day 180, when reports and scheduled checks multiply the queries. Option 3's per school migrations are the wrong operational load for one person, and the volume (hundreds of schools, not thousands of enterprises) never justifies them. Option 4 conflicts with two answers given in this design: people without a login, and school context in the URL.

The `BYPASSRLS` finding makes the role split mandatory rather than optional: RLS on the owner connection would protect nothing. A separate platform role lets "admin sees only school details" be a grant rather than a promise, which matters as a processor.

Keeping identity to the login alone follows from each school being its own controller. It costs some duplicate typing for people at two schools, which is rare, and it makes anonymisation (#44) a change to one school's row.

### Sub decisions and runners up

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| Shared across schools | Login only | each school is its own controller | login plus name |
| People without login | Allowed, login linked later | backfill of leavers, not yet invited | deactivated accounts with no password |
| Roles per person per school | One membership, one role; teaching as a profile | fixes the domain research's duplicate rows; faglig leder and deputies teach too | a set of roles per membership |
| Faglig leder count | At most one `active` and at most one `invited` successor, partial unique indexes (amended 2026-09-29; it used to count both together) | the law says one; a race can't break it; a successor can be invited before the handover | app check only |
| School context | URL path `/s/<slug>` | safe with two tabs; links keep their school | on the session |
| URL key | Short slug, fixed after creation | readable; emailed links never break | slug with a redirect history |
| Landing | Last school used, stored on `user` | one click less every day, on any device | always a picker |
| Outsider or inactive member | Plain not found | never confirms that a school exists | a 403 page |
| Suspended school | Paused notice for members | members don't think it's a bug | plain not found |
| Database roles | Owner, app, platform | the admin limit is enforced by grants | owner plus app, admin on owner |
| Dev read all | Owner connection DB tools only | no code path across schools can ship | an in app local only screen |
| Worker | One job per school via `withSchoolJob` | isolation and retries per school | worker as owner |
| RLS scope | School boundary only | #5 owns roles and visibility | basic role policies now |
| Membership storage | Own `member` table | fits people without login and composite keys | Better Auth organization plugin |
| Migrated now | School, member, user, system_admin, licence_class | Tracer Bullet; later tables are designed but not built | all six tables now |
| Names | Given and family per member | sort by family name; clean anonymisation | one full name field |
| System admin marker | `system_admin` table | apart from school roles, written only by the owner | the Better Auth admin plugin role |
| Required school fields | Display name, slug, org number | provision from a phone call | all legal details |
| Org number | Not unique | branches under one company | unique |
| Addresses | Plain columns | constraints, printing on #38's letter | `jsonb` |
| School lifecycle | Active, suspended, closed | tells a pause apart from gone | one active flag |
| Member lifecycle | `no_login`, `invited`, `active`, `deactivated` plus `deactivated_at` (amendment) and `anonymised_at` | explicit states, simple checks | two states read from `user_id` |
| Role codes | English (`deputy_lead`, `teacher`, `office`), `faglig_leder` kept | matches the code base | the old Norwegian codes |
| Value sets | `text` plus `CHECK` from one `as const` array | cheap to change | `pgEnum` |
| Ids | UUIDv7 via built in `uuidv7()` | time ordered, can't be guessed, one type everywhere | bigint identity |
| Class list | Global seeded table, the full list of 19 teaching units | real foreign keys; heavy classes work | a code constant |
| Class offered | One row per offering period | history for #38 and reports | overwrite one row |
| Offer state | Derived by #18 | can't go stale | a stored column |
| Health date | Separate `teacher_health` table | #5 and #44 treat health data as a unit | a column on the profile |
| Same school links | Composite foreign keys | FK checks skip RLS | plain keys plus app checks |
| Leaving | "left" also deactivates the member | leavers lose access automatically | fully independent |
| Standard columns | `created_at`, `updated_at`, `version`, set by trigger | concurrency on every table | also created and updated by |
| Audit split | School log plus account log | each school sees only its own | one log with an optional school |
| Deleting a person | Anonymise per school once five years have passed (amendment); delete the login when unused | a teacher keeps the login at the other school | keep the login always |
| Removing a closed school | Explicit purge job, never before five years (amendment), `RESTRICT` everywhere | no accidental cascades | `ON DELETE CASCADE` |
| No active school | Friendly dead end page | still reaches account settings | sign them out |
| Tenancy proof | Catalog test plus leak tests in CI | a new table without a policy fails CI | leak tests only |

Decided by the architect without a separate question (the runner up in brackets):
- **Explicit grants per migration, no default privileges** [default privileges for the app role]: a forgotten grant fails the catalog test instead of silently widening access.
- **`nullif(current_setting(...), '')`** in the context functions [plain `current_setting`]: pooled connections report `''` after an earlier local set, which would make the uuid cast throw.
- **Account read path only while no school is set** [always allow own member rows]: otherwise your own member row from school B would show up inside school A.
- **Integration tests use separate `TEST_DATABASE_URL*` names on a schema only `test` branch** [reusing `DATABASE_URL`]: tests can't touch dev or production data, and no personal data is copied into testing.
- **Closed school resolves to not found** [a "closed" page]: the customer has left, so there is nothing for members to do there. Amended 2026-09-29: still true for everyone except its active faglig leder, who gets read only access.
- **Landing ignores suspended schools** [landing on a paused page]: the switcher (#14) still lists them as paused. Amended 2026-09-29: when the account has no active school, landing falls back to the one suspended or read only school.

Settled after the cross check (the runner up in brackets):
- **Platform reads members through a view without names, and writes names on insert** [column level SELECT grants on `member`]: Drizzle's default `select()` asks for every column, so a column grant would fail at runtime. The view removes the columns, so no platform query can ever ask for them.
- **Named constraints plus `mapConstraintError`** [catching errors ad hoc in each write]: one place turns `23505`, `23503` and `23514` into typed results, keyed on the constraint name.
- **Slug and org number checked in the database too** [core validators only]: the platform role is the only writer, and a bug there would otherwise leave bad data with no backstop.
- **Unique index on `lower(email)`** [trusting the lowercasing in code]: one login per real email is what AC-1 rests on.
- **"Left" deactivates the member in core code, not a trigger** [a trigger across tables]: the coupling stays visible and testable in one write function.

### Amendment of 2026-09-29 (legal review)

The [legal review](../../reviews/2026-09-29-feat-data-model-tenancy-faglig-leder.md) of the built feature found that the spec promised more than the grants delivered (the platform could read names, and could make itself a member of any school), that the model let a school drop its only faglig leder and let anyone anonymise anyone at any time, and that a closed school became unreadable although the law keeps its records for five years after it stops. The fixes stay inside this spec, because they change its tables, grants and core rules, not a later feature.

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| What the platform reads on `user` | `id`, `email`, `email_verified`, `created_at`, through the view `platform_user` | support must tell accounts apart and #10 finds accounts by email; names stay hidden, so AC-9 can be kept honestly | ids and flags only, with a function that turns an email into an id (the architect's pick, see below) |
| Platform writes | Insert and update only a `faglig_leder` in `no_login` or `invited`, only while the school has no active leader; no update on `user` | a person becomes active only by accepting with their own login, so the operator cannot enter a school that has a leader | insert only, with revoke through the owner CLI |
| Losing the last faglig leder | Refuse by default (`last_faglig_leder`), allow with an explicit `noSuccessor`, and make it loud in #18 and #38 | the law requires a leader, but a leader can vanish without notice and the record must be able to say so | a hard block with handover as the only way out |
| How the platform policy checks "has a leader" | `school_has_active_faglig_leder()`, a `SECURITY DEFINER` function | the policy never depends on the platform's own grants or on reading other rows through RLS, and it returns only yes or no | a subquery on `member` inside the policy |
| Retention before anonymising | Until 31 December of the fifth year after `deactivated_at`, in Europe/Oslo | the training cards a teacher attests are kept five years (§ 5-6); year end is easy to say and gives one clean up date a year | three years; a per school setting |
| Retention start | A new `member.deactivated_at` column, set by the transition | the database can check it matches the status, and nothing else holds the leaving date for an office member | a `retainUntil` value the edge passes in, computed from elsewhere |
| Leavers who never had a login | `deactivated` with no `user_id` (the login check is relaxed) | one status for everyone who left, so one retention rule | keep them `no_login` and add a separate "left" flag |
| Closed schools | Read only for the member who is its active faglig leder, by `SET TRANSACTION READ ONLY` | the database refuses every write on every table, now and later, with one statement; export waits for #37 and #44 | export at closing, then locked with access only through support |
| Stale successor invites | `invited_by_member_id`; an accept runs as a handover only when the current active leader made the invite (added after the cross check) | otherwise a platform invite left waiting could displace a leader who became active later | expire invites when a leader becomes active |
| Locking leader changes | Lock the school row `for no key update` | also serialises the case with no leader, where locking leader rows locks nothing | rely on the unique indexes alone |
| Closed is final | A `BEFORE UPDATE` trigger on `school` | the platform has UPDATE on `status`, and a reopened school would skip the read only rule | a platform policy `WITH CHECK` (would not bind the owner) |
| Successor approval | Warn in the handover flow, never block, until #40 records approvals | the app cannot know Statens vegvesen's approval yet (trafikklærerforskriften § 5) | a required "approved" tick stored on the member |
| Handover | `handover` turns the old leader into a `teacher`, still active | the old leader keeps the handover notes and can leave later as an ordinary teacher | deactivate the old leader in the same step |
| Successor invite | Allowed beside the active leader; accepting it runs the handover | you invite your replacement as leader and switch on the day they accept | the successor first joins as teacher, then swaps |
| The word "anonymise" | Kept in code; the spec says pseudonymised; the UI says "Navn fjernet" | honest about GDPR article 4 (5) without renaming columns that are built | rename to `names_removed_at` everywhere |
| Landing with only a suspended school | Land on it, which shows the paused notice | AC-5 and AC-8 now give the same answer | a separate `paused` landing kind |

The architect recommended hiding `email` from the platform too, with a function that returns only the id for a given email. You chose to keep `email` readable. That works, and it makes support easier, but you should consciously accept the cost: the operator can join an email to a school and a role, and an email often names its owner. The spec now says so in AC-9, in the Security model, and in the wording for schools, so the promise and the grants agree. If a customer or the data processing agreement later asks for more, moving to the function is a small migration (drop `email` from `platform_user`, add the function).

### Second amendment of 2026-09-29 (PR #2 review)

The PR #2 review of the first amendment found four gaps in the leader rules. Each one left a state that nobody could get out of, or a rule that held only if the code took one path:
1. A leader invites a successor, then hands over to an active teacher instead. The invite still names the old leader, so it can never be accepted, and it holds the one invite slot, so the new leader cannot invite anyone.
2. A leader invites a successor, then leaves with "no successor". The platform policy only touched invites with no `invited_by_member_id`, and the invite slot was taken, so if no active member was left, nobody could withdraw it or invite anyone else.
3. With no leader and an invite waiting, a former leader is reactivated. The invite becomes impossible to accept, and the platform can no longer touch the school.
4. A closed school was read only only because `withSchool` switched the transaction. Any other path that set the context could write to it.

The fixes stay in this spec for the same reason as the first amendment: they change its policies and core rules. The review's two minors, parked as known limits after the first amendment, are folded in because they sit on the same policies.

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| Handover while the leader's own invite waits | `handover` returns a third change that withdraws it | the leader made that invite and just chose someone else; the new leader gets the slot free | refuse with `successor_invite_pending` until the leader withdraws it |
| Invite left behind by a leader who left | The platform may withdraw or relink any leader invite in an open school with no active leader (`using` drops `invited_by_member_id is null`, `with check` keeps it) | keeps the natural path (the successor accepts after the leader had to leave early) and gives the operator a way out | leaving with `noSuccessor` withdraws the invite; or clears `invited_by_member_id` so it becomes a platform invite (loses who invited) |
| Reactivating a former leader while an invite waits | Refuse with `faglig_leder_invite_pending` | somebody chose that invitee on purpose; cancelling it should be its own visible step | reactivate withdraws the invite in the same transaction |
| Where "a waiting invite is always live" is kept | Core plus tests | the same place as the last leader rule; #5 closes direct row edits | a constraint trigger on `member` across rows |
| Closed school read only in the database | Restrictive RLS policies for INSERT, UPDATE and DELETE on every school table, added by `schoolTable`, checked by the catalog guard | binds the app role on every path and every future table, and leaves the owner free for the purge | a `BEFORE` trigger per table (would also bind the owner); or keep the rule in `withSchool` with a lint |
| Platform invite into a closed school (review minor) | Refused now, by the same closed check in the platform policies | the owner role, when it comes, is the only intended way in to a closed school | wait for the owner role |
| Owner must bypass RLS (review minor) | The catalog guard checks the owner of every `SECURITY DEFINER` function | one assertion; CI fails before a fail open policy can ship | a boot check in `assertRlsBound` (one more query at every boot) |

Decided by the architect without a separate question (the runner up in brackets):
- **`app_school_is_closed()` as a `SECURITY DEFINER` function with no argument** [a subquery on `school` inside the `member` policy]: the subquery would expand `school`'s app policy, which reads `member`, and Postgres refuses that as recursion. No argument means the app role can only ask about its own current school, never probe another id.
- **A plain subquery for the platform's closed check** [a second function]: the platform's `school` policy is `true` and reads nothing, so there is no recursion, and one function fewer to grant.
- **`pendingLeaderInviteId` on `LeaderContext`, read by one `lockLeaderContext` helper** [each caller reads it itself]: every leader change already needs the same locked read, and one helper means no caller can forget the lock or the new field.
- **Write the withdrawal first in a handover** [any order]: it touches only the invite index, so it can go first and never trips the active leader index.
- **Quiet zero row updates outside `withSchool`** [a trigger that raises]: that is how RLS behaves everywhere else in this model, and the normal path still gets the loud `25006`.

Settled after the cross check (the runner up in brackets):
- **The platform also cannot rename a closed school** (`school_platform_open_update`) [widen `school_closed_is_final` to every column for every role but the owner]: the same pattern as the app rule, and the trigger stays about status alone.
- **The platform takes the school lock before touching a leader invite** [rely on the active leader withdrawing a stray invite]: policies cannot lock, so without it a platform invite can commit beside a reactivation. Withdrawal by the leader stays as the backstop.
- **`lockLeaderContext` returns `not_found` when the lock finds no row** [return an empty context]: under the open school rule a closed school locks zero rows, and an empty context would read as "no leader, no invite".
- **`handover` refuses an `invited` incoming that is not the waiting invite** [trust the caller]: two inputs that must agree are checked where they meet.
- **The catalog guard checks the kind, command and expression of each policy** [presence of any app policy]: a restrictive `using (true)` would otherwise pass.

