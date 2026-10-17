# Epic: Quality

Deviations, reports from the office, and student feedback. Back to [the scope index](./index.md).

## Slice 4: Cases

### 19. General deviations · done
The general deviation case type thickened from the Slice 1 thread (F-050, F-051, F-052): a list with filters, facts (each optionally shared with the affected teacher), assessments, statements, parties, and a conclusion that can create follow ups. Health data warnings on free text.
**Done when:** any role allowed can report a deviation; the faglig leder can take it from reported to closed on one timeline; a shared fact is visible to the affected teacher and unshared ones are not; the list filters by status, severity, and class.
**Carried in from #8** ([spec 0007](../specs/0007-core-loop-inbox/index.md#follow-up)): the Slice 1 report form is thin on purpose, so type, vehicle, how found, and the affected teacher land here, on top of #8's screens. Cases in handling owned by someone else never reach a leader's inbox, so this list is where the leader finds them.
**Spec:** [0018](../specs/0018-general-deviations/index.md)
- [x] Design it (spec): `/architect general deviations`
- [x] Build it: `/develop general deviations`
  - [x] Category on every case, report form and description (AC-1 to AC-4, AC-6, AC-12)
  - [x] Affected teacher, sharing and the four new sections (AC-5, AC-7 to AC-10, AC-15)
  - [x] Conclusion before closing (AC-11)
  - [x] Deviation list with filters (AC-13, AC-14, AC-16)
- [x] Verify it: `/check verify general deviations`
- [x] Test it: `/test general deviations`

### 20. TEA deviations · done
Training registered wrong in the road authority's systems (F-047, F-048, F-049): report with a pseudonymous student reference, then a step view that shows only the current step's fields (triage, correction, authority notified or not reportable, verification in TEA, final report). The four day reporting rule shows as a "days left" chip on the list and in the inbox.
**Done when:** a teacher can report a TEA error and gets a receipt but no access to handling; the faglig leder moves it step by step with only that step's fields shown; the days left chip is correct and turns red when late.
**Spec:** [0021](../specs/0021-tea-deviations/index.md)
- [x] Design it (spec): `/architect tea deviations`
- [x] Build it: `/develop tea deviations`
  - [x] Thin thread: type, derived deadline, step-locked sections, report form and receipt (AC-1 to AC-5, AC-8, AC-14). Evidence: `packages/core/tests/cases/types/tea-deviation.test.ts` (type, `teaDue` 2026-10-01 → 2026-10-05 and 2026-09-29 → 2026-10-03, `field_not_allowed`, `section_closed`, the AC-14 errors, `faglig_leder`, hidden reasons), `apps/web/tests/features/tea/actions.int.test.ts` (one case per form id, `TEA-n`, the title without the elevnummer, `no_owner`, the page narrowed by `sectionSteps`), migration `0031_tea_deviations`, `apps/web/e2e/tea-deviations.spec.ts` (form, receipt, axe at 390px)
  - [x] Handling: steps, late flags, faglig leder verifies and closes, final report (AC-6, AC-7, AC-9). Evidence: `packages/core/tests/cases/types/tea-deviation.test.ts` (`teaTiming` 2026-10-05 on time and 2026-10-06 late from 2026-10-01, a client's timing ignored, `tsk_date_not_allowed`, each move's section since entry, `triage_not_tea`, `verification_failed`, the unchanged re-save, cancel and reopen at `verifying` for the faglig leder only, `reopenStep` by the cancelled step, the final report at `verifying` and closed, shared with the reporter only), `packages/core/tests/cases/trail.test.ts`, `apps/web/tests/features/tea/handling.int.test.ts` (the whole flow with a deputy and the faglig leder, the send back and re-saves, reopen, the reporter's page without handling or reasons, share and unshare), `packages/db/tests/seed/seed-demo.int.test.ts` (a demo case at each step), `apps/web/e2e/tea-deviations.spec.ts` (every step section and the final report, axe at 390px); no migration
  - [x] List and inbox (AC-10 to AC-13). Evidence: `packages/core/tests/cases/tea-list.test.ts` (filters falling back to their defaults, the leader filters dropped for a teacher and the office, a teacher not offered read as every teacher, the section match held to a deputy's readable rows, each row masked by its section's readers, "Innmeldt" from the correction for "Ikke meldt inn", "Etterregistrering" for report readers only), `packages/core/tests/access/case.test.ts` (`audienceMatch` agrees with `inAudience` on every role, place, area and audience), `packages/core/tests/inbox/items.test.ts` ("Til kontroll" for the faglig leder at `verifying` whoever owns it, the owning deputy's own case, no item for the reporter, the backfill badge and its group), `apps/web/tests/features/tea/list-actions.int.test.ts` (8 tests against Postgres under RLS: the leader's rows and columns, the reporter's own rows, another teacher none, an affected teacher's empty columns and unfiltered result, every filter, a deputy's filter outside their area, a follow up and a meeting from the case, the inbox's "Etterregistrering" and "Til kontroll" through `listInboxCases`), `apps/web/e2e/tea-deviations.spec.ts` (the list for the reporter and the faglig leder, the filters in the URL with no elevnummer, "Opprett tiltak" from the case, axe and no sideways scroll at 390px); no migration
- [x] Verify it: `/check verify tea deviations`, all 14 ACs met, see [the verify report](../reviews/2026-10-17-feat-tea-verify.md)
- [x] Test it: `/test tea deviations`. Evidence: `pnpm test` 191 files, 2804 tests; `pnpm e2e` 427 tests with the three TEA flows at 390px (two unrelated flakes, a navigation race in `a11y.spec.ts` and a contrast read mid transition in `meetings.spec.ts`, passed twice each on rerun)

## Next

### 41. Office reports and handling · needs a decision
Office staff file reports (F-056, F-057) that land in the faglig leder's inbox with a receipt number. The leader can mark one sensitive, delegate it to a deputy lead in that area, close it with an outcome, or convert it to a deviation, meeting, or follow up, keeping the report as the first fact.
**Done when:** a filed report becomes an inbox item; converting it keeps the report on the new case's timeline; sensitive reports and leader notes are never visible to office staff.
- [ ] Design it (spec): `/architect office reports and handling`

### 42. Student feedback · needs a decision
Anonymous student feedback on a teacher (F-053, F-054): the school sends a one time link by email without storing the address, the student answers, and only the faglig leder can read it.
**Done when:** a request sends one working link that expires after use; the email address is never stored; answers show only to the faglig leder; the link cannot be abused to post many answers.
- [ ] Design it (spec): `/architect student feedback`

### 43. Leader deviation log · needs a decision
Leader deviations (F-055) created on their own when the faglig leder or a deputy misses a legal deadline, with the rule shown and the next check time visible.
**Done when:** a missed routine or deadline creates a leader deviation on the next scheduled check; each entry names the rule it broke; the page shows when the check last ran.
- [ ] Design it (spec): `/architect leader deviation log`
