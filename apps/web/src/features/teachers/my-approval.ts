import { can } from '@gront-lys/core/access'
import { osloDay } from '@gront-lys/core/oslo'
import type { ContinuingEducationPart } from '@gront-lys/core/people'
import {
  type OwnApprovalRow,
  ownApprovalRows,
  type PersonGapKind,
} from '@gront-lys/core/readiness'
import { err, ok } from '@gront-lys/core/result'
import { readAuthorisations, readTeacherCard } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The signed in teacher's or deputy's own approval on their I dag (issue 238): what is missing and
// by when, from their own card, which they may read (`teacher.viewCard` on themselves). The faglig
// leder sees the same through the readiness board, and office has no card, so both get nothing.

export type OwnApprovalView = {
  readonly key: string
  readonly subject: 'own'
  readonly leader: false
  readonly gapKind: PersonGapKind
  readonly part: ContinuingEducationPart | undefined
  readonly dueOn: string
  readonly overdue: boolean
  // In Senere for as long as the part is due, as the board's dated gaps are (spec 0034, AC-4).
  readonly always: true
  // The class codes the part keeps, which the words name (tlf § 19 (1), (2)).
  readonly classCodes: readonly string[]
  // The viewer's name, for the row's avatar.
  readonly name: string
}

export type MyApprovalView = {
  readonly neste: readonly OwnApprovalView[]
  readonly later: readonly OwnApprovalView[]
}

const none: MyApprovalView = { neste: [], later: [] }

export async function myApprovalTodayAction(
  { tx, actor, scope }: SchoolHandlerContext<unknown>,
  now = new Date(),
) {
  if (
    actor.role === 'faglig_leder' ||
    !can(actor, {
      kind: 'school',
      key: 'teacher.viewCard',
      targetMemberId: scope.memberId,
    }).ok
  ) {
    return actor.role === 'faglig_leder' ? ok(none) : err('not_found' as const)
  }
  const card = await readTeacherCard(tx, {
    memberId: scope.memberId,
    withApproval: true,
  })
  if (!card) return err('not_found' as const)
  // Someone who has left teaches nothing here any more.
  if (card.profile.employmentStatus === 'left') return ok(none)
  const authorisations = await readAuthorisations(tx, scope.memberId)
  const rows = ownApprovalRows(
    {
      id: card.member.id,
      role: card.member.role,
      status: card.member.status,
      employmentStatus: card.profile.employmentStatus,
      teachesFirstAid: card.profile.teachesFirstAid,
      approvalPeriod: card.approvalPeriod,
      continuingEducation: card.continuingEducation,
      competences: card.competences,
      authorisations: authorisations.map((a) => ({
        id: a.id,
        classCode: a.classCode,
        version: a.version,
        endedOn: a.endedOn,
        specialEducationOn: a.specialEducationOn,
        checks: a.checks,
      })),
    },
    osloDay(now),
  )
  const name = [card.member.givenName, card.member.familyName]
    .filter(Boolean)
    .join(' ')
  const view = (row: OwnApprovalRow): OwnApprovalView => ({
    key: `own:${row.gap.kind}:${row.gap.part ?? ''}`,
    subject: 'own',
    leader: false,
    gapKind: row.gap.kind,
    part: row.gap.part,
    dueOn: row.gap.date,
    overdue: row.overdue,
    always: true,
    classCodes: row.classCodes,
    name,
  })
  return ok({
    neste: rows.filter((r) => r.neste).map(view),
    later: rows.filter((r) => !r.neste).map(view),
  } satisfies MyApprovalView)
}
