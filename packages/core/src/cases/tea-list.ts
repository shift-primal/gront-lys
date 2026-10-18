import { z } from 'zod'
import type { AccessActor } from '../access/actor.ts'
import { audienceMatch, type CaseTarget, inAudience } from '../access/case.ts'
import { type CaseBadge, caseBadge } from '../inbox/items.ts'
import type { MemberRole } from '../tenancy/values.ts'
import {
  type CaseListFilters,
  caseListStatuses,
  defaultCaseListStatus,
  type ListedCase,
} from './list.ts'
import { caseReference } from './registry.ts'
import { teaBackfillKey, teaBackfillShown } from './tea-backfill.ts'
import {
  type TeaTiming,
  teaDeviation,
  teaErrorTypes,
  teaNotRegistered,
  teaTimings,
} from './types/tea-deviation.ts'
import { type CaseStage, isFrozen } from './values.ts'

// "TEA-avvik" (spec 0021, AC-10): every TEA deviation the viewer may see, newest first by number,
// 50 a page, through `listCases`. Its report columns come from two sections, `report` and
// `correction`: the list query selects only the keys below, and each row shows them only where
// the viewer reads that section, so the elevnummer never reaches a viewer who does not read the
// report. The leader filters ("Lærer", "Oppdaget fra" and "til") hold only for a leader, and even
// then match only rows where the leader reads the report, so no filter sorts rows by a value the
// viewer cannot see.

// The section keys the list reads, by section, and nothing more.
export const teaListSectionKeys = {
  report: [
    'studentReference',
    'teacherMemberId',
    'foundOn',
    'reportTiming',
    teaBackfillKey,
  ],
  correction: ['correctionTiming'],
} as const satisfies Readonly<Record<string, readonly string[]>>

// The filters as the URL and the server function take them. Every field falls back to its
// default on a value it does not know, as on the deviation list (spec 0018, AC-14): "Status" to
// open cases, the rest to none.
export const teaListFilters = z.object({
  status: z.enum(caseListStatuses).catch(defaultCaseListStatus),
  category: z.enum(teaErrorTypes).optional().catch(undefined),
  // "Lærer": the member the report names; whether it is one the list offers is checked at the edge.
  teacher: z.uuid().optional().catch(undefined),
  // "Oppdaget fra" and "til": the report's `foundOn`, both days included.
  foundFrom: z.iso.date().optional().catch(undefined),
  foundThrough: z.iso.date().optional().catch(undefined),
})

export type TeaListFilters = z.output<typeof teaListFilters>

// The leaders of the list: the faglig leder and the deputy leads, who get the leader filters and
// the teachers they offer. A deputy's filters still match only the cases they lead or own.
export function leadsTeaList(role: MemberRole): boolean {
  return role === 'faglig_leder' || role === 'deputy_lead'
}

// The filters as the server applies them for one viewer (AC-10): for anyone but a leader the
// leader filters are dropped, so their result is the same with or without them. A "Lærer" the
// list does not offer reads as every teacher.
export function teaListApplied(
  filters: TeaListFilters,
  viewer: { readonly role: MemberRole },
  offersTeacher: (memberId: string) => boolean,
): TeaListFilters {
  if (!leadsTeaList(viewer.role)) {
    return { status: filters.status, category: filters.category }
  }
  return {
    status: filters.status,
    category: filters.category,
    teacher:
      filters.teacher !== undefined && offersTeacher(filters.teacher)
        ? filters.teacher
        : undefined,
    foundFrom: filters.foundFrom,
    foundThrough: filters.foundThrough,
  }
}

// Whether any leader filter is set, for the empty state's "Nullstill filter" and the page.
export function teaListHasLeaderFilter(filters: TeaListFilters): boolean {
  return (
    filters.teacher !== undefined ||
    filters.foundFrom !== undefined ||
    filters.foundThrough !== undefined
  )
}

