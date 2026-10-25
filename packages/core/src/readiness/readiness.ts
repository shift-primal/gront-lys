import { type NoticeLine, noticeTally } from '../notice/notice.ts'
import { addDays } from '../oslo.ts'
import {
  type ApprovalStatus,
  approvalStatus,
  b96WithoutBe,
  type ContinuingEducationPart,
  type ContinuingEducationRow,
  classGroupOf,
  leaderEducationOn,
} from '../people/approval-period.ts'
import {
  type AuthorisationCheck,
  type AuthorisationState,
  authorisationState,
  isActiveAuthorisation,
  latestCheck,
} from '../people/authorisation.ts'
import {
  type CompetencePeriod,
  type EmploymentStatus,
  firstAidMissing,
  isCurrentCompetence,
} from '../people/teacher.ts'
import { planRoles } from '../planning/values.ts'
import type { DeputyArea, MemberRole, MemberStatus } from '../tenancy/values.ts'

// The compliance readiness board (spec 0022): one pure computation of whether the school is
// lawfully set up. The board, the tab count and the Innboks summary all read this, so they agree
// (AC-2). It names ids and class codes only; the words are the web app's.

export type ReadinessAuthorisation = {
  readonly id: string
  readonly classCode: string
  readonly version: number
  readonly endedOn: string | undefined
  // Spec 0023, AC-19: the day the class's special education was completed.
  readonly specialEducationOn: string | undefined
  readonly checks: readonly Pick<
    AuthorisationCheck,
    'id' | 'confirmedAt' | 'validUntil'
  >[]
}

export type ReadinessMember = {
  readonly id: string
  readonly role: MemberRole
  readonly status: MemberStatus
  readonly employmentStatus: EmploymentStatus
  readonly teachesFirstAid: boolean
  // Spec 0023: the period SVV set and the etterutdanning rows.
  readonly approvalPeriod:
    | { readonly startsOn: string; readonly endsOn: string }
    | undefined
  readonly continuingEducation: readonly ContinuingEducationRow[]
  readonly competences: readonly CompetencePeriod[]
  readonly authorisations: readonly ReadinessAuthorisation[]
}

export type ReadinessFacts = {
  readonly licenceClasses: readonly {
    readonly code: string
    readonly deputyArea: DeputyArea | undefined
    readonly sortOrder: number
  }[]
  // The current offered classes (`removed_on` null).
  readonly offered: readonly {
    readonly code: string
    readonly teaConfirmedOn: string | undefined
  }[]
  readonly members: readonly ReadinessMember[]
  // The current holder of each area, by member id.
  readonly areaHolders: Readonly<Partial<Record<DeputyArea, string>>>
  // Spec 0025, AC-14: who has a line that is not removed in the current Oslo year's plan, by
  // member id; none when that year has no plan.
  readonly planLineMembers: readonly string[]
  // Spec 0038, AC-13: the change notice's pending lines (dismissed ones left out), or `started`
  // false before its starting point; `undefined` for a viewer who may not read it.
  readonly notice:
    | { readonly started: false }
    | { readonly started: true; readonly pending: readonly NoticeLine[] }
    | undefined
}

export type ReadinessTone = 'ok' | 'warning' | 'danger'

// The rule a gap breaks, worded at the edge (AC-8).
export type ReadinessRule =
  | 'tof_5_3_1'
  | 'tof_6_6_1_j'
  | 'tof_6_6_1_f'
  | 'tof_5_2'
  | 'tlf_18'
  | 'tlf_18_5'
  | 'tlf_21'
  | 'tlf_19_1'
  | 'tlf_19_2'
  | 'tlf_19_3'
  | 'svv_new_approval'
  | 'tlf_9_1'
  | 'tof_6_1_5'
  | 'tof_6_6_5'
  | 'tlf_5_1'
  | 'tof_6_6_2'
  | 'tof_5_3_6'

export type CardSection =
  | 'klassegodkjenninger'
  | 'kompetanse'
  | 'godkjenning'
  | 'faglig-medansvarlig'

