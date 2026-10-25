import { can } from '@gront-lys/core/access'
import { osloDay } from '@gront-lys/core/oslo'
import type { ContinuingEducationPart } from '@gront-lys/core/people'
import {
  type CardSection,
  type ClassCover,
  type ClassGapKind,
  type PersonGapKind,
  type ReadinessCounts,
  type ReadinessFix,
  type ReadinessGap,
  type ReadinessRule,
  type ReadinessTone,
  readiness,
  type SchoolGapKind,
  todayGaps,
} from '@gront-lys/core/readiness'
import { ok } from '@gront-lys/core/result'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { type OfferedClass, readReadinessFacts } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import {
  type AuthorisationView,
  authorisationView,
} from '#/features/teachers/actions'

// The readiness board's server function bodies (spec 0022), run by `schoolHandler` under
// `readiness.view` (the active faglig leder only) on the app role. Kept apart from server.ts so
// integration tests drive them through `runSchoolAction`. Core decides every gap; this adds the
// names, labels and the rows the fix dialogs need. `now` is read once here (AC-11).

type Ctx<D> = SchoolHandlerContext<D>

// What a fix opens on the board (AC-7): the dialog's own row, as loaded, or a link.
export type ReadinessFixView =
  | { readonly kind: 'confirm'; readonly row: AuthorisationView }
  | { readonly kind: 'tea'; readonly row: OfferedClass }
  | {
      readonly kind: 'card'
      readonly memberId: string
      readonly name: string
      readonly section: CardSection
    }
  | { readonly kind: 'people' }
  | { readonly kind: 'teachers' }
  // "Legg til linje" on the annual plan for the member (spec 0025, AC-14).
  | { readonly kind: 'plan'; readonly memberId: string; readonly name: string }
  // The change notice page (spec 0038, AC-13).
  | { readonly kind: 'change_notice' }

export type ReadinessGapView<K extends string> = {
  readonly kind: K
  readonly tone: Exclude<ReadinessTone, 'ok'>
  readonly rule: ReadinessRule
  readonly fix: ReadinessFixView | undefined
  // The person the words name (a holder missing cover), the class and the date they carry.
  readonly name: string | undefined
  readonly classLabel: string | undefined
  readonly date: string | undefined
  // The etterutdanning part the words name (spec 0023, AC-9).
  readonly part: ContinuingEducationPart | undefined
  // The plan year the words name (spec 0025, AC-14).
  readonly year: number | undefined
  // How many changes the words count (spec 0038, AC-13).
  readonly count: number | undefined
  // A class a medansvarlig may cover, so its gap names both roles.
  readonly inDeputyArea?: boolean
}

export type ClassRowView = {
  readonly code: string
  readonly label: string
  readonly cover:
    | { readonly by: 'leader' | 'deputy'; readonly name: string }
    | { readonly by: Exclude<ClassCover['by'], 'leader' | 'deputy'> }
  readonly teaConfirmedOn: string | undefined
  readonly teacherCount: number
  readonly tone: ReadinessTone
  readonly gaps: readonly ReadinessGapView<ClassGapKind>[]
}

export type PersonRowView = {
  readonly memberId: string
  readonly name: string
  readonly role: MemberRole | undefined
  readonly tone: ReadinessTone
  readonly gaps: readonly ReadinessGapView<PersonGapKind>[]
}

export type ReadinessView = {
  // The school's own row (spec 0038, AC-13), shown above Klasser when it has a gap.
  readonly school: {
    readonly tone: ReadinessTone
    readonly gaps: readonly ReadinessGapView<SchoolGapKind>[]
  }
  readonly classes: readonly ClassRowView[]
  readonly people: readonly PersonRowView[]
  readonly counts: ReadinessCounts
  // A closed school: no fix buttons (AC-1).
  readonly readOnly: boolean
  readonly today: string
}

const nameOf = (m: {
  readonly givenName: string | undefined
  readonly familyName: string | undefined
}) => [m.givenName, m.familyName].filter(Boolean).join(' ')

// Both callers run under `readiness.view`, the faglig leder's, so the change notice is read too
// (spec 0038, AC-13).
async function compute(tx: Ctx<unknown>['tx'], schoolId: string, now: Date) {
  const today = osloDay(now)
  const read = await readReadinessFacts(tx, {
    year: Number(today.slice(0, 4)),
    notice: { schoolId, today },
  })
  return { today, read, result: readiness(read.facts, today) }
}

type Computed = Awaited<ReturnType<typeof compute>>

// Names, class labels and each gap's view, shared by the board and I dag's rows.
function viewsOf({ read, today }: Computed) {
  const name = (id: string | undefined) => {
    const n = id ? read.names.get(id) : undefined
    return n ? nameOf(n) : undefined
  }
  const label = (code: string | undefined) =>
    code ? (read.labels.get(code) ?? code) : undefined
  const fixOf = (fix: ReadinessFix): ReadinessFixView | undefined => {
    if (fix.kind === 'confirm') {
      const row = read.authorisations.get(fix.authorisationId)
      return row && { kind: 'confirm', row: authorisationView(row, today, []) }
    }
    if (fix.kind === 'tea') {
      const row = read.offered.find((c) => c.code === fix.classCode)
      return row && { kind: 'tea', row }
    }
    if (fix.kind === 'card' || fix.kind === 'plan') {
      return { ...fix, name: name(fix.memberId) ?? '' }
    }
    return fix
  }
  // I dag opens no dialog, so its rows go without the fix's row (`withFix` false).
  const gapOf = <K extends string>(
    gap: ReadinessGap<K>,
    withFix = true,
  ): ReadinessGapView<K> => ({
    kind: gap.kind,
    tone: gap.tone,
    rule: gap.rule,
    fix: withFix ? fixOf(gap.fix) : undefined,
    name: name(gap.memberId),
    classLabel: label(gap.classCode),
    date: gap.date,
    part: gap.part,
    year: gap.year,
    count: gap.count,
    inDeputyArea: gap.deputyArea !== undefined,
  })
  return { name, label, gapOf }
}

