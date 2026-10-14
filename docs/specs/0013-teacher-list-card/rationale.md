# 0013. Teacher list and teacher card: rationale

Back to [the spec](index.md).

## Context

The faglig leder needs to find a teacher and keep that teacher's professional record correct (scope #16, features F-030, F-031, F-034, F-035). Spec 0002 designed `teacher_profile` (mobile, employment status and dates, whether the teacher may edit their own contact) and `teacher_health` (the health certificate date, kept apart so it can be hidden whole) for #16 to migrate. Spec 0004 decided who may view a card (`teacher.viewCard`: the leader, and a teacher or deputy on their own) and the health date (`teacher.viewHealth`: the leader, and self). Spec 0010 built the people page for accounts, roles and access, and left the teacher list, the "no office profile" refusal and the leader's handover to #16.

What nothing decided: who sees the list, who edits each part of a card, how competences (F-035) and the TGK, TIM and first aid toggles (F-034) are stored, what happens to the health date and the login when a teacher leaves, how changes are audited, and whether the leader's handover belongs here. The scope said #16 needs no spec; the `/develop` gate found these owed and routed it to `/architect` (per the project workflow rule).

Compliance scope: GDPR (mobile, competences and the health certificate date are personal data about employees; the school is controller, Grønt Lys processor; the health date is treated as art. 9 data) and the driving school rules (who may teach what, and the start and leave notice).

### The legal basis (faglig leder agent, 2026-10-14, from `docs/legal/`)

| Rule | What it says | What it means here |
|---|---|---|
| tlf § 4 (2) b, § 18 (5) | A trafikklærer must meet the class D health requirements, and show a health certificate every five years, handed in during the last 6 months of the approval period | One date, "valid until"; "Utløper snart" from 6 months before |
| tlf § 3 (6), § 18 (7) | Telling Statens vegvesen and doing continuing education are the teacher's own duties | The school records, it does not police; the leader enters what they checked |
| tof § 6-6 (1) f, d | The faglig leder is responsible that only qualified staff teach and that teachers get the development they need | The leader edits the card; the first aid warning |
| tlf § 17 (1), tof § 8-1 (5) | TGK parts 1 to 4 and 7 (Trafikant i mørket) need a class B teacher approval, nothing more | TGK and TIM are plain toggles |
| tlf § 3 (5), tof § 6-1 (5) | First aid in TGK only by people with an instructor approval from Norsk Førstehjelpsråd | The first aid toggle warns without a current `first_aid_instructor` competence |
| tlf § 7 to § 16, § 23 to § 25 | Specialist education per class, BE and B96, cargo, safety course instructor; 35 hours general and 14 per class add on, 21 for faglig leder, per approval period | The competence kinds |
| tof § 5-3 (7) | Written notice within two weeks when teaching staff start or leave | Employment dates, the hint, and #38 later |
| GDPR art. 5 (1) c, e; art. 9; pol § 6 (1) | Data minimisation, storage limitation; health data needs a basis, employment law duties is one | Only the date, never the certificate; deleted on leave |
| none | Retention of teacher records, sick leave status, who teaches which TGK part | Product choices |

Not confirmed: whether the date alone is health data (built as if it is), and how long a Førstehjelpsråd instructor approval lasts.

## Options considered

### Option 1: leader only list, sectioned card, spec 0002 tables plus `teacher_competence`, audit in `member_event` (chosen)

A leader only list, one card per teacher with a save per section, the profile and health tables as designed (minus `sick_leave`, plus three teaching booleans), one competence table, RLS plus a guard trigger, and new `member_event` kinds.

**Pros**: smallest new surface; health stays behind two readers; one audit table per person; matches the people page and school page patterns already built.
**Cons**: deputies see nothing of other teachers; leader does all data entry; nine more event kinds on a table built for access changes.

### Option 2: fold the teacher list into the people page

Add search, filters and a card link to `/personer`, so one list serves accounts and teacher records.

**Pros**: one list of people, no second menu entry.
**Cons**: the people page lists office staff and invite states that have nothing to do with teaching, and its filters (deactivated, invites) differ from the teacher ones; mixing them makes both harder to read and test.

### Option 3: a separate `teacher_event` log

Audit card changes in their own append only table instead of `member_event`.

**Pros**: keeps `member_event` about access only; its insert policy stays leader only.
**Cons**: #13 (audit log) and #44 (access requests) then read two tables per person, and a leaving writes to both; the "self may log `contact_changed`" exception is needed either way.

