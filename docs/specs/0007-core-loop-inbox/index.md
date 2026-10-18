# 0007. Core loop: report a deviation, see it in the inbox, work it to closed

**Date**: 2026-10-03
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0007-core-loop-inbox).

## Summary

The walking skeleton's last piece. Anyone in a school can report a deviation on `/s/<slug>/meld-avvik`, and it lands in the faglig leder's inbox with a reason ("Venter på din vurdering") and one main action. The person handling it opens the case, moves it on with a note and closes it; every step lands on the case timeline, and the item leaves the inbox. The inbox is computed from the cases on every load, with no table of its own, so later sources (#29) plug into the same function. It needed no migration: the case spine ([spec 0003](../0003-case-model/index.md)), the permission check ([spec 0004](../0004-permission-model/index.md)) and sign in ([spec 0006](../0006-sign-in-sessions/index.md)) already existed. [Spec 0018](../0018-general-deviations/index.md) later widened the report form and the case page.

## Decision

Inbox items are computed from cases by a pure core function; three screens (Innboks, Sak, Meld avvik) sit on the existing spine and permission check, with router loaders for data and TanStack Form for every form.

- **No migration.** The inbox query uses the existing `case_file_open_owner_idx` (owned) and `case_file_stage_due_idx` (new cases). New is only Paraglide text.
- **Spine fix**: `applyCaseChange` writes `case_person` before `case_section`. A section's RLS policy needs the case visible, and for a reporting teacher the reporter row is what makes it visible.
- **Core** (pure, `packages/core`):
  - `inboxItems(cases, { viewerMemberId, viewerRole, now })` in `inbox/items.ts` picks (AC-3), groups and ranks (AC-4) and describes (AC-5). Input `InboxCase` carries the spine fields, reporter name, class label, `createdAt` and `stepChangedAt` (when the case entered its current stage: the newest `step_changed`, else `created_at`). Output `InboxItem` has `group`, `badge: { tone, days? }`, `reason: { kind, reporterName?, at }` and `action: 'vurder' | 'behandle'`; the UI turns reason and badge into words. Today comes from `osloDay(now)`; overdue and days left from `isOverdue` and `daysLeft` (`cases/due.ts`).
  - `parseReference(text)` in `cases/registry.ts`: case insensitive prefix, then digits only, no leading zero, at most 9 digits (always fits the integer column); returns `{ type, number }` or nothing.
  - `offeredActions(view)` in `access/view.ts`: `allowed` narrowed by stage, plus `steps`, the type's `next` for the current step minus the cancelled step.
  - `osloWhen(at, now)` in `oslo.ts` (planned as `formatWhen`): "i dag kl. 08.12", "i går kl. 14.30", "3. oktober", "3. oktober 2025" in another year, Europe/Oslo, time separator fixed to ".".
  - One Zod schema per form in `cases/forms.ts`, used by TanStack Form in the browser and by the server validator.
- **Server functions** (each `.validator(schoolInput(…))` and `.handler(schoolHandler(…))`; case writes inside `updateCase` with the case action named):
  - `reportDeviation` (`case.create`): `createCaseRecord` whose `build()` runs `createCase` and adds the description section and a `section_saved` event. All field checks before the first write. Errors `id_conflict`, `read_only`.
  - `myInbox`, `myInboxCount` (`case.list`): one query, `listInboxCases(tx, { memberId, includeNewUnowned })`, open cases owned by the member plus `new` cases for a leader or deputy lead, joined with reporter names and the class label; RLS decides what the viewer reads.
  - `caseByReference` (`case.read`, `beforeEventId?` for paging): `parseReference` → `findCaseByReference(tx, { type, number })` on `case_file_number_unique` → `readCase` with `newestFirst` and `limit: 50`. Returns the view, `offered`, the names it shows, and owner options only when `changeOwner` is offered.
  - `moveCase` (`case.update`; `changeStep`, plus `addNote` for a note, `cancel`, `reopen`): one `updateCase` whose `act` runs the step action and then `addNote` on the same state, merged into one change (`moveWithNote` in `cases/flows.ts`): the step's patch, the events step then note. Already at `to` answers ok and writes nothing. `noteId` is the replay id. Errors `forbidden`, `invalid_transition`, `reason_required`, `stale`, `case_frozen`, `read_only`.
  - `updateCaseFields` (`case.update`; `changeSeverity`, `changeOwner`, `changeDue` per changed field, or `saveSection` for the description): the form sends only fields that differ from what loaded, so `can` checks only those; for an owner change the handler reads the new owner's `status` and passes it on. Errors `forbidden`, `reason_required`, `owner_not_active`, `invalid_content`, `stale`, `read_only`.
  - Both writes take `expectedVersion` and `seenEventId` (the loaded `case.version` and newest event id), so a `stale` answer carries the newer events.
- **Value sourcing**: reporter is `scope.memberId`; owner is the type's default through `createCase` (`activeLeaderId`, the school's active `faglig_leder` read in the same transaction, else the reporter); the case id is made with `crypto.randomUUID()` in the browser when the form mounts and renewed after success; class options are `licence_class` in `sort_order`; `now` is the server clock at the edge; the viewer is `scope.memberId` and `scope.role`; "reported when" is the `created` event's time; member names are fetched only for ids the page shows (unmasked actors, people, owner, member ids inside shown bodies such as `owner_changed`), a member with no name showing "Tidligere medlem"; owner options are the school's active members by name; the step dialog's note id is made when the dialog opens.
- **Timeline lines** (one Paraglide message per kind): `created` "Meldte avviket"; `section_saved` (description) "Oppdaterte beskrivelsen"; `step_changed` "Flyttet saken til {steg}"; `closed` "Lukket saken"; `cancelled` "Avbrøt saken: {grunn}"; `reopened` "Åpnet saken igjen: {grunn}"; `note_added` "Notat: {tekst}"; `severity_changed` "Endret alvorlighet fra {fra} til {til}"; `owner_changed` "Ga saken til {navn}"; `due_set` "Satte frist {dato}"; `due_changed` "Flyttet fristen fra {fra} til {til}: {grunn}"; anything else "Endret saken".
- **States**: spec 0003's for `deviation` (reported → handling → closed, either open step → cancelled, closed or cancelled → handling on reopen). An inbox item exists exactly while AC-3 picks its case.
- **Choices inside the option**: owned open cases plus new unowned ones for leaders, so a case owned by a teacher, by someone who left, or reported while the school had no leader is never unseen; two write functions so each stale path is handled once; the note as its own event, readable only by leader and owner, so a reporting teacher never sees the leader's judgement; the reference in the URL; groups now, filter chips with #29; "Meld avvik" on the empty state so it always leads somewhere; 7 days for "Snart frist"; any active member as owner until deputy areas exist.