// The board (AC-3 to AC-8).
export async function getReadinessAction(
  { tx, actor, scope }: Ctx<unknown>,
  now = new Date(),
) {
  const computed = await compute(tx, scope.schoolId, now)
  const { today, read, result } = computed
  const { name, label, gapOf } = viewsOf(computed)
  const roles = new Map(read.facts.members.map((m) => [m.id, m.role]))
  const view: ReadinessView = {
    school: {
      tone: result.school.tone,
      gaps: result.school.gaps.map((g) => gapOf(g)),
    },
    classes: result.classes.map((c) => ({
      code: c.code,
      label: label(c.code) ?? c.code,
      cover:
        c.cover.by === 'leader' || c.cover.by === 'deputy'
          ? { by: c.cover.by, name: name(c.cover.memberId) ?? '' }
          : { by: c.cover.by },
      teaConfirmedOn: c.teaConfirmedOn,
      teacherCount: c.teacherCount,
      tone: c.tone,
      gaps: c.gaps.map((g) => gapOf(g)),
    })),
    people: result.people.map((p) => ({
      memberId: p.memberId,
      name: name(p.memberId) ?? '',
      role: roles.get(p.memberId),
      tone: p.tone,
      gaps: p.gaps.map((g) => gapOf(g)),
    })),
    counts: result.counts,
    readOnly: !can(actor, { kind: 'school', key: 'authorisation.confirm' }).ok,
    today,
  }
  return ok(view)
}

// Where an I dag row about the board leads (spec 0034, AC-1): a person to their card at the gap's
// section, a class to Klasser. A fix that is a dialog on the board leads where the same dialog is
// offered: an authorisation to confirm to the card's class approvals, TEA to Klasser.
export type TodayGapTarget =
  | {
      readonly kind: 'card'
      readonly memberId: string
      readonly section: CardSection | undefined
    }
  | { readonly kind: 'classes' }
  // The change notice page (spec 0038, AC-13).
  | { readonly kind: 'change_notice' }

// One red row of the board in I dag's Neste (AC-1): its worst gap, and how many more it has.
// `key`, `subject` and `leader` are what core ranks it by (`TodayGap`).
export type TodayGapView = {
  readonly key: string
  readonly subject: 'school' | 'class' | 'person'
  readonly leader: boolean
  // The person's name or the class label ("Klasse B"), and the class code for the lead.
  readonly title: string
  readonly code: string | undefined
  readonly gap: ReadinessGapView<ClassGapKind | PersonGapKind | SchoolGapKind>
  readonly more: number
  readonly target: TodayGapTarget
}

// One dated yellow gap in Senere (AC-4), dated by the gap.
export type TodayDatedGapView = {
  readonly key: string
  readonly dueOn: string
  readonly always: true
  readonly title: string
  readonly code: string | undefined
  readonly gap: ReadinessGapView<ClassGapKind | PersonGapKind>
  readonly target: TodayGapTarget
}

export type ReadinessSummaryView = {
  readonly counts: ReadinessCounts
  readonly red: readonly TodayGapView[]
  readonly dated: readonly TodayDatedGapView[]
}

const sectionOf = (fix: ReadinessFix): CardSection | undefined =>
  fix.kind === 'card'
    ? fix.section
    : fix.kind === 'confirm'
      ? 'klassegodkjenninger'
      : undefined

// The tab's count, the Innboks line and I dag's rows (AC-9, AC-10; spec 0034, AC-1, AC-4): the
// board's own counts (AC-2), and its red rows and dated gaps with their names.
export async function readinessSummaryAction(
  { tx, actor, scope }: Ctx<unknown>,
  now = new Date(),
) {
  const computed = await compute(tx, scope.schoolId, now)
  const { name, label, gapOf } = viewsOf(computed)
  const rows = todayGaps(computed.result, actor.memberId)
  const about = (
    row:
      | { readonly subject: 'school' }
      | { readonly subject: 'class'; readonly code: string }
      | { readonly subject: 'person'; readonly memberId: string },
    fix: ReadinessFix,
  ) =>
    row.subject === 'school'
      ? {
          title: m.notice_title(),
          code: undefined,
          target: { kind: 'change_notice' } as const,
        }
      : row.subject === 'class'
        ? {
            title: label(row.code) ?? row.code,
            code: row.code,
            target: { kind: 'classes' } as const,
          }
        : {
            title: name(row.memberId) ?? '',
            code: undefined,
            target: {
              kind: 'card',
              memberId: row.memberId,
              section: sectionOf(fix),
            } as const,
          }
  const view: ReadinessSummaryView = {
    counts: computed.result.counts,
    red: rows.red.map((row) => ({
      key:
        row.subject === 'school'
          ? 'school'
          : row.subject === 'class'
            ? `class:${row.code}`
            : `person:${row.memberId}`,
      subject: row.subject,
      leader: row.subject === 'person' && row.leader,
      ...about(row, row.gap.fix),
      gap: gapOf(row.gap, false),
      more: row.more,
    })),
    dated: rows.dated.map((row, index) => ({
      key: `gap:${index}`,
      dueOn: row.date,
      always: true,
      ...about(row, row.gap.fix),
      gap: gapOf(row.gap, false),
    })),
  }
  return ok(view)
}
