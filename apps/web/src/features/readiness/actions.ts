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
} from '@gront-lys/core/readiness'
import { ok } from '@gront-lys/core/result'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { type OfferedClass, readReadinessFacts } from '@gront-lys/db'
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

async function compute(tx: Ctx<unknown>['tx'], now: Date) {
  const today = osloDay(now)
  const read = await readReadinessFacts(tx, {
    year: Number(today.slice(0, 4)),
  })
  return { today, read, result: readiness(read.facts, today) }
}

// The board (AC-3 to AC-8).
export async function getReadinessAction(
  { tx, actor }: Ctx<unknown>,
  now = new Date(),
) {
  const { today, read, result } = await compute(tx, now)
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
  const gapOf = <K extends string>(
    gap: ReadinessGap<K>,
  ): ReadinessGapView<K> => ({
    kind: gap.kind,
    tone: gap.tone,
    rule: gap.rule,
    fix: fixOf(gap.fix),
    name: name(gap.memberId),
    classLabel: label(gap.classCode),
    date: gap.date,
    part: gap.part,
    year: gap.year,
  })
  const roles = new Map(read.facts.members.map((m) => [m.id, m.role]))
  const view: ReadinessView = {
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
      gaps: c.gaps.map(gapOf),
    })),
    people: result.people.map((p) => ({
      memberId: p.memberId,
      name: name(p.memberId) ?? '',
      role: roles.get(p.memberId),
      tone: p.tone,
      gaps: p.gaps.map(gapOf),
    })),
    counts: result.counts,
    readOnly: !can(actor, { kind: 'school', key: 'authorisation.confirm' }).ok,
    today,
  }
  return ok(view)
}

// The tab's count and the Innboks line (AC-9, AC-10): the board's own counts (AC-2).
export async function readinessSummaryAction(
  { tx }: Ctx<unknown>,
  now = new Date(),
) {
  const { result } = await compute(tx, now)
  return ok(result.counts)
}
