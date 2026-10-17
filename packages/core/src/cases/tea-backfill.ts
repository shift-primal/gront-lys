import type { AccessActor } from '../access/actor.ts'
import { type CaseTarget, inAudience } from '../access/case.ts'
import { teaDeviation } from './types/tea-deviation.ts'

// "Etterregistrering" (spec 0021, AC-5): a TEA deviation whose report says it is a historic
// registration shows that word in place of the red overdue chip, on the case page, the list and
// the inbox alike. The flag is a field of `report`, so it counts only for a viewer who reads
// `report` on that case; anyone else sees the chip the due date gives, as for any case.
export const teaBackfillSection = 'report'
export const teaBackfillKey = 'registrationType'
export const teaBackfillValue = 'backfill'

export function teaBackfillShown(
  actor: AccessActor,
  target: CaseTarget,
  registrationType: string | undefined,
): boolean {
  return (
    target.type === teaDeviation.key &&
    registrationType === teaBackfillValue &&
    inAudience(actor, target, teaDeviation.sections[teaBackfillSection].readers)
  )
}
