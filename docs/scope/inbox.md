# Epic: Inbox and cases

The heart of the new version: one ranked answer to "what needs me today?", and ways to find and connect everything. Back to [the scope index](./index.md).

## Slice 1: Core loop

### 8. Core loop: first case through the inbox · done
The walking skeleton. A signed in faglig leder reports a general deviation, it shows up in their inbox with a reason ("new, waiting for triage") and one main action, they open it, move it to the next status with a note, and every step lands on the case timeline. Decides how inbox items are formed (computed from cases or stored) so later sources plug in.
**Done when:** the full thread works for real in one school: report → inbox item → case page → status change with note → timeline entry → item leaves the inbox; another school sees nothing of it.
spec [0007](../specs/0007-core-loop-inbox/index.md) · code in `packages/core/src/inbox/`, `packages/core/src/cases/`, `packages/db/src/cases.ts`, `apps/web/src/features/inbox/`, `apps/web/src/features/cases/`, `apps/web/src/routes/s/$schoolSlug/`
- [x] Design it (spec): `/architect core loop: first case through the inbox`
- [x] Build it: `/develop core loop: first case through the inbox`
  - [x] Thin thread: the spine write order fix, report with title and text, the inbox list, the case page, start handling and close with a note, the second school check (AC-1, AC-3, AC-8, AC-9, AC-10, AC-14, AC-16)
  - [x] Full report form and the designed inbox: severity and class, shared form schemas, four groups, unowned new cases for leaders, badges, empty state, count pill (AC-1 to AC-8)
  - [x] Case page editing: Ansvar og frist, description, cancel and reopen, stale answers, event lines, Vis eldre (AC-9, AC-11, AC-12, AC-13, AC-14)
  - [x] Finish and prove: labels, routes in the axe run, integration tests for permissions, stale, notes, references and double submit (AC-15, closes AC-2, AC-10, AC-13, AC-14)
- [x] Verify it: `/check verify core loop: first case through the inbox`
- [x] Test it: `/test core loop: first case through the inbox`

## Slice 6: Find and connect

### 26. Search and command palette · needs a decision
A search field in the header and Ctrl+K anywhere (F-086): find people, cases by title or reference, and start actions like "new meeting". Results respect access rights.
**Done when:** typing a name, a case reference, or an action shows grouped results within a moment; nothing the user may not see ever appears; the palette is fully usable by keyboard.
- [ ] Design it (spec): `/architect search and command palette`

### 27. Link related cases
Link cases with a search picker (F-082). Links show both ways, and every case gets a small "related" panel. Creating a case from another case links them on its own.
**Done when:** a user can link a follow up to a meeting by searching its title; both cases show the link; no empty "Møte -" placeholders appear.
- [ ] Build it: `/develop link related cases`

## Slice 7: The inbox does the work

### 28. Scheduled checks · needs a decision
The background jobs that keep deadlines honest: overdue follow ups and plan lines, the four day TEA rule, routines coming due, recertifications, notification digests, and log retention warnings. Each job shows when it last ran and when it runs next.
**Done when:** each check runs on its schedule, is safe to run twice, and its last run and next run are visible to the faglig leder; a failed run is reported.
- [ ] Design it (spec): `/architect scheduled checks`

### 29. One inbox, full · needs a decision
The inbox thickened to every source (F-085): compliance gaps, deadlines, new reports, and cases waiting on me, ranked, each with its reason and one main action. Snooze, hand to a deputy lead, and an "upcoming" section. Repeated alerts update one item instead of stacking. The readiness summary sits on top. One place instead of a separate dashboard, agenda, work list and new items panel.
**Done when:** every source feeds the inbox; counts match the items shown; nothing old tops the list without a reason; snoozed items return on time; a deputy lead's inbox shows only their area.
**Carried in from #8** ([spec 0007](../specs/0007-core-loop-inbox/index.md#follow-up)): the inbox is computed on every load, so decide whether snooze and hand off need a small stored state per person, and measure the cost with many sources. Oversikt and the overall status land here (until then `/s/<slug>` points at Innboks and the Oversikt nav item is hidden), plus the design's filter chips. `listInboxCases` has no paging yet, see the [known limits](./index.md#known-limits).
- [ ] Design it (spec): `/architect one inbox, full`

### 30. Notifications and preferences · needs a decision
In app and email notices that point at the exact case, grouped so the same digest never repeats (F-016), with simple per category preferences split into sections (F-017).
**Done when:** a notice links straight to its case; identical notices merge into one; a user can choose immediate, daily, or off per category; email never carries sensitive details.
- [ ] Design it (spec): `/architect notifications and preferences`

### 31. Fixed routines and attestations
Monthly backup checks, twice yearly teaching plan attestations, and the yearly summary (F-018), each arriving as an inbox item with its steps inside. Late items ask for a reason.
**Done when:** each routine appears in the inbox when due, can be marked done or attested in place, asks for a reason when late, and is reachable from the menu too.
- [ ] Build it: `/develop fixed routines and attestations`

### 32. Live inbox updates · needs a decision
The inbox and open case pages update on their own when someone else acts, for example when a teacher files a deviation.
**Done when:** a new item appears in the faglig leder's open inbox within seconds without a reload; an open case shows that someone else changed it; the page still works if the live connection drops.
**Carried in from #8 (spec 0007):** the inbox count pill in the nav updates live too, not only the list.
- [ ] Design it (spec): `/architect live inbox updates`

## Next

### 46. Phone capture for teachers and office · needs a decision
Short phone pages (F-090) for "report a deviation", "report a TEA error", "write my observation or reflection", and "confirm I read the minutes", with smart defaults and privacy guards. Decide whether a responsive page is enough or offline capture is needed on the training ground.
**Done when:** a teacher can file a deviation or write their hospitering section on a phone in under a minute and gets a receipt.
- [ ] Design it (spec): `/architect phone capture for teachers and office`