export type ReadinessFix =
  | { readonly kind: 'confirm'; readonly authorisationId: string }
  | { readonly kind: 'tea'; readonly classCode: string }
  | {
      readonly kind: 'card'
      readonly memberId: string
      readonly section: CardSection
    }
  | { readonly kind: 'people' }
  | { readonly kind: 'teachers' }
  // "Legg til linje" for the member on the annual plan (spec 0025, AC-14).
  | { readonly kind: 'plan'; readonly memberId: string }
  // The change notice page (spec 0038, AC-13).
  | { readonly kind: 'change_notice' }

export type ClassGapKind =
  | 'no_leader'
  | 'not_covered'
  | 'no_teacher'
  | 'cover_expiring'
  | 'cover_lapsing'
  | 'tea_missing'

export type PersonGapKind =
  | 'authorisation_expired'
  | 'authorisation_expiring'
  | 'authorisation_waiting'
  | 'first_aid_instructor_missing'
  | 'approval_period_missing'
  | 'health_due'
  | 'health_unconfirmed'
  | 'continuing_education_due'
  | 'continuing_education_missing'
  | 'continuing_education_on_hold'
  | 'b96_without_be'
  | 'deputy_without_area'
  | 'leader_course_missing'
  | 'plan_line_missing'

// The school's own row (spec 0038, AC-13).
export type SchoolGapKind =
  | 'change_notice_not_started'
  | 'change_notice_overdue'
  | 'change_notice_due'

export type ReadinessGap<K extends string> = {
  readonly kind: K
  readonly tone: Exclude<ReadinessTone, 'ok'>
  readonly rule: ReadinessRule
  readonly fix: ReadinessFix
  // The person the gap is about, when it names one (an area holder, a teacher).
  readonly memberId?: string
  readonly classCode?: string
  readonly authorisationId?: string
  // The date the words carry ("utløper <date>").
  readonly date?: string
  // The etterutdanning part a gap names (spec 0023, AC-9).
  readonly part?: ContinuingEducationPart
  // The plan year a gap names (spec 0025, AC-14).
  readonly year?: number
  // How many changes a change notice gap counts (spec 0038, AC-13).
  readonly count?: number
  // A class a medansvarlig may cover (tof § 6-6 (5)): an uncovered one names both roles.
  readonly deputyArea?: DeputyArea
}

export type ClassCover =
  | { readonly by: 'leader'; readonly memberId: string }
  | { readonly by: 'deputy'; readonly memberId: string }
  | { readonly by: 'not_required' }
  | { readonly by: 'none' }

export type ClassReadiness = {
  readonly code: string
  readonly cover: ClassCover
  readonly teaConfirmedOn: string | undefined
  readonly teacherCount: number
  readonly gaps: readonly ReadinessGap<ClassGapKind>[]
  readonly tone: ReadinessTone
}

export type PersonReadiness = {
  readonly memberId: string
  readonly gaps: readonly ReadinessGap<PersonGapKind>[]
  readonly tone: ReadinessTone
}

export type SchoolReadiness = {
  readonly gaps: readonly ReadinessGap<SchoolGapKind>[]
  readonly tone: ReadinessTone
}

export type Readiness = {
  readonly school: SchoolReadiness
  readonly classes: readonly ClassReadiness[]
  readonly people: readonly PersonReadiness[]
  readonly counts: ReadinessCounts
}

export type ReadinessCounts = { readonly red: number; readonly yellow: number }

// The classes whose authorisation gives cover for a class (AC-4): B78 is never authorised on its
// own and counts through B (spec 0015); only a BE teacher may teach B96 (tlf § 9 (1), since
// 1 March 2026).
export function coveringClasses(code: string): readonly string[] {
  if (code === 'B78') return ['B']
  if (code === 'B96') return ['BE']
  return [code]
}

