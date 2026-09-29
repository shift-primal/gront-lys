# 0002. Data model and tenancy: rationale

Decision record for [index.md](index.md). `/develop` does not read this file.

## Context

Grønt Lys is sold to many Norwegian driving schools. Each school is a separate data controller under GDPR, and Grønt Lys is their processor. Records include teachers' health certificate dates, deviations naming teachers, and pseudonymous student references. One school seeing another's data would be a reportable breach, and the scope names this model "the costliest thing to redo".

The legal frame shapes the model directly (see *Legal basis* below). Trafikkopplæringsforskriften § 5-3 requires every driving school to have a faglig leder, and § 6-6 lists the faglig leder's duties, including written documentation of the guidance and control of every teacher. Statens vegvesen approves the school (§ 5-2) and its teachers, and its TEA system holds the school's approved class offer. Schools report changes to Statens vegvesen themselves (§ 5-3).

A person can work at two schools and must keep one login (F-080). The old system linked an existing account rather than duplicating it, but showed a person on several rows, one per role, which the domain research flagged. Schools also need records for people who never sign in: teachers who left years ago (bulk import, #34) and people not yet invited.

The stack is fixed by spec 0001: one Neon Postgres database (18.6, Frankfurt), Drizzle with `pg` through Neon's PgBouncer in transaction mode, a web process and a worker, and Better Auth (from #7) with its tables in the same database. Spec 0001 left two questions to this spec: how tenancy is enforced (RLS or an application filter), and whether schools use Better Auth's organization plugin or tables of our own. A check during this design found that the only database role, `gront_lys_owner`, has `BYPASSRLS` (Neon grants it to roles created in the console), and both connection strings use it today.

The builder works alone, at no fixed deadline. There will be tens to low hundreds of schools with 5 to 50 people each, so volume is small and the risk is correctness. This feature lands before sign in (#7), so the tenancy layer must be provable by tests before any route uses it.

### Legal basis

Each rule in the model and the law or authority behind it. Checked against the current text on Lovdata on 2026-09-29 (trafikkopplæringsforskriften as last amended by FOR-2026-02-25-278, in force 1 March 2026). The first draft took its paragraph references from the domain research, and two of them were wrong, so cite Lovdata, not the domain research.

| Source | What it requires | Where it lands in the model |
|---|---|---|
| Trafikkopplæringsforskriften § 5-3, first paragraph | "Trafikkskolene må ha en faglig leder": every driving school has a faglig leder. The text is singular but never says "only one"; one per school is our reading, which § 6-6 supports ("den faglige lederen", and "Faglig leder har likevel hovedansvaret" in its fifth paragraph) | At most one `faglig_leder` in status `invited` or `active` per school (partial unique index) |
| Trafikkopplæringsforskriften § 6-6, first paragraph letter c, and second paragraph | The faglig leder guides and controls every teacher they are responsible for, makes a yearly plan for it, and documents the guidance and control in writing | Members are school records with composite keys, so plans (#23) and executions (#24) always point at the right school's teachers |
| Trafikkopplæringsforskriften § 6-6 second paragraph, § 5-5, § 5-6, and § 5-3 fourth paragraph | Guidance and control are documented in writing. The student register (elevfortegnelse) and training cards (opplæringskort) are kept for five years. The register, teaching plans and training cards are available to the inspecting authority at the school's office. No retention period is set for the guidance and control documentation | Members are never hard deleted, because that documentation names them; anonymisation keeps the row as "Slettet bruker"; `ON DELETE RESTRICT` everywhere. Retention periods are set by #13 and #33 |
| Trafikkopplæringsforskriften § 6-6, first paragraph letter h | The faglig leder is the school's contact person for Statens vegvesen | The faglig leder is a member role, not a free text contact field; `school.contact_*` is the general school contact |
| Trafikkopplæringsforskriften § 6-6, fifth paragraph (faglig medansvarlig) | The school may teach AM146, A1, A2, A and T without the faglig leder's competence in that class, if another teacher at the school is faglig medansvarlig for it, with teaching rights and at least 3 years of teaching practice in that class. The faglig leder keeps the main responsibility. The rule is per class, and it does not say "at most one" | `deputy_lead` role now; `licence_class.deputy_area` groups the five classes into `mc` (A1, A2, A), `am146` and `tractor` (T), and `deputy_area_assignment` (#17) holds one deputy per area. Grouping by area and one holder per area are our choices, not the law's; #17 revisits them |
| Trafikkopplæringsforskriften § 5-2 (approval of the school) | The school must be approved by Statens vegvesen. The application gives its business name, organisation number, fixed place of business and the training it will offer. The approval is registered in the TSK register | `school.approval_reference` stores the approval; `org_number` identifies the legal entity (not unique, since branches may share one) |
| Statens vegvesen: approval of teachers | Teachers are approved per class by the road authority | Authorisations (#17) and approvals (#40) hang off the school's own `member`, never off the global account |
| Statens vegvesen: TEA holds the approved class offer | "The school's own tick is a claim; TEA is the truth" | `class_offered.tea_confirmed_on` records when the faglig leder saw the class in TEA; readiness (#18) derives the state instead of storing the school's claim |
| Trafikkopplæringsforskriften § 5-3, sixth and seventh paragraphs (change notices) | The school tells Statens vegvesen in writing, at once, about a change of owner, faglig leder or anything else that mattered for the approval, and within two weeks when teaching staff start or leave. We read a change of classes as one of these, since the § 5-2 application names the training offered | `class_offered` keeps one row per offering period, so #38 can list what changed and when; teacher employment dates (#16) start the two week clock |
| Førerkortforskriften § 3-1, with § 3-5, § 3-16 and § 4-3 (licence classes) | § 3-1 lists the classes AM, A1, A2, A, B, BE, C1, C1E, C, CE, D1, D1E, D, DE and the national classes S and T. Some are taught split by code: AM with code 146 or 147 (§ 3-16), B with code 96 (§ 3-5, first paragraph no. 4), and B limited to automatic transmission (§ 4-3, fifth paragraph; code 78 on the licence). Trafikkopplæringsforskriften splits AM the same way (chapters 10 and 13) | `licence_class` is one global seeded table of the 19 units a school can offer (the classes, with AM split into AM146 and AM147, plus B78 and B96), not a per school list. B1 (only by exchange) and AM code 145 have no training chapter, so they are left out |
| GDPR (personvernforordningen), Norwegian law through personopplysningsloven § 1 | Each school is a controller; Grønt Lys is the processor. Trafikkopplæringsforskriften § 32-3 also names the school as controller for data Statens vegvesen discloses to it | Only the login is shared across schools; all personal facts are per school; the platform role can't read names |
| GDPR article 9 | Special care for data concerning health | Health certificate dates live in `teacher_health`, apart from the profile |
| GDPR article 15 | Right of access | Per school member rows give #44 one place to gather what a school holds about a person |
| GDPR article 17(3)(b) | Erasure yields to a legal obligation to keep records | Anonymise in place instead of deleting, which fits the written documentation duty in § 6-6, second paragraph |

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
| Faglig leder count | At most one `invited` or `active`, partial unique index | the law says one; a race can't break it | app check only |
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
| Member lifecycle | `no_login`, `invited`, `active`, `deactivated` plus `anonymised_at` | explicit states, simple checks | two states read from `user_id` |
| Role codes | English (`deputy_lead`, `teacher`, `office`), `faglig_leder` kept | matches the code base | the old Norwegian codes |
| Value sets | `text` plus `CHECK` from one `as const` array | cheap to change | `pgEnum` |
| Ids | UUIDv7 via built in `uuidv7()` | time ordered, can't be guessed, one type everywhere | bigint identity |
| Class list | Global seeded table, full official list | real foreign keys; heavy classes work | a code constant |
| Class offered | One row per offering period | history for #38 and reports | overwrite one row |
| Offer state | Derived by #18 | can't go stale | a stored column |
| Health date | Separate `teacher_health` table | #5 and #44 treat health data as a unit | a column on the profile |
| Same school links | Composite foreign keys | FK checks skip RLS | plain keys plus app checks |
| Leaving | "left" also deactivates the member | leavers lose access automatically | fully independent |
| Standard columns | `created_at`, `updated_at`, `version`, set by trigger | concurrency on every table | also created and updated by |
| Audit split | School log plus account log | each school sees only its own | one log with an optional school |
| Deleting a person | Anonymise per school; delete the login when unused | a teacher keeps the login at the other school | keep the login always |
| Removing a closed school | Explicit purge job, `RESTRICT` everywhere | no accidental cascades | `ON DELETE CASCADE` |
| No active school | Friendly dead end page | still reaches account settings | sign them out |
| Tenancy proof | Catalog test plus leak tests in CI | a new table without a policy fails CI | leak tests only |

Decided by the architect without a separate question (the runner up in brackets):
- **Explicit grants per migration, no default privileges** [default privileges for the app role]: a forgotten grant fails the catalog test instead of silently widening access.
- **`nullif(current_setting(...), '')`** in the context functions [plain `current_setting`]: pooled connections report `''` after an earlier local set, which would make the uuid cast throw.
- **Account read path only while no school is set** [always allow own member rows]: otherwise your own member row from school B would show up inside school A.
- **Integration tests use separate `TEST_DATABASE_URL*` names on a schema only `test` branch** [reusing `DATABASE_URL`]: tests can't touch dev or production data, and no personal data is copied into testing.
- **Closed school resolves to not found** [a "closed" page]: the customer has left, so there is nothing for members to do there.
- **Landing ignores suspended schools** [landing on a paused page]: the switcher (#14) still lists them as paused.

Settled after the cross check (the runner up in brackets):
- **Platform reads members through a view without names, and writes names on insert** [column level SELECT grants on `member`]: Drizzle's default `select()` asks for every column, so a column grant would fail at runtime. The view removes the columns, so no platform query can ever ask for them.
- **Named constraints plus `mapConstraintError`** [catching errors ad hoc in each write]: one place turns `23505`, `23503` and `23514` into typed results, keyed on the constraint name.
- **Slug and org number checked in the database too** [core validators only]: the platform role is the only writer, and a bug there would otherwise leave bad data with no backstop.
- **Unique index on `lower(email)`** [trusting the lowercasing in code]: one login per real email is what AC-1 rests on.
- **"Left" deactivates the member in core code, not a trigger** [a trigger across tables]: the coupling stays visible and testable in one write function.
