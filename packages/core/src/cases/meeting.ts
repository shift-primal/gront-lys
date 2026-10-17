import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type { CaseError, CaseEvent, CaseState } from './case.ts'
import type { SectionEntries, StepCheckInput } from './define.ts'
import { chainRootOf, entryChains } from './entries.ts'

// A meeting's date, step and decision rules (spec 0020, AC-7 to AC-10), shared by the type's
// declaration and the flows. Pure: today and the linked ids come in from the edge.

// The entries section the decisions live in, and the steps a meeting is held and closed at.
export const meetingDecisionsSection = 'decisions'
const heldSteps: readonly string[] = ['held', 'closed']

// Whether the meeting's date is after today in Europe/Oslo (AC-7): it is not held yet.
export function meetingInFuture(
  meeting: { readonly dueOn: string | undefined },
  today: string,
): boolean {
  return meeting.dueOn !== undefined && meeting.dueOn > today
}

// One decision chain as the close and the page read it (AC-8): its root, its current entry and
// whether it still needs its follow up.
export type DecisionState = {
  readonly rootId: string
  // The chain's latest entry by time.
  readonly current: CaseEvent
  readonly needsFollowUp: boolean
  readonly redacted: boolean
  // A follow up is linked to the root (`app_decision_linked`), whoever can see it.
  readonly linked: boolean
  // Needs a follow up (or is redacted) and has none.
  readonly open: boolean
}

function needsFollowUpOf(event: CaseEvent): boolean {
  const content = event.body?.content
  return (
    typeof content === 'object' &&
    content !== null &&
    (content as { needsFollowUp?: unknown }).needsFollowUp === true
  )
}

// Every decision of a meeting by chain (AC-8): grouped by root, the latest entry by time as the
// current state; a redacted latest entry counts as needing a follow up, until a follow up is linked
// to its root or a leader corrects it with a new entry. `links` are the linked root ids.
export function decisionStates(
  entries: SectionEntries,
  links: readonly string[],
): readonly DecisionState[] {
  const linked = new Set(links)
  return entryChains(entries, meetingDecisionsSection).map((chain) => {
    const redacted = chain.current.redaction !== undefined
    const needsFollowUp = !redacted && needsFollowUpOf(chain.current)
    const isLinked = linked.has(chain.rootId)
    return {
      rootId: chain.rootId,
      current: chain.current,
      needsFollowUp,
      redacted,
      linked: isLinked,
      open: (needsFollowUp || redacted) && !isLinked,
    }
  })
}

// The open decisions (AC-8): those whose current state needs a follow up, or is redacted, with no
// follow up linked to their root. A follow up later cancelled still counts as made.
export function openDecisions(
  entries: SectionEntries,
  links: readonly string[],
): readonly DecisionState[] {
  return decisionStates(entries, links).filter((d) => d.open)
}

// The root of the decision a follow up is made from (AC-9): the event must be an entry of the
// meeting's `decisions` section, and no follow up may be linked to its root yet. Anything else,
// an event of another case or another section included, is `invalid_source`.
export function decisionSource(input: {
  readonly sourceCaseId: string
  readonly eventId: string
  readonly entries: SectionEntries
  readonly links: readonly string[]
}): Result<string, 'invalid_source'> {
  const own = input.entries.filter((e) => e.caseId === input.sourceCaseId)
  const root = chainRootOf(own, meetingDecisionsSection, input.eventId)
  if (root === undefined || input.links.includes(root)) {
    return err('invalid_source')
  }
  return ok(root)
}

// The meeting's `stepCheck` (AC-10): never held or closed before its date (`meeting_in_future`),
// and never closed with an open decision (`decisions_open`).
export function meetingStepCheck(
  state: CaseState,
  to: string,
  input: StepCheckInput,
): CaseError | undefined {
  if (
    heldSteps.includes(to) &&
    meetingInFuture(state.case, osloDay(input.now))
  ) {
    return 'meeting_in_future'
  }
  if (to === 'closed' && openDecisions(input.entries, input.links).length > 0) {
    return 'decisions_open'
  }
  return undefined
}

// The meeting's `reopenStep` (AC-1, AC-7): `planned` while its date is after today, else `held`.
// A closed meeting never has a future date, so it always reopens to `held`.
export function meetingReopenStep(
  state: CaseState,
  today: string,
): 'planned' | 'held' {
  return meetingInFuture(state.case, today) ? 'planned' : 'held'
}