// Shared with the approvals matrix (spec 0030), which must agree with the board on `teaches`.
export type Held = {
  readonly member: ReadinessMember
  readonly row: ReadinessAuthorisation
  readonly state: AuthorisationState
  readonly active: boolean
  // Active, and the right to teach the class not lost after the period end (spec 0023 amended,
  // AC-23 and AC-24): the only thing that gives cover or counts as a teacher.
  readonly teaches: boolean
  // Which rule took the right, when an active row lost it (the matrix words it, spec 0030).
  readonly lostTo: LostTo | undefined
}

export function heldBy(
  member: ReadinessMember,
  today: string,
): readonly Held[] {
  const rows = member.authorisations.map((row) => {
    const state = authorisationState(row, row.checks, today)
    return { row, state, active: isActiveAuthorisation(state, member, member) }
  })
  const status = statusOf(
    member,
    rows.filter((r) => r.active).map((r) => r.row),
    today,
  )
  return rows.map((r) => {
    const lostTo = r.active ? rightLost(r.row.classCode, status) : undefined
    return { member, ...r, teaches: r.active && lostTo === undefined, lostTo }
  })
}

// Spec 0023: the member's approval status over their active classes, none without a period.
function statusOf(
  member: ReadinessMember,
  activeRows: readonly ReadinessAuthorisation[],
  today: string,
): ApprovalStatus<ReadinessMember['continuingEducation'][number]> | undefined {
  if (member.approvalPeriod === undefined) return undefined
  return approvalStatus(
    {
      role: member.role,
      period: member.approvalPeriod,
      rows: member.continuingEducation,
      activeClasses: activeRows.map((row) => ({
        code: row.classCode,
        specialEducationOn: row.specialEducationOn,
      })),
      leaderEducationOn: leaderEducationOn(member.competences),
    },
    today,
  )
}

type LostTo = 'tlf_19_1' | 'tlf_19_2' | 'tlf_21'

// AC-23: after the end, a missing general part loses every class (tlf § 19 (1)) and a missing
// class group part that group's classes (§ 19 (2)). B78 counts through B, which owes no group.
// AC-24: otherwise, once the period has ended every class is lost until the leader types the new
// one, since renewal shows only on Din side (§ 18 (6), § 20 (1), § 21 (1)). The health reminder
// is `unconfirmed` exactly when today is past the end. A part is only `missing` past the end too,
// so the § 19 rules no longer change cover; they name the more specific reason on the matrix.
function rightLost(
  code: string,
  status: ApprovalStatus<ContinuingEducationRow> | undefined,
): LostTo | undefined {
  const missing = (part: ContinuingEducationPart | undefined) =>
    part !== undefined &&
    status?.parts.some((p) => p.part === part && p.state === 'missing') === true
  if (missing('general')) return 'tlf_19_1'
  if (missing(classGroupOf(code))) return 'tlf_19_2'
  return status?.health === 'unconfirmed' ? 'tlf_21' : undefined
}

// Still at the school: not deactivated and not left (spec 0015, AC-6).
export function atSchool(member: ReadinessMember): boolean {
  return member.status !== 'deactivated' && member.employmentStatus !== 'left'
}

export const teachingRoles: readonly MemberRole[] = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
]

function worst(gaps: readonly { readonly tone: ReadinessTone }[]) {
  if (gaps.some((g) => g.tone === 'danger')) return 'danger' as const
  if (gaps.some((g) => g.tone === 'warning')) return 'warning' as const
  return 'ok' as const
}

// The authorisation an active cover rests on, if any (AC-4).
function activeIn(
  held: readonly Held[],
  codes: readonly string[],
): Held | undefined {
  return held.find((h) => h.teaches && codes.includes(h.row.classCode))
}

// Issue 238: how close a period end must be before a class that hangs on it turns red. The same
// window as an authorisation about to run out, and as I dag's Senere.
export const coverLapseWithinDays = 90