// The applied filters as `listCases` runs them for this viewer: the status's stages and the error
// type on the spine, and the leader filters as a match on `report`, held to the rows where the
// viewer reads it.
export function teaCaseListFilters(
  filters: TeaListFilters,
  actor: AccessActor,
): CaseListFilters {
  const leader = teaListHasLeaderFilter(filters)
  return {
    status: filters.status,
    severity: [],
    category: filters.category,
    section: leader
      ? {
          key: 'report',
          ...(filters.teacher === undefined
            ? {}
            : { equals: { teacherMemberId: filters.teacher } }),
          ...(filters.foundFrom === undefined &&
          filters.foundThrough === undefined
            ? {}
            : {
                range: {
                  key: 'foundOn',
                  from: filters.foundFrom,
                  through: filters.foundThrough,
                },
              }),
          readers: audienceMatch(actor, teaDeviation.sections.report.readers),
        }
      : undefined,
  }
}

// One row of "TEA-avvik" (AC-10). The report columns are none where the viewer does not read the
// section they come from; `report` none means the whole report is hidden, `teacher` none within it
// that no teacher was named.
export type TeaListRow = {
  readonly reference: string
  readonly classLabel: string | undefined
  readonly category: string | undefined
  readonly stage: CaseStage
  readonly step: string
  readonly dueOn: string | undefined
  // The chip (AC-5) while open with a due date: days left, today, days over, or
  // "Etterregistrering" for a historic registration the viewer may know of.
  readonly chip: CaseBadge | undefined
  readonly report:
    | {
        readonly studentReference: string | undefined
        readonly teacher:
          | { readonly memberId: string; readonly name: string | undefined }
          | undefined
        readonly foundOn: string | undefined
      }
    | undefined
  // "Innmeldt" (AC-6): the report's timing, or the correction's for training never reported; none
  // where the viewer does not read that section.
  readonly reported: TeaTiming | undefined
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

function readsSection(
  actor: AccessActor,
  listed: ListedCase,
  key: 'report' | 'correction',
): boolean {
  return inAudience(actor, targetOf(listed), teaDeviation.sections[key].readers)
}

function timingOf(value: string | undefined): TeaTiming {
  return (teaTimings as readonly string[]).includes(value ?? '')
    ? (value as TeaTiming)
    : 'unknown'
}

// `names` holds the names the edge read for the teachers of `teaListTeacherIds`; `now` is the
// edge's clock, for the chip's days in Europe/Oslo.
export function teaListRow(
  actor: AccessActor,
  listed: ListedCase,
  names: ReadonlyMap<string, string | undefined>,
  now: Date,
): TeaListRow {
  const values = listed.sectionValues ?? {}
  const report = values.report
  const readsReport = readsSection(actor, listed, 'report')
  const teacherId = readsReport ? report?.teacherMemberId : undefined
  const timingSection =
    listed.category === teaNotRegistered ? 'correction' : 'report'
  const timingKey =
    timingSection === 'correction' ? 'correctionTiming' : 'reportTiming'
  return {
    reference: caseReference(listed.type, listed.number),
    classLabel: listed.classLabel,
    category: listed.category,
    stage: listed.stage,
    step: listed.step,
    dueOn: listed.dueOn,
    chip:
      isFrozen(listed.stage) || listed.dueOn === undefined
        ? undefined
        : caseBadge(
            {
              stage: listed.stage,
              dueOn: listed.dueOn,
              backfill: teaBackfillShown(
                actor,
                targetOf(listed),
                report?.[teaBackfillKey],
              ),
            },
            now,
          ),
    report: readsReport
      ? {
          studentReference: report?.studentReference,
          teacher: teacherId
            ? { memberId: teacherId, name: names.get(teacherId) }
            : undefined,
          foundOn: report?.foundOn,
        }
      : undefined,
    reported: readsSection(actor, listed, timingSection)
      ? timingOf(values[timingSection]?.[timingKey])
      : undefined,
  }
}

// The teachers a page names, only on the rows where the viewer reads the report, so the edge never
// reads a name it will not show.
export function teaListTeacherIds(
  actor: AccessActor,
  listed: readonly ListedCase[],
): readonly string[] {
  return [
    ...new Set(
      listed.flatMap((l) => {
        const id = l.sectionValues?.report?.teacherMemberId
        return id && readsSection(actor, l, 'report') ? [id] : []
      }),
    ),
  ]
}
