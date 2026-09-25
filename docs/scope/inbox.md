# Epic: Inbox and cases

The heart of the new version: one ranked answer to "what needs me today?", and ways to find and connect everything. Back to [the scope index](index.md).

## Slice 1: Core loop

### 8. Core loop: first case through the inbox · needs a decision
The walking skeleton. A signed in faglig leder reports a general deviation, it shows up in their inbox with a reason ("new, waiting for triage") and one main action, they open it, move it to the next status with a note, and every step lands on the case timeline. Decides how inbox items are formed (computed from cases or stored) so later sources plug in.
**Done when:** the full thread works for real in one school: report → inbox item → case page → status change with note → timeline entry → item leaves the inbox; another school sees nothing of it.
- [ ] Design it (spec): `/architect core loop: first case through the inbox`

## Slice 6: Find and connect

### 26. Search and command palette · needs a decision
A search field in the header and Ctrl+K anywhere (F-086): find people, cases by title or reference, and start actions like "new meeting". Results respect access rights.
**Done when:** typing a name, a case reference, or an action shows grouped results within a moment; nothing the user may not see ever appears; the palette is fully usable by keyboard.
- [ ] Design it (spec): `/architect search and command palette`

### 27. Link related cases
Replace typing numeric IDs with a search picker (F-082). Links show both ways, and every case gets a small "related" panel. Creating a case from another case links them on its own.
**Done when:** a user can link a follow up to a meeting by searching its title; both cases show the link; no empty "Møte -" placeholders appear.
- [ ] Build it: `/develop link related cases`

## Slice 7: The inbox does the work

### 28. Scheduled checks · needs a decision
The background jobs that keep deadlines honest: overdue follow ups and plan lines, the four day TEA rule, routines coming due, recertifications, notification digests, and log retention warnings. Each job shows when it last ran and when it runs next.
**Done when:** each check runs on its schedule, is safe to run twice, and its last run and next run are visible to the faglig leder; a failed run is reported.
- [ ] Design it (spec): `/architect scheduled checks`

### 29. One inbox, full · needs a decision
The inbox thickened to every source (F-085): compliance gaps, deadlines, new reports, and cases waiting on me, ranked, each with its reason and one main action. Snooze, hand to a deputy lead, and an "upcoming" section. Repeated alerts update one item instead of stacking. The readiness summary sits on top. Replaces the old dashboard, agenda, work list, and new items panel.
**Done when:** every source feeds the inbox; counts match the items shown; nothing old tops the list without a reason; snoozed items return on time; a deputy lead's inbox shows only their area.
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
- [ ] Design it (spec): `/architect live inbox updates`

## Next

### 46. Phone capture for teachers and office · needs a decision
Short phone pages (F-090) for "report a deviation", "report a TEA error", "write my observation or reflection", and "confirm I read the minutes", with smart defaults and privacy guards. Decide whether a responsive page is enough or offline capture is needed on the training ground.
**Done when:** a teacher can file a deviation or write their hospitering section on a phone in under a minute and gets a receipt.
- [ ] Design it (spec): `/architect phone capture for teachers and office`