// Issue 238 (tlf § 19 (1) and (2), § 24 (2)): the etterutdanning part whose absence takes this
// held class at the member's period end, when that end is within `coverLapseWithinDays`. The
// general part first, since it takes every class.
function lapsingPart(
  held: Held,
  heldOf: ReadonlyMap<string, readonly Held[]>,
  today: string,
):
  | { readonly part: ContinuingEducationPart; readonly endsOn: string }
  | undefined {
  const endsOn = held.member.approvalPeriod?.endsOn
  if (endsOn === undefined || endsOn > addDays(today, coverLapseWithinDays)) {
    return undefined
  }
  const active = (heldOf.get(held.member.id) ?? [])
    .filter((h) => h.active)
    .map((h) => h.row)
  const group = classGroupOf(held.row.classCode)
  const due = statusOf(held.member, active, today)?.parts.find(
    (p) => p.state === 'due' && (p.part === 'general' || p.part === group),
  )
  return due && { part: due.part, endsOn }
}

// A fix for a missing cover: the card at "Godkjenning og etterutdanning" when an active row lost
// its right to a missing part (AC-23), else confirm the person's current row in the class when one
// exists, else their card at "Klassegodkjenninger" (AC-5).
function coverFix(
  held: readonly Held[],
  memberId: string,
  codes: readonly string[],
) {
  const inClass = held.filter((h) => codes.includes(h.row.classCode))
  if (inClass.some((h) => h.active)) {
    return { kind: 'card', memberId, section: 'godkjenning' } as const
  }
  const current = inClass.find((h) => h.row.endedOn === undefined)
  return current
    ? ({ kind: 'confirm', authorisationId: current.row.id } as const)
    : ({ kind: 'card', memberId, section: 'klassegodkjenninger' } as const)
}

function classReadiness(
  offered: ReadinessFacts['offered'][number],
  area: DeputyArea | undefined,
  facts: ReadinessFacts,
  heldOf: ReadonlyMap<string, readonly Held[]>,
  leader: ReadinessMember | undefined,
  today: string,
): ClassReadiness {
  const code = offered.code
  const codes = coveringClasses(code)
  const gaps: ReadinessGap<ClassGapKind>[] = []
  const teacherCount = facts.members.filter(
    (m) =>
      atSchool(m) &&
      teachingRoles.includes(m.role) &&
      activeIn(heldOf.get(m.id) ?? [], codes) !== undefined,
  ).length

  let cover: ClassCover = { by: 'none' }
  const leaderHeld = leader ? (heldOf.get(leader.id) ?? []) : []
  const holderId = area ? facts.areaHolders[area] : undefined
  const holderHeld = holderId ? (heldOf.get(holderId) ?? []) : []
  if (code === 'S') {
    // tof § 6-6 (3): S needs no cover from the faglig leder.
    cover = { by: 'not_required' }
  } else {
    const byLeader = leader ? activeIn(leaderHeld, codes) : undefined
    const byDeputy = holderId ? activeIn(holderHeld, codes) : undefined
    const covering = byLeader ?? byDeputy
    if (covering) {
      cover = {
        by: byLeader ? 'leader' : 'deputy',
        memberId: covering.member.id,
      }
      // Issue 238: the class hangs on people who all lose it at their period end. With two, the
      // class is uncovered from the later end, so the gap names that person and says "both".
      const lapses = [byLeader, byDeputy].flatMap((h) =>
        h === undefined ? [] : [{ h, lapse: lapsingPart(h, heldOf, today) }],
      )
      const last = lapses
        .flatMap(({ h, lapse }) => (lapse ? [{ h, lapse }] : []))
        .sort((a, b) => (a.lapse.endsOn < b.lapse.endsOn ? 1 : -1))[0]
      if (last && lapses.every((l) => l.lapse !== undefined)) {
        gaps.push({
          kind: 'cover_lapsing',
          tone: 'danger',
          rule: last.lapse.part === 'general' ? 'tlf_19_1' : 'tlf_19_2',
          fix: {
            kind: 'card',
            memberId: last.h.member.id,
            section: 'godkjenning',
          },
          memberId: last.h.member.id,
          classCode: code,
          date: last.lapse.endsOn,
          part: last.lapse.part,
          ...(lapses.length > 1 ? { count: lapses.length } : {}),
        })
      }
      if (covering.state === 'expiring') {
        const latest = latestCheck(covering.row.checks)?.validUntil
        gaps.push({
          kind: 'cover_expiring',
          tone: 'warning',
          rule: 'tlf_18',
          fix: { kind: 'confirm', authorisationId: covering.row.id },
          memberId: covering.member.id,
          classCode: code,
          authorisationId: covering.row.id,
          ...(latest ? { date: latest } : {}),
        })
      }
    } else if (holderId) {
      gaps.push({
        kind: 'not_covered',
        tone: 'danger',
        rule: 'tof_6_6_1_j',
        fix: coverFix(holderHeld, holderId, codes),
        memberId: holderId,
        classCode: code,
      })
    } else if (!leader) {
      gaps.push({
        kind: 'no_leader',
        tone: 'danger',
        rule: 'tof_5_3_1',
        fix: { kind: 'people' },
        classCode: code,
      })
    } else {
      gaps.push({
        kind: 'not_covered',
        tone: 'danger',
        rule: 'tof_6_6_1_j',
        fix: coverFix(leaderHeld, leader.id, codes),
        classCode: code,
        ...(area ? { deputyArea: area } : {}),
      })
    }
  }
  // Yellow: offering a class breaks no rule, only teaching it without a qualified teacher does
  // (tof § 6-6 (1) f, issue 164). Left out beside a red gap, which the leader fixes first.
  if (teacherCount === 0 && !gaps.some((g) => g.tone === 'danger')) {
    gaps.push({
      kind: 'no_teacher',
      tone: 'warning',
      rule: 'tof_6_6_1_f',
      fix: { kind: 'teachers' },
      classCode: code,
    })
  }
  if (offered.teaConfirmedOn === undefined) {
    gaps.push({
      kind: 'tea_missing',
      tone: 'warning',
      rule: 'tof_5_2',
      fix: { kind: 'tea', classCode: code },
      classCode: code,
    })
  }
  return {
    code,
    cover,
    teaConfirmedOn: offered.teaConfirmedOn,
    teacherCount,
    gaps,
    tone: worst(gaps),
  }
}

