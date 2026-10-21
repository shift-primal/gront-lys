# 0030. Approvals matrix: rationale

## Context

Scope #40 (F-038) asks for one view of every teacher's approvals across classes, from the same rows as the teacher card, so nothing is edited in two places. Specs 0013, 0015, 0022 and 0023 already store everything it needs: the class authorisations and their checks, the approval period and the etterutdanning rows. The readiness board already reads all of it in one fixed set of queries and decides, per authorisation, whether it lets the person teach the class.

Issue 150 also asks two smaller things: whether deputies read the teacher list, and a sort by recertification date.

## Options considered

- **Where**: a third Lærere tab (chosen; the design handoff's 1f matrix sits on Lærere, and the tabs exist), a toggle inside the teacher list (mixes a paged list with a whole school grid), its own menu item (one more item for the same people).
- **Cells**: the recorded state with a separate "Uten undervisningsrett" line (chosen), the recorded state only (a green cell after a lost right misleads, tof § 6-6 (1) f), one merged verdict (hides what Statens vegvesen recorded, which the domain note asks the matrix to mirror).
- **Columns**: offered classes plus any class someone holds (chosen), all 18 authorisable classes (mostly empty columns), offered only (hides a held class the school does not offer, which is still on the card).
- **Write in the matrix**: the card's confirm dialog (chosen; the board already does this), read only (the scope says "read and confirm"), full add, end and remove (duplicates the card for no gain).
- **Deputies**: leader only (chosen by Kasper, 2026-10-21), own area names and valid only (needs an RLS migration), whole school (fails data minimisation).

## Rationale

The faglig-leder agent (2026-10-21, from `docs/legal/`):

- **Deputies**: no rule gives a faglig medansvarlig a right or duty to see colleagues' approvals. tof § 6-6 (1) c and f are the faglig leder's duties; § 6-6 (5) says "Faglig leder har likevel hovedansvaret". SVV 2009 expects the medansvarlig in most of the guidance in their classes, a practical need, not a legal one. GDPR art. 5 (1) c rules out the whole school; the minimum would be names and valid or not in their own classes, with no dates and no actions. Today's RLS lets only the leader and the person read authorisation rows, so any deputy access needs a migration.
- **Recertification**: the law's word is regodkjenning (tlf § 18), and the date is the end of the godkjenningsperiode (§ 18 (6), § 36), which can be extended (§ 30), so the stored end is used, never one computed from a group. The UI says "Regodkjenning".
- **Lost right**: tlf § 19 (1) and (2) take the approval after the period ends without etterutdanning, and § 9 (1) lets only a BE teacher teach B96. Show the recorded state, add a separate labelled marker as Grønt Lys's reading, and never change the recorded state.

Computing the matrix in the readiness module with the board's own `heldBy` keeps the invariant that the board, the card and the matrix agree, with no new read path and no migration (the annual plan holds the migration slot).

## References

- [Issue 150](https://github.com/shift-primal/gront-lys-app/issues/150), F-038 in `docs/domain-research/features/people.md`, design handoff "Lærere 1f".
