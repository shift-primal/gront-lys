import type { CaseEventKind } from './values.ts'

// What a case's timeline says about where it has been (spec 0021, AC-7), for the rules that
// depend on its history and not only on its row: which sections were saved since the case last
// entered its current step (`sectionRequiredSinceEntry`), and the step a closed or cancelled case
// left (a TEA deviation's `reopenStep`, and who may reopen it). The edge folds it from the
// timeline with `caseTrail` and passes it in on the state; core never reads a clock for it, only
// the order of the events.
export type CaseTrail = {
  // The section keys with a `section_saved` after the latest `step_changed` or `reopened` into
  // the current step; every saved section when the case never entered it by a move (its first
  // step).
  readonly savedSinceEntry: readonly string[]
  // The `from` of the latest `closed` or `cancelled`, when that is the latest move; none on an
  // open case.
  readonly leftStep: string | undefined
}

// One timeline event as `caseTrail` reads it: its kind, its section, and a move's steps.
export type TrailEvent = {
  readonly kind: CaseEventKind
  readonly sectionKey: string | undefined
  readonly from: string | undefined
  readonly to: string | undefined
}

// The kinds `caseTrail` reads, so the edge loads only those.
export const trailEventKinds = [
  'section_saved',
  'step_changed',
  'reopened',
  'closed',
  'cancelled',
] as const satisfies readonly CaseEventKind[]

const moveKinds: readonly CaseEventKind[] = [
  'step_changed',
  'reopened',
  'closed',
  'cancelled',
]

// The trail of a case at `step`, from its events in timeline order (oldest first).
export function caseTrail(
  events: readonly TrailEvent[],
  step: string,
): CaseTrail {
  let entered = -1
  let lastMove: TrailEvent | undefined
  events.forEach((event, index) => {
    if (!moveKinds.includes(event.kind)) return
    lastMove = event
    if (
      (event.kind === 'step_changed' || event.kind === 'reopened') &&
      event.to === step
    ) {
      entered = index
    }
  })
  const saved = events.flatMap((event, index) =>
    index > entered &&
    event.kind === 'section_saved' &&
    event.sectionKey !== undefined
      ? [event.sectionKey]
      : [],
  )
  return {
    savedSinceEntry: [...new Set(saved)],
    leftStep:
      lastMove?.kind === 'closed' || lastMove?.kind === 'cancelled'
        ? lastMove.from
        : undefined,
  }
}