function personReadiness(
  member: ReadinessMember,
  held: readonly Held[],
  holdsArea: boolean,
  hasPlanLine: boolean,
  today: string,
): PersonReadiness {
  const gaps: ReadinessGap<PersonGapKind>[] = []
  for (const h of held) {
    if (h.row.endedOn !== undefined) continue
    const base = {
      fix: { kind: 'confirm', authorisationId: h.row.id } as const,
      memberId: member.id,
      classCode: h.row.classCode,
      authorisationId: h.row.id,
    }
    const date = latestCheck(h.row.checks)?.validUntil
    if (h.state === 'expired') {
      gaps.push({
        ...base,
        kind: 'authorisation_expired',
        tone: 'danger',
        rule: 'tlf_18',
        ...(date ? { date } : {}),
      })
    } else if (h.state === 'expiring') {
      gaps.push({
        ...base,
        kind: 'authorisation_expiring',
        tone: 'warning',
        rule: 'tlf_18',
        ...(date ? { date } : {}),
      })
    } else if (h.state === 'waiting') {
      gaps.push({
        ...base,
        kind: 'authorisation_waiting',
        tone: 'warning',
        rule: 'tof_6_6_1_f',
      })
    }
  }
  if (firstAidMissing(member.teachesFirstAid, member.competences, today)) {
    gaps.push({
      kind: 'first_aid_instructor_missing',
      tone: 'danger',
      rule: 'tof_6_1_5',
      fix: { kind: 'card', memberId: member.id, section: 'kompetanse' },
      memberId: member.id,
    })
  }
  gaps.push(...approvalGaps(member, held, today))
  const activeCodes = held.filter((h) => h.active).map((h) => h.row.classCode)
  if (b96WithoutBe(activeCodes)) {
    gaps.push({
      kind: 'b96_without_be',
      tone: 'warning',
      rule: 'tlf_9_1',
      fix: {
        kind: 'card',
        memberId: member.id,
        section: 'klassegodkjenninger',
      },
      memberId: member.id,
      classCode: 'B96',
    })
  }
  if (member.role === 'deputy_lead' && !holdsArea) {
    gaps.push({
      kind: 'deputy_without_area',
      tone: 'warning',
      rule: 'tof_6_6_5',
      fix: {
        kind: 'card',
        memberId: member.id,
        section: 'faglig-medansvarlig',
      },
      memberId: member.id,
    })
  }
  if (
    member.role === 'faglig_leder' &&
    !member.competences.some(
      (c) =>
        c.kind === 'faglig_leder_training' && isCurrentCompetence(c, today),
    )
  ) {
    gaps.push({
      kind: 'leader_course_missing',
      tone: 'warning',
      rule: 'tlf_5_1',
      fix: { kind: 'card', memberId: member.id, section: 'kompetanse' },
      memberId: member.id,
    })
  }
  // Spec 0025, AC-14: a teacher or deputy lead with no line in this year's plan, whether or not
  // the plan exists. The faglig leder never gets a line.
  if (
    (planRoles as readonly MemberRole[]).includes(member.role) &&
    !hasPlanLine
  ) {
    gaps.push({
      kind: 'plan_line_missing',
      tone: 'warning',
      rule: 'tof_6_6_2',
      fix: { kind: 'plan', memberId: member.id },
      memberId: member.id,
      year: Number(today.slice(0, 4)),
    })
  }
  const ordered = [
    ...gaps.filter((g) => g.tone === 'danger'),
    ...gaps.filter((g) => g.tone === 'warning'),
  ]
  return { memberId: member.id, gaps: ordered, tone: worst(ordered) }
}

