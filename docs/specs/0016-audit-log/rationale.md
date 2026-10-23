# 0016. Audit log: rationale

## Context

Scope #13 asks for a school wide, append only log of who did what and when (F-067), kept five years, searchable and filterable, that shows the next deletion date. Earlier specs prepared for it without building it: spec 0010 added `member_event` (every people change), spec 0011 `school_event` (changes Statens vegvesen must hear about), spec 0003 `case_event` (each case's timeline), spec 0008 `platform_event` (every admin write), spec 0006 `account_event` (sign ins, failures, resets, and since spec 0014 two factor and step up). Each is written in the same transaction as the change it describes, stores ids and kinds only, and is guarded by an append only trigger. Several of them end with "#13 shows it and sets retention". Spec 0002 also promised an "opened the school" event written inside `withSchool` before a closed school's transaction turns read only.

The faglig leder (scope #13 runs at the GA tier) needs the log for three jobs: answering an inspector who asks who changed a record, answering a teacher who asks who looked at their card, and seeing what Grønt Lys support did to the school, since spec 0002 left a few platform powers (inviting a first leader, withdrawing a successor invite) guarded only by this log.

The law check (faglig leder agent, 2026-10-16) found no rule that requires a driving school to keep an action or access log. Trafikkopplæringsforskriften § 5-5 (4) and § 5-6 (4) keep the student register and training cards five years "uavhengig av om trafikkskolen ... er avviklet", and § 6-6 (2) requires written documentation of guidance and control with no period; none of them covers a system log. So five years is a product choice by analogy, and GDPR art. 5 (1) c and e (data minimisation, storage limitation) apply: the school, as controller, must be able to justify what is kept and for how long (art. 5 (2)). The basis is legitimate interest (art. 6 (1) f) together with the security duty of art. 32. The agent's view was that IP address and browser serve security and should be kept much shorter than the action record, that the faglig leder may see school events but sign in details belong to a security role or the person, and that a log used to watch individual employees may count as a monitoring measure (kontrolltiltak) under arbeidsmiljøloven chapter 9 (unverified: Lovdata and Datatilsynet could not be fetched). It also noted that the log is not the § 6-6 (2) evidence: who confirmed a control and when belongs in the plan execution records (#23, #24), not here.

Sign ins belong to the login, not to a school: one account can be a member of several schools (F-080), and `account_event` is keyed by `user_id`, readable by its owner and the platform role only. The `/s/<slug>` layout runs `openSchool` through `withSchool` on every navigation inside the school, so "opened the school" cannot simply be one row per call.

Not deciding leaves five append only tables growing forever with no reader and no retention, contradicting the five year promise the scope makes and leaving the platform's powers over a school invisible to it.

## Options considered

### Option 1: read the existing logs side by side, plus a small table for reads

The viewer is a `UNION ALL` over the existing tables, filtered to the school and the five year window, under each table's own row level policies. One new school table, `audit_event`, holds only what nothing records yet: opening the school, opening the log, opening a teacher card. Retention prunes the logs at five years through one guarded function.

**Pros**:
- History shows from day one with no backfill, and no write path changes.
- Each event stays in the table and transaction of the feature that owns it, so a new feature cannot forget to write a second copy.
- Row level policies of each source keep applying (case visibility, the school boundary).

**Cons**:
- The read is a five way union; every future event table must be added to it.
- Sources differ in shape (actor kinds, subject columns), so the projection needs care and a labels test.

### Option 2: one central `audit_event` written by every change

Every write path also writes a uniform row (actor, role, kind, object type, object id) to one table, which the viewer reads alone.

**Pros**:
- The simplest viewer query and one index.
- The actor's role at the time can be stored on the row.

**Cons**:
- Every existing write path changes, and each future one has two writes to keep in step.
- Old history needs a backfill from the source tables, or the log starts empty.
- Two copies of each fact can disagree.

### Option 3: move everything into one table

Migrate the existing event tables into one generic log and drop them.

**Pros**:
- The cleanest end state: one log, one retention rule.

**Cons**:
- The largest and riskiest change: `case_event` is the case's own history (spec 0003) and `school_event` feeds the change notice (#38), so both would need rewriting.
- A generic table loses the per table checks (roles only on `role_changed`, actor rules per kind).

## Rationale

Kasper chose Option 1 on 2026-10-16. The forces that decide it are that the source tables already exist, are written in the right transactions, and carry exactly the minimised facts the law check asked for. A second copy (Option 2) adds a consistency problem and a backfill to gain a simpler query, and a rewrite (Option 3) puts the case history and the change notice at risk for a cleaner schema nobody needs yet. The union's cost is real but contained: a labels test fails when a new kind has no words, and the build plan adds the sources one by one.

The other choices, each made on a card by Kasper:
- **Export**: PDF of a selection later with #33, where the worker's PDF pipeline lands; no CSV, because a spreadsheet of names leaves the app's control.
- **Reads**: a few key reads (opening the school, opening the log, opening a teacher card), each once per session, rather than every page view, which would bury real changes.
- **Support actions**: shown as "Grønt Lys (support)" without the admin's name, so the school sees what was done to it without sharing staff identities.
- **Retention**: five years, deleted nightly as each entry turns five, matching the job that already clears sign in data; IP and browser keep spec 0006's 90 days.
- **Sign ins**: the leader sees "opened this school" only; sign ins, failures, IP and browser stay with the person (now shown on `/konto`) and support. This keeps work at another school and security details away from the employer, which is the minimisation the law check pointed to.
- **Who sees it**: the active faglig leder only, matching today's `member_event` policy; deputies would need an area on every entry, which most kinds lack, and a person's full access request is #44.

Calls made here (recommendations, not asked):
- **Role at the time** is derived from `member_event` `role_changed` rows (the `from_role` of the first change after the entry), not stored, because it needs no new column on the existing tables and is exact for every member who joined through the app. Runner up: store `actor_role` on `audit_event` only, which would leave the other sources showing the current role.
- **Once per session** is a partial unique index plus `on conflict do nothing`, so two tabs or two calls at once still record one row. Runner up: once per Oslo day, which misses a second person on a shared computer.
- **Recording in `runSchoolAction`**, after the two factor and step up gates and the permission check, in the same transaction as the read: it never records a refused or gated read, and needs no change to `withSchool`. A closed school records nothing, because spec 0002 AC-22 refuses every app insert there; carving an exception (a definer insert function) would weaken that rule for the one reader a closed school has. Runner up: a callback inside `withSchool` before the read only switch, which runs before the gates.
- **Pruning through a definer function** called by the existing nightly job on the platform role: the worker has no owner connection (spec 0002), the function computes its own cutoff from the database clock and the triggers refuse anything younger than five years, and one job keeps one Sentry Crons monitor. Runner up: give the platform role DELETE on the four tables, which widens its power for every future bug.
- **`case_event` is not pruned**, because it is the case record itself; its retention belongs with the case (#33, the closed school purge). The log only hides case events older than five years so the page matches the stated period.
- **No correlation id** (F-067 mentions one): no source table carries a request id, and the time, actor and object already tie entries together. The pino log lines carry the request for debugging.
- **No "result" column**: only successful changes are recorded; refusals stay in the redacting server log (spec 0004), which is where a security investigation looks for them.

## Amendment: reads kept one year (2026-10-21)

The GDPR research for [#120](https://github.com/shift-primal/gront-lys-app/issues/120) (point 16) questioned one period for every entry. Changes (`member_event`, `school_event`, `platform_event`) show what was done, which a school needs at tilsyn, so they keep five years. Reads (`audit_event`: opening the school, the log or a teacher card) serve security only, and `school_opened` once per session is in practice a record of when each employee used Grønt Lys. The log is probably a kontrolltiltak under arbeidsmiljøloven chapter 9, so storage limitation (art. 5 (1) e) weighs heaviest there; NSM recommends keeping security logs at least a year. Kasper chose one year for reads and for each account's own `account_event` (IP and browser still cleared after 90 days) rather than asking a lawyer, and before any school accepts the agreement, since shortening later would need a change notice ([#194](https://github.com/shift-primal/gront-lys-app/issues/194)). Migration 0040 moves the `audit_event` cutoff in both the trigger and `prune_audit_log()`; the other three logs are unchanged.

## Change of 2026-10-23: reads behind "Vis innsyn"

Every navigation in a school records `school_opened`, so on a real log the reads drowned the changes (about seven in ten rows in the demo). The critique found the log read as a dump, not as evidence ready for tilsyn. Options: a default "Område" of "Endringer" with "Alt" as one more choice, or a separate switch. The switch won: the area select keeps its one meaning (which log), and "Vis innsyn" says plainly what it adds. Turning it on records nothing (AC-6 holds), and "Innsyn og tilgang" still shows the reads alone. Nothing is hidden from the faglig leder; only the default view changed.
