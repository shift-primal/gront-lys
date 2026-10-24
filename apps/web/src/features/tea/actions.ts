import { can, timelineActor } from '@gront-lys/core/access'
import {
  caseReference,
  startTeaCorrection,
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
  licenceClasses,
  loadStepFacts,
  type MemberOption,
  memberStatus,
  updateCase,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import {
  type NewCaseNoticeDeps,
  queueReportNotice,
  staleOf,
} from '#/features/cases/actions'
import { teaTitle } from './title'

// The bodies of the TEA deviation server functions (spec 0021), each run by `schoolHandler`
// inside the school's transaction after the school action's check.

export type TeaReportData = z.output<typeof teaReportForm> & {
  readonly slug: string
}

// "Meld TEA-avvik" (AC-2): the case, its reporter and "Meldingen" in one change, owned by the
// active faglig leder (`no_owner` without one). The form's id makes a repeat land on the first
// case. The named teacher's status is read before the create check: every member reads the
// teacher list, so it tells the reporter nothing new. A class code that is no class comes back as
// `invalid_class` from `createCaseRecord`. Someone else's report emails the faglig leder in the
// same transaction, with the four day deadline (spec 0037).
export async function createTeaDeviationAction(
  school: SchoolHandlerContext<TeaReportData>,
  deps?: NewCaseNoticeDeps,
) {
  const { tx, actor, data } = school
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
  await queueReportNotice(school, created.value, 'tea_deviation', ctx.now, deps)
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

export type StartCorrectionData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  readonly correctorMemberId: string
  readonly reason?: string
}

// "Start retting" and "Send tilbake" (spec 0035, AC-2): who fixes it in TSK and the move to
// `correcting` in one write. The corrector's status is read under the row lock `updateCase` took,
// after the move's check: every member reads who is active, so it tells nobody anything new.
export async function startTeaCorrectionAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<StartCorrectionData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'changeStep' },
    act: async (state) => {
      const facts = await loadStepFacts(tx, state)
      return startTeaCorrection(
        state,
        {
          expectedVersion: data.expectedVersion,
          correctorMemberId: data.correctorMemberId,
          corrector: await memberStatus(tx, {
            memberId: data.correctorMemberId,
          }),
          ...(data.reason !== undefined ? { reason: data.reason } : {}),
          ...(facts ? { facts } : {}),
        },
        ctx,
      )
    },
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { step: result.value.case.step } }
}