// Issue 238: the member's own approval gaps and the classes they hold, for their own I dag.
export function ownApproval(
  member: ReadinessMember,
  today: string,
): {
  readonly gaps: readonly ReadinessGap<PersonGapKind>[]
  readonly activeCodes: readonly string[]
} {
  const held = heldBy(member, today)
  return {
    gaps: approvalGaps(member, held, today),
    activeCodes: held.filter((h) => h.active).map((h) => h.row.classCode),
  }
}

const partRule: Readonly<Record<ContinuingEducationPart, ReadinessRule>> = {
  general: 'tlf_19_1',
  mc: 'tlf_19_2',
  am146: 'tlf_19_2',
  be: 'tlf_19_2',
  heavy: 'tlf_19_2',
  s: 'tlf_19_2',
  t: 'tlf_19_2',
  leader: 'tlf_19_3',
}

// Spec 0023, AC-7 to AC-9, AC-20: without a period, one yellow gap and nothing else; with one,
// the health reminder and each part owed, yellow in its warning window and red once the period
// has ended without it (the approval is lost, tlf § 19), and yellow for a new approval on hold.
function approvalGaps(
  member: ReadinessMember,
  held: readonly Held[],
  today: string,
): readonly ReadinessGap<PersonGapKind>[] {
  const fix = {
    kind: 'card',
    memberId: member.id,
    section: 'godkjenning',
  } as const
  if (member.approvalPeriod === undefined) {
    return [
      {
        kind: 'approval_period_missing',
        tone: 'warning',
        rule: 'tlf_18',
        fix,
        memberId: member.id,
      },
    ]
  }
  const end = member.approvalPeriod.endsOn
  const status = statusOf(
    member,
    held.filter((h) => h.active).map((h) => h.row),
    today,
  )
  if (status === undefined) return []
  const gaps: ReadinessGap<PersonGapKind>[] = []
  if (status.health !== undefined) {
    // AC-8: red after the end, since the person may not teach until the new period is typed.
    const due = status.health === 'due'
    gaps.push({
      kind: due ? 'health_due' : 'health_unconfirmed',
      tone: due ? 'warning' : 'danger',
      rule: due ? 'tlf_18_5' : 'tlf_21',
      fix,
      memberId: member.id,
      date: end,
    })
  }
  for (const { part, state } of status.parts) {
    const base = { fix, memberId: member.id, date: end, part }
    if (state === 'due') {
      gaps.push({
        ...base,
        kind: 'continuing_education_due',
        tone: 'warning',
        rule: partRule[part],
      })
    } else if (state === 'missing') {
      gaps.push({
        ...base,
        kind: 'continuing_education_missing',
        tone: 'danger',
        rule: partRule[part],
      })
    } else if (state === 'on_hold') {
      gaps.push({
        ...base,
        kind: 'continuing_education_on_hold',
        tone: 'warning',
        rule: 'svv_new_approval',
      })
    }
  }
  return gaps
}

