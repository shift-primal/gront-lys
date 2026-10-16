# 0019. Follow ups: rationale

Back to [the spec](index.md).

## Context

A deviation, a meeting or an observation ends with something someone must do. F-027 to F-029 describe follow ups (tiltak): an owner, a deadline, a priority, the teachers it concerns, subtasks, progress notes, a deadline that moves only with a reason, and a step where someone checks the work. F-028 also says a follow up can be created from another case and linked back. Spec 0003 designed `case_link` for exactly this and left it for #21 or #27, whichever came first.

The forces: the case model (spec 0003) and permission model (spec 0004) already give owners, due dates with reasons, entries, sections and people; a new type should be declarations, not new machinery. Two things are new: a checker who is not the owner and who alone (with leaders) can close, and a link between cases that must never leak a case to someone who cannot see it. Follow ups name teachers, so the same GDPR minimisation as deviations applies. Spec 0018 adds the shared `category` column and the list helper this builds on.

## Options considered

### Option 1: declared type, a `controller` person role, two registry rules, `case_link` as designed (chosen)

**Pros**: the checker is a person on the case, so visibility, the inbox and the timeline follow from rules that exist; the link table is the one already designed; later types get "create from" by declaring `spawns`.
**Cons**: two new registry rules every type reads; links hidden per viewer can confuse two people comparing screens.

### Option 2: the faglig leder always controls

No controller field; `for_control` routes to the leader (or the area's deputy).

**Pros**: no new role or rule; simplest.
**Cons**: the leader becomes the bottleneck for every check, and a deputy or the person who asked cannot be the checker.

### Option 3: links as a field on the follow up (`source_case_id`)

**Pros**: no new table.
**Cons**: one source only, no `related` links for #27, and a spine column spec 0003 already decided against.

## Rationale

Kasper's picks (2026-10-16), with runners up: a **named controller** (runner up: the leader always controls), **affected teachers see the follow up** (runner up: listed with no access), **leaders create follow ups** (runner up: everyone), **priority is the case's severity** (runner up: its own field). Option 1 follows from them: a named controller needs a person role and a rule on who leaves the step, and "they see it" is what `affected` already means.

Decided in the spec (runner up in brackets): control is optional, the owner may close directly [control always required]; subtasks as one document with ids [an entries section, which cannot be unticked]; links shown only when both ends are visible [show a "hidden case" placeholder, which leaks existence]; linking allowed on closed cases [refuse with `case_frozen`, which blocks the common "conclude, close, then create follow ups" order]; the owner default is the creator [no default].

## Cross check

Another model reviewed the spec against the code (2026-10-16): 12 blocking findings and 8 minor ones, all applied. The ones that changed the design:

- **Into control.** "Send til kontroll" is the only way into `for_control`. This replaced a `personRequired` registry rule, which let a raw move reuse a stale controller.
- **Removing the controller.** Send back and close remove the controller, and only `sendToControl` sets one.
- **`step` on `CaseTarget`.** `CaseTarget` gains `step`, so `stepMovers` can live in `can` and `offeredActions`.
- **Who sees whom.** `peopleReaders` became leader, owner and controller. "Everyone" let teachers see who else a follow up concerns.
- **Link events.** They show only to viewers who can see the other case. Linking is a `link` action in `can`.
- **Inbox.** `inboxLeadersSeeNew: false` keeps open follow ups out of other leaders' "vurder" items, and a `for_control` inbox reason uses the viewer's case roles.
- **Ownership.** The creator is the default owner, so a deputy lead may own their own follow up with no class.
- **Tiltak page.** The default for non-leaders is "Gjelder meg".

Details: the cross-check notes in the project files (`specs/0019-cross-check.md`).
