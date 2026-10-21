import { b96WithoutBe } from '../people/approval-period.ts'
import { latestCheck } from '../people/authorisation.ts'
import type { MemberRole } from '../tenancy/values.ts'
import {
  atSchool,
  heldBy,
  type ReadinessFacts,
  teachingRoles,
} from './readiness.ts'

// The approvals matrix (spec 0030): every teacher against every class, from the same facts and
// the same `teaches` rule as the readiness board, so the two never disagree (AC-11). It names ids
// and class codes only; the words are the web app's.

// Why an active authorisation gives no right to teach the class (AC-7): a part missing after the
// period end (tlf § 19 (1) or (2)), the period ended with no new one typed (§ 21 (1)), or B96
// with no active BE (tlf § 9 (1)).
export type MatrixNoRight = 'tlf_19_1' | 'tlf_19_2' | 'tlf_21' | 'tlf_9_1'

export type MatrixCell = {
  readonly classCode: string
  readonly authorisationId: string
  readonly state: 'waiting' | 'valid' | 'expiring' | 'expired'
  // The latest check's "Gyldig til"; none while waiting.
  readonly validUntil: string | undefined
  readonly noRight: MatrixNoRight | undefined
}

export type MatrixRow = {
  readonly memberId: string
  readonly role: MemberRole
  readonly periodEndsOn: string | undefined
  // One per current authorisation, in column order; a class with none has no cell.
  readonly cells: readonly MatrixCell[]
}

export type MatrixColumn = {
  readonly code: string
  readonly offered: boolean
}

export type ApprovalsMatrix = {
  readonly columns: readonly MatrixColumn[]
  readonly rows: readonly MatrixRow[]
}

// AC-3 to AC-7 on `today` (the Oslo day). Rows keep the facts' order; the edge sorts by name.
export function approvalsMatrix(
  facts: ReadinessFacts,
  today: string,
): ApprovalsMatrix {
  const people = facts.members.filter(
    (m) => atSchool(m) && teachingRoles.includes(m.role),
  )
  const rows = people.map((member): MatrixRow => {
    // B78 is never authorised on its own (spec 0015), so it has no column and no cell.
    const current = heldBy(member, today).filter(
      (h) => h.row.endedOn === undefined && h.row.classCode !== 'B78',
    )
    const activeCodes = current
      .filter((h) => h.active)
      .map((h) => h.row.classCode)
    const cells = current.flatMap((h): MatrixCell[] => {
      // Current rows are never `ended`; the guard narrows the type.
      if (h.state === 'ended') return []
      const b96 = h.row.classCode === 'B96' && b96WithoutBe(activeCodes)
      const noRight: MatrixNoRight | undefined = !h.active
        ? undefined
        : (h.lostTo ?? (b96 ? 'tlf_9_1' : undefined))
      return [
        {
          classCode: h.row.classCode,
          authorisationId: h.row.id,
          state: h.state,
          validUntil: latestCheck(h.row.checks)?.validUntil,
          noRight,
        },
      ]
    })
    return {
      memberId: member.id,
      role: member.role,
      periodEndsOn: member.approvalPeriod?.endsOn,
      cells,
    }
  })
  // AC-4: offered classes but B78, then any other class a listed person holds.
  const offered = new Set(facts.offered.map((c) => c.code))
  const heldCodes = new Set(
    rows.flatMap((r) => r.cells.map((c) => c.classCode)),
  )
  const order = new Map(facts.licenceClasses.map((c) => [c.code, c.sortOrder]))
  const columns = [...new Set([...offered, ...heldCodes])]
    .filter((code) => code !== 'B78')
    .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
    .map((code) => ({ code, offered: offered.has(code) }))
  const rank = new Map(columns.map((c, i) => [c.code, i]))
  return {
    columns,
    rows: rows.map((r) => ({
      ...r,
      cells: [...r.cells].sort(
        (a, b) => (rank.get(a.classCode) ?? 0) - (rank.get(b.classCode) ?? 0),
      ),
    })),
  }
}