## Rejected options

- **A stored `inbox_item` table**: every write path must keep it in sync, and a missed write leaves a wrong inbox.
- **Computed items plus a per person state table now**: builds #29's snooze and hand off before anyone needs them.
- **Owned cases only in the inbox**: a case owned by a teacher or a departed member, or reported with no leader, could sit unseen.
- **One server function per action**: each would handle the stale path again.
- **The note as the step's reason**: a reporting teacher would read the leader's judgement.
- **The uuid in the URL**: people say and write "AVV-17".
- **30 days for "Snart frist"**: nearly every dated case would sit in the warning group.
- **TanStack Query now**: router loaders plus `router.invalidate()` (spec 0006's pattern) suffice until live updates (#32).
- **Only leaders and deputy leads as owners**: a real ownership rule needs #17's deputy areas.

## Acceptance criteria

- **AC-1**: Every active member can report a deviation on `/s/<slug>/meld-avvik`: a title (1 to 200), what happened (1 to 10000), an optional suggested severity (lav, middels, høy, kritisk) and an optional class, with the hint "Skriv elev-ID, ikke navn." on title and text. It creates a `deviation` through `createCaseRecord` (reporter the member, owner the type's default: the active faglig leder, else the reporter; the text as the `description` section, with `created` and `section_saved` events), then lands on `/s/<slug>/sak/AVV-<n>` with the toast "Avvik AVV-<n> er meldt". (Spec 0018 widened the form.)
- **AC-2**: A missing or too long field shows its own message under the field and nothing is written. The browser makes the form id on mount and a new one after each success, so a double click or retry makes one case and lands on it (spec 0003 AC-11), while a second report from the page is a new case.
- **AC-3**: `/s/<slug>/innboks` shows every open case (`new` or `in_progress`) the viewer owns and may read, and for a faglig leder or deputy lead every `new` case they may read but do not own, unless they reported it. Nothing else: no closed or cancelled cases, no cases in handling someone else owns, never another school's. A reporter never sees their own report as something to assess.
- **AC-4**: Four groups in this order, each only when it has items, under an H2 with its count: **Forfalt** (due before today, Europe/Oslo), **Snart frist** (due today or within 7 days), **Venter på deg** (still `new`), **Planlagt** (the rest). Within a group: critical, high, medium, low, no severity; then earliest due date (none last); then newest case (higher number, then id). An old case never rises for being old.
- **AC-5**: Each item shows the kind and area ("Avvik · Klasse B" from `licence_class.label`, or "Avvik · Hele skolen"); the title as a link; the reason ("Meldt av {navn} {når}. Venter på din vurdering." for `new`, or "… Ingen har tatt den ennå." when the viewer does not own it; "Under behandling siden {når}." in handling); a badge with icon and word ("Forfalt for N dager" danger, "Frist {dato}" or "Frist i dag" warning, "Nytt" info, "Under behandling" neutral); and an action ("Vurder" or "Behandle") labelled "{handling}: {tittel}".
- **AC-6**: An empty inbox shows "Ingen saker her" and "Alt du har ansvar for, er i orden." with a "Meld avvik" button; every inbox has "Meld avvik" in its header.
- **AC-7**: The sidebar shows the item count as a pill beside Innboks and the phone tab bar a dot when there is at least one. The count is its own cheap query (AC-3's rules) in the school layout, refreshed on every navigation inside the school.
- **AC-8**: `/s/<slug>` opens Innboks until Oversikt arrives with #29, and the nav drops Oversikt until then. The nav shows Innboks and Meld avvik for every role. The case page's document title is "Sak AVV-<n>".
- **AC-9**: `/s/<slug>/sak/AVV-<n>` shows the case through `readCase`: breadcrumb to Innboks, kind chip, status badge (open as AC-5, "Lukket" ok, "Avbrutt" neutral) and title; "Hva det gjelder" (editable with `saveSection`); "Ansvar og frist" (owner, due, severity, class, reported by and when); "Neste steg" (a line for the viewer, "Venter på din vurdering" or "Saken er meldt, og faglig leder følger den opp.", and the offered actions); "Historikk" newest first, "{når} · {hvem}" plus the kind's text, hidden actors as "en kollega", redacted text as "Innhold fjernet", 50 lines then "Vis eldre". A malformed, unknown, too large or unreadable reference gives the same not found page; any letter case works (`avv-17`); leading zeros or non digits are not found.
- **AC-10**: Those offered `changeStep` move the case from "Neste steg", buttons from the type's `next` (never the cancelled step): `reported` has "Start behandling" (to `handling`) and "Lukk uten behandling"; `handling` has "Lukk saken". Each dialog takes an optional note (blank is none); closing says "Når du bekrefter, er saken ferdig og flyttes ut av innboksen. Den lagres i historikken." Move and note commit in one transaction, step event then `note_added`. The inbox item changes reason or leaves, a toast confirms, and a repeated "Lukk saken" answers as done.
- **AC-11**: From "Flere valg", those offered `cancel` cancel an open case and those offered `reopen` reopen a closed or cancelled one; both need a reason, shown on the timeline.
- **AC-12**: "Ansvar og frist" saves as one section: severity (`changeSeverity`), owner (`changeOwner`, any active member) and due date (`changeDue`, past dates allowed). Moving or clearing a set due date asks for a reason first. Only fields that differ from what loaded are sent and written, one event each.
- **AC-13**: If someone else changed the case after load, a save is refused with "Noen andre har endret saken mens du skrev."; the newer lines show, the person's input stays, and the form takes the newer version so a second save goes through (spec 0003 AC-10).
- **AC-14**: Every read and write goes through a school server function and, for case writes, `updateCase` with a case action. The page offers exactly `offeredActions(view)` (an open case never offers reopen; a closed or cancelled one offers only reopen). A reporting teacher sees the case, their description and the lines they may read, but no step, owner or severity actions; a forged request answers `forbidden` and writes nothing.
- **AC-15**: Every label (type, steps, sections, event lines, groups, badges, actions) is a Paraglide message, including the keys spec 0003 left to #8 (`case_type_deviation`, `case_step_deviation_reported`, …). Every new page uses `packages/ui` only, works by keyboard at 390px, passes axe, and is in `e2e/routes.ts`.
- **AC-16**: The whole thread works end to end in one school (report, inbox item, case page, step with note, timeline, close, item leaves). A faglig leder of a second school sees no item, no count, and not found on the case URL.

## Key invariants

- An inbox item exists exactly while AC-3 picks its case, and only for cases the viewer may read; no query bypasses RLS and `can`.
- `inboxItems`, `parseReference`, `offeredActions` and `osloWhen` are pure.
- No action is offered that `offeredActions` does not list, and every server function checks again; the UI is never the guard.
- A step move and its note commit together or not at all.
- Not found is identical for a malformed, unknown, too large or hidden reference.
- Member names leave the server only for ids the page shows, and owner options only for someone who may change the owner. Logs carry ids only.

## Gotchas

- The replay path in `updateCase` runs before `can`: it answers ok for a repeated note id without revealing the note. Ids are random, so this is accepted.
- A note over 4000 characters must leave the step unmoved (the note and the move are one change).
- "Under behandling siden" uses when the case entered its stage, not the last note or save.
- The inbox is computed on every load and the count on every navigation: two indexed queries. `listInboxCases` has no upper bound and runs a correlated subquery per row (in the scope's Known limits).
- No live updates yet: a new report shows on the next navigation or reload.
- Case pages in e2e: a route with `$reference` opens a case the worker's faglig leder reports in a school of its own (`apps/web/e2e/routes.ts`, `e2e/support/fixtures.ts`), so the shared leader's Innboks stays empty for the shell tests.
- Two verify steps could not run in the app and rest on unit tests: the 23.59 to 00.01 Oslo boundary (the timeline is append only, so no event can be backdated; `packages/core/tests/inbox/items.test.ts`), and "en kollega" masking (no surface added people to a case then; `packages/core/tests/access/view.test.ts`).

## Where it lives

- `packages/core/src/inbox/items.ts`, `packages/core/src/cases/registry.ts`, `packages/core/src/cases/flows.ts`, `packages/core/src/cases/forms.ts`, `packages/core/src/access/view.ts`, `packages/core/src/oslo.ts`
- `packages/db/src/inbox.ts`, `packages/db/src/cases.ts`, `packages/db/src/people.ts`
- `apps/web/src/features/inbox/` (`server.ts`, `actions.ts`, `inbox-page.tsx`, `words.ts`)
- `apps/web/src/features/cases/` (`server.ts`, `actions.ts`, `report-page.tsx`, `case-page.tsx`, `move-dialog.tsx`, `more-menu.tsx`, `facts-section.tsx`, `description-section.tsx`, `case-history.tsx`, `labels.ts`, `form-errors.ts`)
- `apps/web/src/routes/s/$schoolSlug/` (`index.tsx`, `route.tsx`, `sak/$reference.tsx`), `apps/web/src/features/shell/nav.ts`
- Tests: `apps/web/tests/features/cases/actions.int.test.ts`, `apps/web/e2e/core-loop.spec.ts`, `apps/web/e2e/case-editing.spec.ts`

## Open

- [ ] #29 adds the other inbox sources, filter chips, snooze and hand off (a small per person state), Oversikt and the overall status, and pages `listInboxCases` (in the scope's Known limits).
- [ ] #32 adds live updates to the inbox and the count.
