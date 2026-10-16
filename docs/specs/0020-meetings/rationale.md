# 0020. Meetings: rationale

Back to [the spec](index.md).

## Context

F-024 to F-026 describe meetings: guidance, follow up, debrief, clarification, an escalated deviation, staff meetings and other one to one talks. Each has a date, an organiser and participants. Each runs on an agenda, records decisions, ends in minutes the participants confirm they have read, and can turn a decision into a follow up. The faglig leder also wants a private note that teachers and office never see. F-026 says saving the minutes closes the meeting unless decisions are still open.

The forces:

- The case spine (spec 0003), the permission model (spec 0004), categories and the list helper (spec 0018), and `case_link` with `spawns` (spec 0019) already carry most of this. A meeting should be declarations plus a few small rules.
- Office takes part in staff meetings but must not see pedagogical ones.
- A read receipt only proves something if it points at the text that was read.
- A decision that needs action must not be forgotten once the meeting is closed.

## Options considered

### Option 1: a declared `meeting` type, decisions as entries linked per decision, `stepCheck` and `creatorCategories` in the registry (chosen)

**Pros**:
- Visibility, the inbox, the timeline and the list come from rules that already exist.
- The date is the case's due date, so "move with a reason" is reused.
- The per-decision link (`source_event_id`) makes "open decision" a query, not a flag that someone must keep in sync.

**Cons**:
- Two more registry hooks that every type could use.
- A column on `case_link` that only meetings fill for now.

### Option 2: meetings as their own table outside the case spine

**Pros**: free to shape the fields exactly.
**Cons**: it duplicates the timeline, the permissions, the people and the list, and it falls outside the inbox and spec 0004's RLS. Every later feature would need two code paths.

### Option 3: decisions as a document with a `followUpCaseId` per item

**Pros**: no change to `case_link`.
**Cons**:
- The id is copied by hand and can drift from the real link.
- A document has no per-decision history, while entries keep corrections (spec 0003).
- The meeting would store the id of a case some participants cannot see.

## Rationale

Kasper's picks (2026-10-16), with the runner up in brackets:

- **Leaders create every meeting, and office only staff meetings and "other"** [leaders only; everyone]. This is the reason for `creatorCategories`.
- **Closing needs minutes and a follow up for every decision that needs one** [minutes only]. This is the reason for `stepCheck` and `decisions_open`.
- **Read receipts per version** [once per participant]. This is the reason `minutes_read` carries `sectionVersion`.
- **No calendar invite yet** [an .ics email on create, move and cancel]. Invites come with #30's notifications, so people can turn them off.

Decided in the spec, with the runner up in brackets:

- The meeting date is the case's due date [its own field, which would need its own "move with a reason"].
- A meeting may be recorded after the fact with a past date [only future dates].
- A cancelled follow up still counts as made [it reopens the decision, which would reopen a closed meeting].
- Participants see each other on the meeting (`peopleReaders: everyone`) [leaders and owner only]. Unlike a follow up, the participants sat in the same room, so listing them reveals nothing new.
- The leader note is a section only leaders read [a separate table, which adds no protection over section readers and RLS].
- Agenda templates live in Paraglide [a settings page, which comes later].

## Cross check

Another model reviewed the spec against the code and specs 0018 and 0019 (2026-10-16): 15 blocking findings and 10 minor ones, all applied. The ones that changed the design:

- **Who owns a meeting.** `defaultOwner` widens to `'faglig_leder' | 'creator'`, one registry rule that follow ups declare too, so office and deputy organisers own their meetings. The create action carries `category`, so `can` enforces `creatorCategories`, and a category change that leaves an office owner outside its list returns `owner_category_mismatch`.
- **Deputy organisers.** A deputy lead gives a class for a pedagogical meeting, so they lead it. On a meeting without one, the faglig leder creates the follow ups.
- **Decisions are loaded, not guessed.** `loadSectionEntries` reads the decision chains under the row lock for `stepCheck`, `openDecisions` and the receipts, with rules for forks, redactions and the chain root.
- **Open decisions across RLS.** A SECURITY DEFINER function `app_decision_linked` returns linked event ids only, so a viewer who cannot see a follow up still gets the right answer.
- **One follow up per decision.** A composite FK ties `source_event_id` to the meeting, a partial unique index allows one follow up per decision, and `invalid_source` covers the rest.
- **The agenda is a document.** Items with ids, like 0019's subtasks, so they can be edited and reordered.
- **Saving and closing.** `meetingSaveMinutes` closes on the state with the new minutes; open decisions come back as a result, not an error. An unchanged save is an empty change on every section, so it never resets receipts.
- **Reopen and dates.** Reopen goes to `planned` or `held` by the date, and a held or closed meeting cannot move to a future date.
- **Receipts and the inbox.** `confirmMinutes` is a case action that works when frozen, and the inbox gains `invited` and `confirm_minutes`.
- **Privacy.** `allowed.sections` is filtered by `readsSection`, so the leader note's existence does not leak, and a meeting made from a restricted deviation is restricted.
- **The list.** A named exception to 0018's spine only rule (`plan.startsAt` and participant names), a date keyset with its index, and past open meetings in "Kommende" as "Referat mangler".

Details: the cross-check notes in the project files (`specs/0020-cross-check.md`).
