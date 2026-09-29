# Review, feat/data-model-tenancy (legal fit and faglig leder fit), 2026-09-29

**Reviewed by**: Sonnet 5.5 (author on Opus)
**Scope**: 84 files, PR #1 (merge 6fe3bac vs 6fe3bac^1), read through two lenses only: the law, and what a faglig leder needs. The general code review is in `2026-09-29-feat-data-model-tenancy.md` and is not repeated here.
**Verdict**: Changes requested

## Summary

You built a tenancy spine that suits a faglig leder well: each school keeps its own person records, a teacher can exist without a login, and one login opens two schools. The legal expert's nine points are mostly right. One is a real broken promise (the platform role can read names through `user`), two more are rule gaps that will hurt a faglig leder (zero leaders allowed, anonymise with no gate), and one is a design gap (a closed school is unreadable although the law makes you keep the records five years). Two of the nine are only partly right and are marked below. I also found one thing the expert missed: the platform role can put itself inside any school.

Law and preference are kept apart. "Law" lines quote the library in `docs/legal`. "Faglig leder would want" lines are my reading of the job.

## Verification of the legal expert's points

| # | Point | Result |
|---|---|---|
| 1 | Platform can read names via `user` | Confirmed, Major (see below) |
| 2 | "Anonymised" is pseudonymised | Confirmed for the fields, Minor as long as #44 is not built |
| 3 | Anonymise allowed any time, no retention gate | Confirmed, Major |
| 4 | School can end with zero faglig leder | Confirmed, Major |
| 5 | rationale.md cites § 4-3 "fifth paragraph" | Confirmed, Nit: the automatic gearbox rule is § 4-3 (4) |
| 6 | AC-13 "official classes" | Partly refuted: AM 146 and AM 147 are named as classes in tof itself (tof § 6-6 (5), chapters 10 and 13). B78 and B96 are licence codes in fkf, not § 3-1 classes. Nit |
| 7 | Closed school purge ignores 5 year retention | Confirmed, Major, and worse than stated (see below) |
| 8 | Only "processor" is described | Confirmed for account data, Minor |
| 9 | `deputy_lead` is school wide, medansvarlig is per class | Confirmed, but the spec already lists it as a follow up (index.md:321). Minor |

## Major

### 🟠 The platform role can read names and emails per school through `user`, `packages/db/migrations/0003_rls_grants_seed.sql:43`

