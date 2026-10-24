# 0038. Change notice to Statens vegvesen: rationale

Back to [the spec](index.md).

## Context

A trafikkskole must tell Statens vegvesen in writing about changes to what its approval rests on: straks for closing or moving, a change of owner, faglig leder, business name or other things that mattered for the approval (tof § 5-3 (6)), and within two weeks when teaching staff start or leave (§ 5-3 (7)). The faglig leder is the school's contact with Statens vegvesen (§ 6-6 (1) h, i), and in practice nobody keeps a list: a new teacher's notice is forgotten until a tilsyn. Scope #38 asks that every reportable change lands on the next letter by itself, that the letter downloads as a PDF, and that marking it sent clears the changes from readiness.

The facts already exist in Grønt Lys, spread over the school row, `class_offered`, `member`, `teacher_profile` and `deputy_area_assignment`. The logs say when something changed but not always what: `school_event` holds kinds without values (spec 0011), and `member_event` records `employment_changed` without telling a start from a leave or a typo fix (spec 0013). Spec 0028 (handover, not built yet) will change the faglig leder through a definer function and add three event kinds.

Two traps shape the design. A school joining Grønt Lys types in teachers and classes that Statens vegvesen already knows, sometimes over weeks, and none of that may start a notice (issue 148's onboarding catch). And a leader corrects mistakes: a class added in error, a teacher invited by mistake, a typo in the business name. A letter that reports those is noise to Statens vegvesen and erodes trust in the tool.

Kasper decided the strict readings (issue 119, 2026-10-21) and dropped the email to Statens vegvesen (2026-10-24), so open questions get the strict default. The project rules apply: pure core, leader only, no personal data in logs, phone first, WCAG 2.1 AA.

## Options considered

### Option 1: Compare state with the last letter (chosen)

Each letter marked sent (and the starting point) stores a copy of the reportable state: business name, org number, place of business, offered classes, faglig leder, medansvarlig per area, and the ids of teaching staff. One pure function compares the newest copy with today and returns the lines, dating each from the table or log that knows when it happened.

**Pros**:
- No existing save changes; nothing can be missed by a forgotten write path, and spec 0028's handover needs no notice code.
- A change undone before the letter vanishes by itself.
- The starting point is just the first copy, so onboarding is solved by the same mechanism.

**Cons**:
- A real change undone between two letters is never reported (the leader can add it by hand).
- Dates are looked up in several logs and can fall back to today.
- Stores the school's values in `jsonb`, checked by Zod rather than the database.

### Option 2: Record a pending item at every reportable save

Every save that changes something reportable (school identity and address, class removal, deactivation, invite accept, employment change, deputy area assign and end, later handover) inserts a `change_notice_item` in the same transaction. The letter is the items with no notice yet.

**Pros**:
- Exact date and kind at the moment of the change.
- Nothing is lost, even a change undone the next day.

**Cons**:
- About eight write paths change, and every future one must remember to; a missed path is a silent legal gap.
- Typos and undone changes all land on the letter unless removed by hand.
- `employment_changed` today cannot tell start from leave, so the employment save must diff values anyway.
- Onboarding still needs its own cut off rule.

### Option 3: Replay the event logs since the last letter

No new item table: read `school_event`, `member_event` and `class_offered` after the last letter's time and turn each event into a line.

**Pros**:
- Only one small table (the letters).
- Uses the logs spec 0011 and spec 0028 built for this.

**Cons**:
- The logs hold no values, so the letter cannot say what changed, and `employment_changed` cannot be read at all.
- Every undone change and typo is a line.
- Medansvarlig swaps and staff leaving through a role change are scattered over kinds and need their own rules.

## Rationale

The force that decides it is completeness without new duties on old code: a legal notice tool that misses a change because one save path forgot to write an item is worse than no tool. Option 1 derives everything from the rows that are already the source of truth, so it cannot drift from them, and the project already works this way (spec 0022's readiness is computed, never stored). The cost, a change done and undone between two letters going unreported, is mostly what a leader wants (typos), and the manual entry covers the rare real case.

Option 2 is the classic outbox and would be right if the changes came from outside or if exact timestamps mattered more than content. Here the deadlines are coarse (straks, two weeks) and the dates are available from the rows themselves (`employed_from`, `removed_on`, `assigned_on`) or the logs. Option 3 fails on content: the logs were built without values by design (data minimisation, spec 0011), so a letter built from them cannot say what changed.

The starting point is the leader's explicit confirmation because only the leader knows when Grønt Lys matches what Statens vegvesen has; a join date or a guided setup mark (issue 156, not built) would flood the first letter or wait on another feature. "Skal ikke meldes" with a reason replaces guessing from the free text "Lagt til ved en feil", and leaves a reason for a tilsyn. Fødselsnummer is not stored: storing a national identity number needs a clear need under the GDPR and personopplysningsloven § 12, and since the letter is signed by hand anyway (spec 0036), a blank line filled in when signing gives Statens vegvesen what its own form asks for at no risk.

## Faglig leder agent notes (2026-10-24)

- Content, signer and form of the notice: not regulated; "skriftlig" undefined. Name plus fødselsnummer plus date is the safe minimum (SVV's school form); classes and approval number are judgment.
- Undervisningspersonell: trafikklærere (§ 1-2 (1) e, § 5-1 (4)); a medansvarlig is one; office staff are not; a non trafikklærer first aid instructor is unclear (listing costs little).
- Two weeks from the start or leave itself, read as calendar days (judgment); straks has no guidance.
- A role change inside the school is neither (6) nor (7) except through the catch all; long leave is not a leave.
- Opening hours (§ 5-3 (3)): notified, no change trigger, no deadline; a line is reasonable but optional.
- Nothing requires notifying known teachers and classes at onboarding; a class added by mistake need not be notified (judgment).
- No duty to keep copies; five years is Grønt Lys's choice by analogy.
- A second place of business (§ 5-3 (5)) is notified in advance, a separate notice.
- Could not confirm: whether an emailed PDF is "skriftlig" and which address; whether SVV wants fødselsnummer; non trafikklærer instructors; what straks means in practice. Statens vegvesen could settle these.

## Cross check (2026-10-24)

A read only pass on another model found no simpler design and 13 gaps; Kasper chose to apply every recommended fix. The main ones: returning teachers dated by their return event instead of an old `employed_from`; a missing date falls back to the last letter's day, not today, and the oldest change after a letter dates the line; a withdrawn invite leaves a `no_login` member on staff (checked in `memberTransition`); dismissals store their line and a short hashed key; mark sent is always today, behind a checkbox, with the stale hash over each line's key and date and only the counted entries attached; every write takes the school lock; empty to filled is no line; no "no leader" line, with the closing and stepping down limits stated; purge, prune and a versioned `jsonb`; readiness counts defined; manual straks topics; the PDF's missing values named. The full note is in the project files (`change-notice/cross-check-0038.md`).
