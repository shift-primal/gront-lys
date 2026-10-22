import type { AccessActor } from '../access/actor.ts'
import type { CaseTarget } from '../access/case.ts'
import type { ListedCase } from './list.ts'
import { caseReference } from './registry.ts'
import { teaBackfillKey, teaBackfillShown } from './tea-backfill.ts'
import type { CaseStage } from './values.ts'

// The section key Saker reads for the backfill rule, and nothing else (spec 0021, AC-5).
export const sakerSectionKeys = { report: [teaBackfillKey] } as const

// One row of Saker (spec 0032, AC-14): the spine a row shows, of any kind.
export type SakerRow = {
  readonly reference: string
  readonly kind: string
  readonly title: string
  readonly stepKey: string
  readonly stage: CaseStage
  readonly dueOn?: string
  // A historic TEA registration, shown only to a viewer who reads its report.
  readonly backfill: boolean
  readonly ownerName?: string
}

function targetOf(listed: ListedCase): CaseTarget {
  return {
    type: listed.type,
    step: listed.step,
    ownerMemberId: listed.ownerMemberId,
    audience: listed.audience,
    area: listed.area,
    people: listed.people,
  }
}

export function sakerRow(actor: AccessActor, listed: ListedCase): SakerRow {
  const report = listed.sectionValues?.report
  return {
    reference: caseReference(listed.type, listed.number),
    kind: listed.type,
    title: listed.title,
    stepKey: listed.step,
    stage: listed.stage,
    dueOn: listed.dueOn,
    backfill: teaBackfillShown(
      actor,
      targetOf(listed),
      report?.[teaBackfillKey],
    ),
    ownerName: listed.ownerName,
  }
}
