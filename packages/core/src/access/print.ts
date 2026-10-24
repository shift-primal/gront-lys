import { isPrintableCaseType } from '../print/cases.ts'
import type { AccessActor } from './actor.ts'
import { type CaseTarget, isCaseLeader } from './case.ts'

// Who may download a case as a PDF (spec 0036, AC-11): a leader of the case (the faglig leder, or
// a deputy lead holding its area on a case that is not restricted), on a printable type. The
// owner representative of spec 0029 is not a case leader, and this must never widen to them.
export function canPrintCase(actor: AccessActor, target: CaseTarget): boolean {
  return isPrintableCaseType(target.type) && isCaseLeader(actor, target)
}
