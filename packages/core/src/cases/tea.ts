import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import { teachingRoles } from '../tenancy/values.ts'
import {
  addEntry,
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CaseState,
  createCase,
  saveSection,
  sectionOpen,
} from './case.ts'
import type { SuggestedMember } from './flows.ts'
import { caseTypeOf } from './registry.ts'
import {
  type TeaReportInput,
  teaDatedSections,
  teaNotRegistered,
  teaReportSchema,
  teaTrainingOn,
} from './types/tea-deviation.ts'
import { isFrozen, type Severity } from './values.ts'

// The rules of a TEA deviation's report and step sections (spec 0021, AC-2 to AC-4), on top of
// each section's schema. Pure: today comes from `ctx.now` in Europe/Oslo, and the members a report
// names come in as the edge read them.

export type TeaReportError =
  | 'student_reference_invalid'
  | 'date_in_future'
  | 'date_before_training'
  | 'tsk_date_not_allowed'
  | 'member_not_found'
  | 'invalid_content'

function isTeachingMember(member: SuggestedMember | undefined): boolean {
  return (
    member?.status === 'active' &&
    (teachingRoles as readonly string[]).includes(member.role)
  )
}

// "Meldingen" as it is stored (AC-2): the section's schema, an elevnummer of 1 to 9 digits
// (`student_reference_invalid`), no date after today (`date_in_future`), no found or TSK date
// before the training (`date_before_training`), no TSK date on training never reported
// (`tsk_date_not_allowed`), and a newly named teacher an active teaching member
// (`member_not_found`). A teacher already saved stays valid when they later leave.
export function teaReport(
  content: unknown,
  input: {
    // The case's error type, the category.
    readonly category: string | undefined
    // The named teacher's status and role, read by the edge; absent when it found none.
    readonly teacher?: SuggestedMember
    readonly savedTeacherId?: string
  },
  ctx: Pick<CaseContext, 'now'>,
): Result<TeaReportInput, TeaReportError> {
  const parsed = teaReportSchema.safeParse(content)
  if (!parsed.success) {
    const reference = parsed.error.issues.some(
      (issue) => issue.path[0] === 'studentReference',
    )
    return err(reference ? 'student_reference_invalid' : 'invalid_content')
  }
  const report = parsed.data
  const today = osloDay(ctx.now)
  const { trainingOn, foundOn, tskReportedOn } = report
  if (tskReportedOn !== undefined && input.category === teaNotRegistered) {
    return err('tsk_date_not_allowed')
  }
  if (
    trainingOn > today ||
    foundOn > today ||
    (tskReportedOn !== undefined && tskReportedOn > today)
  ) {
    return err('date_in_future')
  }
  if (
    foundOn < trainingOn ||
    (tskReportedOn !== undefined && tskReportedOn < trainingOn)
  ) {
    return err('date_before_training')
  }
  const teacher = report.teacherMemberId
  if (
    teacher !== undefined &&
    teacher !== input.savedTeacherId &&
    !isTeachingMember(input.teacher)
  ) {
    return err('member_not_found')
  }
  return ok(report)
}

// "Meld TEA-avvik" (AC-2): the case, its reporter and the `report` section in one change. The
// error type is the category, the class is required, the title is built by the edge from the
// error type, the class and the training date (never the elevnummer), and the due date comes from
// the type's `derivedDue`. With no active faglig leder there is nobody to own it: `no_owner`,
// never the reporter. The create writes the report on the reporter's behalf, which is the only
// write a reporter makes.
export function teaDeviationCreate(
  input: {
    readonly id: string
    readonly title: string
    readonly reporterMemberId: string
    readonly activeLeaderId?: string
    readonly classCode?: string
    readonly category?: string
    readonly severity?: Severity
    readonly dueOn?: string
    readonly report: unknown
    // The named teacher's status and role, read by the edge.
    readonly teacher?: SuggestedMember
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (input.activeLeaderId === undefined) return err('no_owner')
  const report = teaReport(
    input.report,
    { category: input.category, teacher: input.teacher },
    ctx,
  )
  if (!report.ok) return report
  return createCase(
    {
      id: input.id,
      type: 'tea_deviation',
      title: input.title,
      reporterMemberId: input.reporterMemberId,
      activeLeaderId: input.activeLeaderId,
      classCode: input.classCode,
      category: input.category,
      severity: input.severity,
      dueOn: input.dueOn,
      sections: [{ key: 'report', content: report.value }],
    },
    ctx,
  )
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

// One TEA section save (AC-4): a closed or cancelled case and a step the section is not written
// at refuse first (`case_frozen`, `section_closed`), then the section's own rules: the report's
// (`teaReport`, against the case's error type and the teacher it already names), or for a dated
// step section a date not after today and not before the training date. Then `saveSection`, which
// re-derives the due date.
export function saveTeaDocument(
  state: CaseState,
  input: {
    readonly key: string
    readonly content: unknown
    readonly expectedVersion?: number
    // The teacher a report names, read by the edge.
    readonly teacher?: SuggestedMember
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const def = caseTypeOf(state.case.type, ctx.types)
  if (def.key !== 'tea_deviation') return err('unknown_section')
  if (isFrozen(state.case.stage)) return err('case_frozen')
  if (!Object.hasOwn(def.sections, input.key)) return err('unknown_section')
  if (!sectionOpen(def, input.key, state.case.step)) {
    return err('section_closed')
  }
  const saved = state.sections.find((s) => s.key === input.key)?.content
  let content = input.content
  if (input.key === 'report') {
    const report = teaReport(
      input.content,
      {
        category: state.case.category,
        teacher: input.teacher,
        savedTeacherId: textOf(saved?.teacherMemberId),
      },
      ctx,
    )
    if (!report.ok) return report
    content = report.value
  }
  const dateField = Object.hasOwn(teaDatedSections, input.key)
    ? teaDatedSections[input.key as keyof typeof teaDatedSections]
    : undefined
  if (dateField !== undefined && typeof content === 'object' && content) {
    const day = textOf((content as Record<string, unknown>)[dateField])
    const trainingOn = teaTrainingOn(
      Object.fromEntries(state.sections.map((s) => [s.key, s.content])),
    )
    if (day !== undefined && day > osloDay(ctx.now)) {
      return err('date_in_future')
    }
    if (day !== undefined && trainingOn !== undefined && day < trainingOn) {
      return err('date_before_training')
    }
  }
  return saveSection(
    state,
    { key: input.key, content, expectedVersion: input.expectedVersion },
    ctx,
  )
}

// "Sluttrapport" (spec 0021, AC-9): one entry of a TEA deviation's entries section, by the faglig
// leder (its writers, which `can` checks), at `verifying` or on the closed case (`sectionSteps`
// with `writableWhenFrozen`; `section_closed` at any other step, `case_frozen` once cancelled),
// shared with the reporter at once when `share` says so. A correction is a new entry pointing
// back, as in every entries section.
export function addTeaEntry(
  state: CaseState,
  input: Parameters<typeof addEntry>[1],
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const def = caseTypeOf(state.case.type, ctx.types)
  if (def.key !== 'tea_deviation') return err('unknown_section')
  const section = Object.hasOwn(def.sections, input.key)
    ? def.sections[input.key]
    : undefined
  if (section?.kind !== 'entries') {
    return err('unknown_section')
  }
  return addEntry(state, input, ctx)
}
