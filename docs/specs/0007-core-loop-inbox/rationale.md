# 0007. Core loop: decision record

## Context

Slice 1 promised a walking skeleton: a real person signs in, reports something, sees it in an inbox, works it and closes it, with every step on the timeline and real tenancy and permissions underneath. Specs 0003 (case spine), 0004 (permissions), 0005 (UI kit) and 0006 (sign in) built every layer except the screens and the inbox itself.

The forces:
- **The inbox is the product's centre** (F-085). Later it gathers deadlines, compliance gaps, routines and approvals (#29), with snooze and hand off. How its items are formed now decides how all of that plugs in.
- **The design exists.** The 2026-10 handoff draws Innboks (grouped by urgency), Sak and Meld avvik. `docs/design/screens.md` lists the decisions it expects #8 to settle: how the design's item fields map onto cases, and the empty state.
- **Solo builder, thin first.** Tracer Bullet says one thin real thread, then thicken. #19 owns the full deviation; #8 must not swallow it.
- **Data is sensitive.** Deviations name teachers and situations; who reads what is already declared on the type and enforced by spec 0004.

## Options considered

### Option 1: Inbox computed from cases by a pure core function (chosen)

Each load reads the open cases the viewer owns and may see, and `inboxItems` turns them into grouped, ranked items.

**Pros**: no table to keep in sync; always right; pure and easy to test; #29 adds sources to the same function.
**Cons**: snooze, hand off and "update one item instead of stacking" need a stored layer later; the query runs on every load.

### Option 2: A stored inbox_item table

Every case write creates or updates an item row.

**Pros**: snooze and dedupe come naturally; cheap reads.
**Cons**: every write path must keep it in sync, and a missed write leaves a wrong inbox; a migration and backfill now for a handful of cases.

### Option 3: Both now

Computed items plus a per person state table (seen, snoozed) in #8.

**Pros**: ready for #29.
**Cons**: builds #29's features before anyone needs them; more to test in Slice 1.

## Rationale

Option 1 fits a walking skeleton: it adds no table, cannot drift from the cases, and makes the inbox's rules (groups, ranking, reasons) one pure function with plain unit tests. The things it lacks (snooze, hand off, dedupe) are #29's features, and they need only a small per person state layer beside the computed list, not a stored copy of every item. Option 2's sync burden is the classic way an inbox goes wrong; Option 3 pays for features nobody uses yet.

Smaller calls made inside Option 1 (runner up in brackets):
- **Owned open cases, plus new unowned ones for leaders** (owned only): the faglig leder keeps cases in handling in view until closed, which is what the design's "Behandle" rows show. Owned only would let a case owned by a teacher, by someone who left, or reported while the school had no leader sit unseen; showing leaders every new case they may read closes that gap without the noise of every open case.
- **Two write functions** (one per action): `moveCase` covers step, cancel and reopen, and `updateCaseFields` covers fields and the description, so each stale path is handled once.
- **The note as its own event beside the step** (the step's reason): notes are readable only by leader and owner, so a reporting teacher never sees the leader's judgement; reasons stay for the moves that require them.
- **Reference in the URL** (the uuid): people say and write "AVV-17"; the lookup is one indexed read.
- **Groups now, chips later** (the full design): four groups organise even a few items; chips filter nothing useful until #29 adds sources.
- **"Meld avvik" on the empty state** (amend spec 0005): keeps the rule that an empty state always leads somewhere.
- **7 days for "Snart frist"** (30): with 30 days nearly everything with a date would sit in the warning group.
- **Router loaders plus `router.invalidate()`** (TanStack Query now): spec 0006 set this pattern; Query arrives when live updates or caching need it (#32).
- **Any active member as owner** (only leaders and deputy leads): the spine already checks the owner is active; a real ownership rule needs #17's deputy areas.