// Counts rows, not gaps: a class or a person with a red gap is one "må fikses", one with only
// yellow gaps one "bør sjekkes" (AC-9, AC-10).
export function readinessCounts(
  rows: readonly { readonly tone: ReadinessTone }[],
): ReadinessCounts {
  return {
    red: rows.filter((r) => r.tone === 'danger').length,
    yellow: rows.filter((r) => r.tone === 'warning').length,
  }
}

// Spec 0038, AC-3 and AC-13: the change notice not set up, or its lines, red when any is past its
// deadline (then counting those), else yellow (counting all).
function schoolReadiness(
  notice: ReadinessFacts['notice'],
  today: string,
): SchoolReadiness {
  if (notice === undefined) return { gaps: [], tone: 'ok' }
  const base = { rule: 'tof_5_3_6', fix: { kind: 'change_notice' } } as const
  if (!notice.started) {
    return {
      gaps: [{ ...base, kind: 'change_notice_not_started', tone: 'warning' }],
      tone: 'warning',
    }
  }
  const { count, overdue } = noticeTally(notice.pending, today)
  if (overdue > 0) {
    return {
      gaps: [
        {
          ...base,
          kind: 'change_notice_overdue',
          tone: 'danger',
          count: overdue,
        },
      ],
      tone: 'danger',
    }
  }
  if (count > 0) {
    return {
      gaps: [{ ...base, kind: 'change_notice_due', tone: 'warning', count }],
      tone: 'warning',
    }
  }
  return { gaps: [], tone: 'ok' }
}

// AC-2 to AC-6: every gap of the school on `today` (the Oslo day). People are those still at the
// school in a teaching role; only those with a gap are listed, worst first.
export function readiness(facts: ReadinessFacts, today: string): Readiness {
  const heldOf = new Map(facts.members.map((m) => [m.id, heldBy(m, today)]))
  const leader = facts.members.find(
    (m) => m.role === 'faglig_leder' && m.status === 'active',
  )
  const classInfo = new Map(facts.licenceClasses.map((c) => [c.code, c]))
  const classes = [...facts.offered]
    .sort(
      (a, b) =>
        (classInfo.get(a.code)?.sortOrder ?? 0) -
        (classInfo.get(b.code)?.sortOrder ?? 0),
    )
    .map((offered) =>
      classReadiness(
        offered,
        classInfo.get(offered.code)?.deputyArea,
        facts,
        heldOf,
        leader,
        today,
      ),
    )
  const holders = new Set(Object.values(facts.areaHolders))
  const planned = new Set(facts.planLineMembers)
  const people = facts.members
    .filter((m) => atSchool(m) && teachingRoles.includes(m.role))
    .map((m) =>
      personReadiness(
        m,
        heldOf.get(m.id) ?? [],
        holders.has(m.id),
        planned.has(m.id),
        today,
      ),
    )
    .filter((p) => p.gaps.length > 0)
    .sort((a, b) => toneRank(b.tone) - toneRank(a.tone))
  const school = schoolReadiness(facts.notice, today)
  return {
    school,
    classes,
    people,
    counts: readinessCounts([school, ...classes, ...people]),
  }
}

function toneRank(tone: ReadinessTone): number {
  return tone === 'danger' ? 2 : tone === 'warning' ? 1 : 0
}
