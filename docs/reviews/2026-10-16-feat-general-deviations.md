# Review, feat/general-deviations, 2026-10-16

**Reviewed by**: opus, inline (author on opus; no subagent was available, so this review shares the author model's blind spots)
**Scope**: 52 files, branch vs main (milestone 1 of spec 0018: AC-1 to AC-4, AC-6, AC-12)
**Verdict**: Approve with nits

## Summary

The change puts an optional `category` on every case (a CHECK generated from the registry, `category_changed`, `changeCategory` for leaders), makes it required for deviations, and thickens "Meld avvik" and "Hva det gjelder" with the date, vehicle, how found and the suggested teacher. The description now saves through `saveDeviationSection`. Core holds every rule (`createCase`, `changeFields`, `deviationReport`, `saveDeviationDocument`), the edges read the member status after `can`, and the tests cover each rule at the core, db and server function level. No blocker or major finding; two minors, both fixed in this branch.

## Minor

### 🟡 A date after today showed only once every other field passed, `packages/core/src/cases/forms.ts:51`
**Problem**: `reportDeviationFormFor` and `descriptionFormFor` added the "not after today" rule as an object `superRefine`. Zod 4 skips an object refinement while any field has an issue, so a person who left the title empty and picked a future date saw the date error only on the second submit.
**Why it matters**: two rounds of errors on the report form, and the date message arrives late (AC-3).
**Fix (done)**: the rule is now a field check on `occurredOn` (`occurredOnUntil(today)`), so it shows with the other errors. A test covers both errors at once.

### 🟡 `saveDeviationSection` took any section key, `apps/web/src/features/cases/server.ts:84`
**Problem**: the validator accepted any string of 1 to 40 characters, while the spec's API surface names the four document sections (`description`, `parties`, `assessment`, `conclusion`).
**Why it matters**: core already refuses an unknown or entries section, so nothing leaked; the validator was just looser than the contract.
**Fix (done)**: `key` is now `z.enum` of those four keys. Core still answers `unknown_section` for the other three until milestone 4 declares them.

## Nits
- ⚪ `apps/web/src/features/cases/actions.ts:63`, `reportDeviationAction` reads the suggested member's status before `createCaseRecord` runs `can`. The comment explains why it is safe (every reporter sees the teacher list, and a non teaching or unknown id answers the same `member_not_found`); worth keeping in mind against the db AGENTS.md rule "read inside `act`, never before".
- ⚪ `apps/web/src/features/cases/facts-section.tsx:39`, the header comment ran past the usual line length (rewrapped).

## Strengths
- The category is declared once per type and drives the CHECK, the core rules, the labels test and the UI; `nullOrTupleIn` keeps the CHECK valid for a type with no categories.
- `saveDeviationDocument` checks a suggested teacher only when the suggestion changes, so a reporter can still edit the text after that teacher leaves (and the edit form keeps the departed teacher as a choice).
- The suggestion's name is only loaded when the viewer may read the description, so the affected teacher never sees it (AC-15 holds ahead of milestone 2).
- A vehicle hidden by the category is dropped both in the browser and in core.

## Test coverage
Core: the category rules in `createCase`, `changeFields` and `validateCaseType`, `deviationReport` and `saveDeviationDocument` (date in Oslo, suggestion, vehicle), the forms, and the role matrix. Db: the generated CHECK, the category update on the app role, `activeTeachingMembers` and `memberStatus` across schools. Web: the server function bodies for report, options, category change and description save; labels and words; e2e for the report form, the vehicle field and the category change. No gaps found for this milestone.