**Problem**: `GRANT SELECT, INSERT, UPDATE ON "user" TO gront_lys_platform` gives full read on `name` and `email`. The platform also has SELECT on the `platform_member` view (0003:41), which carries `user_id`, `school_id` and `role`. Joining the two gives "Ola Nordmann is faglig leder at school X". `user.name` is the person's real name (Better Auth requires it, spec index.md:100 area). The test at `packages/db/tests/platform.int.test.ts:34-46` only proves names are hidden on `member`, and line 138 pins the `user` grant as INSERT, SELECT, UPDATE, so the test blesses the gap.
**Why it matters**: AC-9 (index.md:27), the platform grants row (index.md:148) and the system admin bullet (index.md:244) all say the platform "can never read member names". That is false for anyone who has an account. Law: GDPR art. 5(1)(c) and 25 (only what is needed), and art. 28 (a processor works on the controller's instructions). A faglig leder will be told "the operator cannot see who works at your school", and that is not true today.
**Suggested fix**: Replace the table grant with column grants that leave out `name` (and ideally read `email` only where the invite flow needs it). Add a test that selects `name` on `user` as the platform role and expects `42501`. Or, if the operator legitimately needs the name, rewrite AC-9 and the sales wording to say what it can see. Do not leave the spec and the grant disagreeing.

### 🟠 The platform role can make itself a member of any school, `packages/db/migrations/0003_rls_grants_seed.sql:37-39,43`

**Problem**: The platform can INSERT a `user` (0003:43), INSERT a `member` on every column including `role` and `status` (0003:37), and UPDATE `member.status` and `user_id` (0003:39). So it can deactivate the sitting leader, insert an `active` member linked to an account it controls, and then open the school through `withSchool` as an ordinary member. Everything the app role can see is then visible. The expert did not raise this.
**Why it matters**: The promise "system admin sees no teachers, cases or health data" (index.md:15, 244) is kept by discipline, not by grants, which is the opposite of what the spec says it wants ("enforced by grants, not by discipline", index.md consequences). Law: GDPR art. 28 (3)(b) and 32 (only authorised access). There is no audit trail yet (#13) to make it visible.
**Suggested fix**: Limit platform INSERT on `member` to `status in ('no_login', 'invited')` with a policy `WITH CHECK`, and remove platform UPDATE of `status` to `active`. Then a person still has to accept the invite through their own login. Say in the spec that #13 must log every platform write.

### 🟠 The model lets a school end with no faglig leder, `packages/core/src/tenancy/member.ts:48-51`, index `packages/db/src/schema/member.ts:61-63`

**Problem**: The database only forces "at most one" active or invited faglig leder. `memberTransition` does not even know the member's role, so `deactivate` (and `anonymise`, line 56) works on the only leader without a check. The platform can also flip the status (0003:39).
**Why it matters**: Law: tof § 5-3 (1) says the school must have a faglig leder, and § 5-3 (6) says Statens vegvesen must be told in writing "straks" when the faglig leder changes. A compliance cockpit whose own data model can silently drop the leader is the wrong way round.
**Faglig leder would want**: a school with no leader is the first thing the product should flag, not something it allows without a sound. When you leave, you want the app to say "you are the last faglig leder, name your successor first" and to start the notice to Statens vegvesen.
**Suggested fix**: Give core a rule that takes the member's role and the school's leader count, and returns a typed refusal such as `last_faglig_leder` for deactivate and anonymise. Keep the "demote then promote in one transaction" handover working by checking the count at the end of the transaction. Also let readiness (#18) raise "no active faglig leder" as a red item.

### 🟠 Anonymise has no gate, and it wipes the names the guidance documentation needs, `packages/core/src/tenancy/member.ts:56-63`

**Problem**: `anonymise` is allowed from every state, at any time, on any role, and clears both names for good. Nothing checks a retention period or whether the person is still a teacher who must be guided this year. The spec's own test says "anonymises from any state" (`packages/core/tests/tenancy/member.test.ts:67`).
**Why it matters**: Law: tof § 6-6 (2) requires the faglig leder to document guidance and control in writing. The SVV 2009 clarification (docs/legal/statens-vegvesen.md) says the plan and the records must name each teacher and carry a date and content. If a former teacher is anonymised, the record for that teacher can no longer be shown to an inspector by name. GDPR art. 17 (3)(b) lets the school keep it, and art. 5 (1)(e) says do not keep longer than needed. So the rule has two sides: do not erase too early, and do not keep forever. The law sets no retention period for this documentation (rationale.md:25 says so), which means the school needs a stated, chosen period.
**Faglig leder would want**: a clear "Anonymise" button that only appears when it is safe, with the reason shown ("kept until 31.12.2031 because of the guidance log"). Today a click by mistake is final and undoable by no one.
**Suggested fix**: Add a retention date to the input of the rule (`retainUntil`, passed in with `now`) and return `retention_not_reached` before that date. Refuse anonymise while status is `active`. Record the chosen period in the spec with its reason. Until #44 lands, say in the spec that the rule must not be wired to any button.

### 🟠 A closed school becomes unreadable, but the law makes you keep the records five years, `docs/specs/0002-data-model-tenancy/index.md:180,318`, `packages/core/src/tenancy/access.ts:112`

**Problem**: Closing a school makes `schoolAccess` return `not_found` for everyone, and `withSchoolJob` refuses it (`packages/db/src/tenancy.ts:104`). The purge job text says only "once the retention from #13 and #33 allows". It never names tof § 5-5 (4) (elevfortegnelse kept five years) or § 5-6 (4) (opplæringskort kept five years), which both say "uavhengig av om trafikkskolen ... er avviklet". Section 5-3 (4) also says the register, plans and cards must be available to the inspecting authority.
**Why it matters**: Law: five years of retention after the school stops, with access for Statens vegvesen. With this design, after the school closes the only way to reach the records is the owner connection, and nobody is named to answer an inspector. GDPR art. 5 (1)(e) and art. 28 (3)(g) also say what happens to the data when the service ends. The purge job could delete data the law says must stay.
**Faglig leder would want**: when you shut the school down (or sell it), a clear "export everything, then we keep a read only copy for five years" path, and a named person who can open it.
**Suggested fix**: Add the two paragraphs to the purge rule as a hard floor of five years after `closed_at`, and design a read only "closed" access (an export or an owner role with an audit line) before `closed` becomes terminal. Decide who is controller for the closed school's records.

## Minor

### 🟡 "Anonymised" members are pseudonymised, and the word will confuse the faglig leder, `packages/core/src/tenancy/member.ts:56-63`, `packages/db/migrations/0004_anonymised_member_has_no_names.sql`
**Problem**: After anonymise, `id`, `school_id`, `role`, `created_at` and `anonymised_at` stay, and the `id` is what all guidance records point at. In a school of four, "the only faglig leder who was deactivated in 2027" points to one person.
**Why it matters**: Law: GDPR art. 4 (5) and recital 26: data that can be linked back using extra information is pseudonymised, and is still personal data (so art. 15 to 17 still apply). The cleaner claim is "names removed, the record kept". Faglig leder view: "Slettet bruker" (index.md value sourcing) says deleted, while the data is only hidden. The teacher can still ask for access to what remains.
**Suggested fix**: Rename the concept in code and UI ("names removed", `names_removed_at`) or keep the word and explain it in the spec. Do not promise "anonymous" to schools or teachers.

### 🟡 Handover only works if the successor already sits in the school, `docs/specs/0002-data-model-tenancy/index.md:178`, `packages/db/src/schema/member.ts:61-63`
**Problem**: The unique index counts `invited` as well as `active`. So a new faglig leder cannot be invited as faglig leder while the old one is still active. The successor must first join as teacher (or deputy), accept, and then swap roles in one transaction. `memberTransition` has no role change action to model this, and the app role has UPDATE on every `member` column (0003:22).
**Why it matters**: Faglig leder would want: "invite my replacement as leader, and switch on the day I step down, without a gap and without losing my own access to the handover notes". Law: the change must be notified at once (tof § 5-3 (6)), so the switch date matters.
**Suggested fix**: Add a `handover` action to core (both role changes and the date, in one result) and decide whether an invited successor may hold the role beside the old leader for a set overlap. Also refuse a role change made straight on the row by an ordinary member (the #5 job, note it in the spec).

### 🟡 `deputy_lead` is school wide, but the law makes the medansvarlig per class, `packages/db/src/schema/member.ts:26`, `docs/specs/0002-data-model-tenancy/index.md:321`
**Problem**: tof § 6-6 (5) makes a teacher faglig medansvarlig for one class (AM146, A1, A2, A or T) with 3 years of practice in that class. `deputy_lead` is a role for the whole school, and the planned `unique (school_id, area)` allows only one per area. Already on the spec's follow up list, so this is a reminder, not a surprise.
**Why it matters**: Law: the rule is per class and does not say "at most one". Faglig leder view: the name "deputy lead" sounds like a stand in when you are away. That is not what the law describes, and a role of that name will attract school wide permissions in #5.
**Suggested fix**: Keep the role only as a label for "has a medansvarlig assignment", drive permissions from the per class assignment, allow more than one per area, and call it "Faglig medansvarlig" in the Paraglide message.

### 🟡 Grønt Lys is the controller for the login data, not only a processor, `docs/specs/0002-data-model-tenancy/index.md:241`, `docs/specs/0002-data-model-tenancy/rationale.md:7,33`
**Problem**: The spec says the schools are controllers and Grønt Lys the processor, full stop. For `user` (name, email, sign in events, `last_school_id`, the planned `account_event`) Grønt Lys decides purpose and means.
**Why it matters**: Law: GDPR art. 4 (7) and art. 24 to 26. It needs its own privacy notice and a lawful basis for the account data, and the data processing agreement must say which data is which. This also softens, but does not remove, the platform name finding above.
**Suggested fix**: Add one paragraph to the compliance scope: processor for member records and school data, controller for accounts and sign in security.

### 🟡 A teacher's approvals and etterutdanning are per person, but stored per school, `docs/specs/0002-data-model-tenancy/index.md:96-104` (Data model note, `teacher_health` and later authorisations)
**Problem**: The teacher's approval, class rights and the 35 hours of etterutdanning follow the person, not the school (tlf § 18 to § 25). The design keeps names, health dates and (later) authorisations only per `member`. A teacher at two schools is typed twice and the two copies can disagree.
**Why it matters**: Faglig leder view only, the law does not require a shared record. It is rare, and the spec accepts the trade off, but the faglig leder is the one who must answer "is this teacher still qualified" (tof § 6-6 (1) f). Two copies of a health certificate date is where that answer goes wrong.
**Suggested fix**: Decide now (before #16) whether approvals live on the account with a per school "I share this with school X" consent, or stay per school and show a warning when the same account has different dates at two schools.

### 🟡 A faglig leder at only a suspended school lands on "no active school", `packages/core/src/tenancy/landing.ts:16-21`
**Problem**: `landingTarget` keeps only `active` schools, so a suspended school never reaches `paused`. The user sees "no school".
**Why it matters**: Faglig leder view: you would think your account is gone. AC-8 says this is intended, but AC-5 gives `paused` for the same case, so the two rules give different words.
**Suggested fix**: Return the paused school as its own landing kind when it is the only one.

## Nits

- ⚪ `docs/specs/0002-data-model-tenancy/rationale.md:32`, "§ 4-3, fifth paragraph": § 4-3 has four paragraphs. The automatic gearbox rule is § 4-3 (4).
- ⚪ `docs/specs/0002-data-model-tenancy/index.md:31`, AC-13 "the 19 official classes": say "19 teaching units". AM 146 and AM 147 are classes in tof, but B78 (code 78) and B96 (code 96) are licence codes in fkf, not § 3-1 classes. Also `packages/db/migrations/0003_rls_grants_seed.sql:47` says "førerkortforskriften's classes", which is the same slip.
- ⚪ `packages/db/migrations/0003_rls_grants_seed.sql:47-67`, label `'Klasse B med kode 78 (automat)'` is fine for the school, but check the wording against what Statens vegvesen shows in TSK before it reaches the UI.
- ⚪ `docs/specs/0002-data-model-tenancy/index.md:178` and `member.ts`: the role name `office` has no legal basis and no faglig leder would guess what it maps to. The Norwegian label should say "Kontor" and the doc should say what it may see.
- ⚪ tof § 5-3 (9) makes the owner responsible for letting the faglig leder do the job. There is no owner or daglig leder role in the model. Not needed now, but a small school's owner is often not a teacher and will want a way in.

## Strengths

- Members are per school and can have no login (`no_login`), so a faglig leder can track teachers who never sign in. That is exactly how a small school works.
- One login for two schools, with a private picker and `last_school_id`, fits a teacher or faglig leder who works at two schools.
- `never hard delete` plus `ON DELETE RESTRICT` everywhere protects the guidance documentation that tof § 6-6 (2) asks for.
- The legal library is cited per rule in rationale.md, the earlier § 5-3 and § 6-6 mistakes were already fixed, and the stale cross references in the regulation are noted.
- Denials all look like `not_found`, which leaks nothing about which schools exist.

## Test coverage

Configured (Vitest). Unit and integration tests cover the transitions, isolation and grants well. Gaps that match the findings: no test that the platform role cannot read `user.name` (the privilege test at `platform.int.test.ts:138` pins the wide grant), no test that the platform cannot insert an `active` member, and no test for "last faglig leder cannot leave". The anonymise test asserts the "any state, any time" behaviour that finding 4 wants changed.
