import { m } from '@gront-lys/i18n/messages'
import { roleWord } from '#/features/people/words'
import { ruleWords } from '#/features/readiness/words'
import type { ApprovalsMatrixView } from '#/features/teachers/matrix-actions'
import { day, matrixCellWord } from '#/features/teachers/words'

// The approvals matrix as words (spec 0036, AC-14), from the Godkjenninger page's own view, so
// rows, order and cells are the page's. More than nine classes split into groups of nine, each
// repeating the name; "Regodkjenning" closes the last group.

export const classesPerGroup = 9

export type ApprovalsGroup = {
  readonly columns: readonly string[]
  // Whether this group carries "Regodkjenning" after its classes.
  readonly withPeriod: boolean
  readonly rows: readonly {
    readonly memberId: string
    readonly name: string
    readonly role: string
    readonly cells: readonly (readonly string[])[]
    readonly period: string
  }[]
}

export type ApprovalsPrint = {
  readonly title: string
  readonly groups: readonly ApprovalsGroup[]
}

export function approvalsPrint(view: ApprovalsMatrixView): ApprovalsPrint {
  const columns = view.columns
  const groups = Math.max(1, Math.ceil(columns.length / classesPerGroup))
  return {
    title: m.matrix_caption(),
    groups: Array.from({ length: groups }, (_, g) => {
      const these = columns.slice(
        g * classesPerGroup,
        (g + 1) * classesPerGroup,
      )
      return {
        columns: these.map((c) =>
          c.offered ? c.label : m.matrix_not_offered({ klasse: c.label }),
        ),
        withPeriod: g === groups - 1,
        rows: view.rows.map((row) => ({
          memberId: row.memberId,
          name: row.name || m.audit_deleted_user(),
          role: roleWord(row.role),
          cells: these.map((c) => {
            const cell = row.cells.find((x) => x.classCode === c.code)
            if (!cell) return [m.matrix_cell_none()]
            return [
              matrixCellWord(cell).text,
              ...(cell.noRight
                ? [m.matrix_no_right(), ruleWords[cell.noRight]()]
                : []),
            ]
          }),
          period:
            row.periodEndsOn && row.periodEndsOn < view.today
              ? m.matrix_period_expired({ date: day(row.periodEndsOn) })
              : row.periodEndsOn
                ? day(row.periodEndsOn)
                : m.matrix_period_none(),
        })),
      }
    }),
  }
}
