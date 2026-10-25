import { can } from '@gront-lys/core/access'
import { osloDay } from '@gront-lys/core/oslo'
import {
  approvalsMatrix,
  type MatrixCell,
  readiness,
} from '@gront-lys/core/readiness'
import { ok } from '@gront-lys/core/result'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { readReadinessFacts } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { type AuthorisationView, authorisationView } from './actions'

// The approvals matrix's server function body (spec 0030), run by `schoolHandler` under
// `teacher.list` (the active faglig leder only) on the app role. Core decides every cell from the
// readiness facts; this adds the names, labels and the row the confirm dialog needs. `now` is read
// once here (AC-11).

export type MatrixCellView = MatrixCell & {
  // The card's confirm dialog edits this row (AC-8): the same record, never a copy.
  readonly row: AuthorisationView
}

export type MatrixRowView = {
  readonly memberId: string
  readonly name: string
  readonly role: MemberRole
  readonly periodEndsOn: string | undefined
  readonly cells: readonly MatrixCellView[]
}

export type ApprovalsMatrixView = {
  readonly columns: readonly {
    readonly code: string
    readonly label: string
    readonly offered: boolean
  }[]
  readonly rows: readonly MatrixRowView[]
  // A closed school: no confirm buttons (AC-1).
  readonly readOnly: boolean
  readonly today: string
  // The "Klasser" tab's count, from the same facts (spec 0022, AC-9).
  readonly red: number
  // B78 has no column (AC-4), so an offered B78 gets a line saying where it is.
  readonly b78Offered: boolean
}

const collator = new Intl.Collator('nb')

export async function getApprovalsMatrixAction(
  { tx, actor, scope }: SchoolHandlerContext<unknown>,
  now = new Date(),
) {
  const today = osloDay(now)
  // The tab's count takes the change notice in only for the faglig leder, who reads it (spec
  // 0038, AC-13).
  const read = await readReadinessFacts(tx, {
    year: Number(today.slice(0, 4)),
    notice: can(actor, { kind: 'school', key: 'school.viewInfo' }).ok
      ? { schoolId: scope.schoolId, today }
      : undefined,
  })
  const matrix = approvalsMatrix(read.facts, today)
  const names = (id: string) => read.names.get(id)
  const rows = matrix.rows.map(
    (r): MatrixRowView => ({
      memberId: r.memberId,
      name: [names(r.memberId)?.givenName, names(r.memberId)?.familyName]
        .filter(Boolean)
        .join(' '),
      role: r.role,
      periodEndsOn: r.periodEndsOn,
      cells: r.cells.flatMap((c) => {
        const row = read.authorisations.get(c.authorisationId)
        return row ? [{ ...c, row: authorisationView(row, today, []) }] : []
      }),
    }),
  )
  // AC-3: family name, then given name, then id, in bokmål order.
  const sorted = [...rows].sort(
    (a, b) =>
      collator.compare(
        names(a.memberId)?.familyName ?? '',
        names(b.memberId)?.familyName ?? '',
      ) ||
      collator.compare(
        names(a.memberId)?.givenName ?? '',
        names(b.memberId)?.givenName ?? '',
      ) ||
      a.memberId.localeCompare(b.memberId),
  )
  const view: ApprovalsMatrixView = {
    columns: matrix.columns.map((c) => ({
      ...c,
      label: read.labels.get(c.code) ?? c.code,
    })),
    rows: sorted,
    readOnly: !can(actor, { kind: 'school', key: 'authorisation.confirm' }).ok,
    today,
    red: readiness(read.facts, today).counts.red,
    b78Offered: read.facts.offered.some((c) => c.code === 'B78'),
  }
  return ok(view)
}