### Option 4: teaching toggles and health in the competence table

Store TGK, TIM and first aid, and the health certificate, as competence rows.

**Pros**: one table, one dialog.
**Cons**: health then sits in a table the policy cannot hide whole, and a toggle is a decision by the leader, not a qualification; the F-034 rule (first aid needs a competence) becomes a row comparing to itself.

## Rationale

Option 1 follows what specs 0002 and 0004 already decided rather than reopening them: the health date in its own table that only the leader and the person read, the card open to the leader and to the person. The list is leader only because the domain research gives only the leader access to other teachers' cards, and a list of other teachers' mobiles and statuses is itself personal data the others do not need (awaiting Kasper's answer, 2026-10-14). Keeping it apart from the people page keeps each page about one job: access on one, the professional record on the other.

The leader enters everything except the teacher's own mobile because the leader is the one who has checked the proof (tof § 6-6 (1) f), and a suggest and confirm flow is a workflow the first release does not need (awaiting Kasper's answer, 2026-10-14). `sick_leave` is dropped from the status because it is health adjacent and the law does not ask for it; F-036 plans absence periods properly later (awaiting Kasper's answer, 2026-10-14). The health date is deleted on leaving because nothing needs it afterwards and storage limitation favours it (awaiting Kasper's answer, 2026-10-14).

`member_event` takes the new kinds because the audit log and access requests read people's histories per person, and a leaving already writes `member_deactivated` there. The guard trigger mirrors `member_app_guard` from spec 0010, so the one self write (own mobile, only when allowed) is enforced by the database and not just the server function.

### Sub decisions

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| Handover and leave flow | Split out into a new scope feature | A leadership change has its own rules (successor invite, no successor, § 5 approval) and deserves its own design (awaiting Kasper's answer, 2026-10-14) | Keep in #16 |
| Who sees the list | Leader only; teachers and deputies get "Mitt lærerkort" (awaiting Kasper) | Spec 0004 and the domain research; least data shared | Leader and deputies |
| Who records competences and health | Leader only (awaiting Kasper) | The leader checks the proof | Teacher suggests, leader confirms |
| Status values | `active`, `substitute`, `left` (awaiting Kasper) | No legal need for sick leave; health adjacent | Keep spec 0002's four |
| Health date on leaving | Deleted (awaiting Kasper) | Storage limitation | Kept until anonymisation |
| Routes | `/s/<slug>/laerere` and `/s/<slug>/laerere/<memberId>` | Bokmål paths like `/personer` and `/skole`; the member id is the card id since a profile row may not exist | A profile id in the path |
| When a profile row appears | On the first save of a profile section | Most teachers start with nothing to record; no row means defaults | Created at invite |
| Who has a card | `faglig_leder`, `deputy_lead`, `teacher` | Each is an approved teacher; office never (spec 0002) | Teachers only |
| Contact on the card | Mobile only | Names belong to the people page, email is the login | Names and email too |
| Toggles storage | Three booleans on `teacher_profile` | One save, one version, no join | A toggles table |
| First aid without approval | Warn, don't block | F-034 says "turns green only when"; the leader may know something the app does not | Refuse to turn on |
| Competence kinds | Nine fixed kinds plus "Annet" | From the legal list; filters and reminders need a kind | Free text type |
| Competences per school or per account | Per school | Spec 0002 keeps personal facts per school; sharing across schools needs consent | Per account with consent |
| Deleting a competence | Allowed for the leader, with a confirm, logged | A row typed by mistake has no value as history | Edit only |
| Health warning window | 6 months | tlf § 18 (5) opens the hand in window then | 90 days like recertification |
| Leaving | Profile `left` deactivates the member in one core write (spec 0002), refused on the faglig leder and yourself | The leader's own leaving is the handover feature | Allow and leave the school leaderless |
| Leaving an invited member | Withdraw the invite, then deactivate | An open invite to someone who left would still let them join | Refuse until withdrawn |
| Role change to office | Refused while a profile not `left` exists | Spec 0010's follow up; no hidden orphan cards | Allowed, card hidden |
| Search | Server side on names and email, contains, case ignored | Paged list; small tables | Client side filter |
| Concurrency | `version` per row, insert races answer `stale` | Same as spec 0011 | Last write wins |
| Audit | New kinds in `member_event` | One history per person | `teacher_event` |
| Deputies and the list | Not now; revisit in #17 | Per class deputy duties are #17's decision | Read access now |
