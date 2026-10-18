import { can, timelineActor } from '@gront-lys/core/access'
import {
  addTeaEntry,
  caseReference,
  teaDeviation,
  teaDeviationCreate,
  teaReportContent,
  type teaReportForm,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import { teachingRoles } from '@gront-lys/core/tenancy'
import {
  activeLeaderId,
  activeTeachingMembers,
  type ClassOption,
  createCaseRecord,
  findCaseEvent,
  licenceClasses,
  type MemberOption,
  memberStatus,
  updateCase,
} from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { staleOf } from '#/features/cases/actions'
import { categoryLabel, numericDayText } from '#/features/cases/labels'

// The bodies of the TEA deviation server functions (spec 0021), each run by `schoolHandler`
// inside the school's transaction after the school action's check.

export type TeaReportData = z.output<typeof teaReportForm> & {
  readonly slug: string
}

// The title (AC-2): "<feiltype>, <klasse>, <opplæringsdato>", built here with Paraglide and never
// with the elevnummer, so the student never shows in a list, the inbox, a log or an email.
export function teaTitle(input: {
  readonly category: string
  readonly classCode: string
  readonly trainingOn: string
}): string {
  return m.tea_title({
    error: categoryLabel('tea_deviation', input.category),
    classCode: input.classCode,
    date: numericDayText(input.trainingOn),
  })
}

// "Meld TEA-avvik" (AC-2): the case, its reporter and "Meldingen" in one change, owned by the
// active faglig leder (`no_owner` without one). The form's id makes a repeat land on the first
// case. The named teacher's status is read before the create check: every member reads the
// teacher list, so it tells the reporter nothing new. A class code that is no class comes back as
// `invalid_class` from `createCaseRecord`.
export async function createTeaDeviationAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<TeaReportData>) {
  // The form's schema requires the class; its output type cannot say so.
  const { classCode } = data
  if (classCode === undefined) {
    return { ok: false as const, error: 'invalid_content' as const }
  }
  const leaderId = await activeLeaderId(tx)
  const teacher = data.teacherMemberId
    ? await memberStatus(tx, { memberId: data.teacherMemberId })
    : undefined
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const created = await createCaseRecord(tx, {
    id: data.id,
    type: 'tea_deviation',
    actor,
    build: () =>
      teaDeviationCreate(
        {
          id: data.id,
          title: teaTitle({
            category: data.category,
            classCode,
            trainingOn: data.trainingOn,
          }),
          reporterMemberId: actor.memberId,
          activeLeaderId: leaderId,
          classCode,
          category: data.category,
          report: teaReportContent(data),
          teacher,
        },
        ctx,
      ),
  })
  if (!created.ok) return { ok: false as const, error: created.error }
  return {
    ok: true as const,
    value: {
      reference: caseReference('tea_deviation', created.value.number),
    },
  }
}

export type TeaReportOptions = {
  readonly classes: readonly ClassOption[]
  readonly teachers: readonly MemberOption[]
  // Europe/Oslo by the server's clock: the default "Når ble feilen oppdaget?" and the latest date.
  readonly today: string
  // From a teacher card (AC-2): the teacher filled in, only while they are an active teaching
  // member.
  readonly teacherMemberId?: string
}

// The choices on "Meld TEA-avvik" (AC-2): the licence classes, the active teaching members, today,
// and the teacher a teacher card opened it for.
export async function teaReportOptionsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly teacherMemberId?: string | undefined
}>) {
  const creates = can(actor, {
    kind: 'create',
    type: 'tea_deviation',
    audience: teaDeviation.defaultAudience,
    area: undefined,
    ownerIsDefault: true,
  }).ok
  if (!creates) return { ok: false as const, error: 'forbidden' as const }
  const teachers = await activeTeachingMembers(tx)
  const prefill = data.teacherMemberId
    ? await memberStatus(tx, { memberId: data.teacherMemberId })
    : undefined
  const teaches =
    prefill?.status === 'active' &&
    (teachingRoles as readonly string[]).includes(prefill.role)
  const value: TeaReportOptions = {
    classes: await licenceClasses(tx),
    teachers,
    today: osloDay(new Date()),
    ...(teaches && data.teacherMemberId
      ? { teacherMemberId: data.teacherMemberId }
      : {}),
  }
  return { ok: true as const, value }
}

export type TeaEntryData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  // Made by the form when it opens, so a repeated submit adds one entry.
  readonly id: string
  readonly key: string
  readonly content: Record<string, unknown>
  // Share with the reporter at once; needs the share right too (`canChange`).
  readonly share?: boolean
  // The entry this one corrects: entries are never edited (spec 0003).
  readonly correctsEventId?: string
}

// "Sluttrapport" (AC-9): one entry through core's `addTeaEntry`, inside `updateCase`, so `can`
// checks the section's writers (the faglig leder) before anything is read, and core the step
// (`verifying`, or the closed case). The corrected entry is read only after `can` passed.
export async function addTeaEntryAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<TeaEntryData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    replay: { id: data.id, kind: 'entry_added' },
    action: { key: 'addEntry', section: data.key },
    act: async (state) =>
      addTeaEntry(
        state,
        {
          id: data.id,
          key: data.key,
          content: data.content,
          share: data.share,
          correctsEventId: data.correctsEventId,
          corrected: data.correctsEventId
            ? await findCaseEvent(tx, {
                caseId: data.caseId,
                eventId: data.correctsEventId,
              })
            : undefined,
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { id: data.id } }
}
