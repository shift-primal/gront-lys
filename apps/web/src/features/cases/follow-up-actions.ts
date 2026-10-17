import { can, timelineActor } from '@gront-lys/core/access'
import {
  type CaseListFilters,
  type CaseListInvolving,
  type CaseListRow,
  type CaseListStatus,
  caseListPageSize,
  caseListRow,
  caseReference,
  defaultCaseListInvolving,
  followUp,
  followUpCreate,
  type newFollowUpForm,
  sendToControl,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import {
  activeMembers,
  activeTeachingMembers,
  anyCases,
  createCaseRecord,
  licenceClasses,
  listCases,
  type MemberOption,
  memberStatus,
  memberStatuses,
  updateCase,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { staleOf } from './actions'

// The follow up server function bodies (spec 0019), run by `schoolHandler` inside the school's
// transaction after the school action's check.

// The validator always fills `affectedMemberIds`; a caller that names none may leave it out.
export type NewFollowUpData = Omit<
  z.output<typeof newFollowUpForm>,
  'affectedMemberIds'
> & {
  readonly slug: string
  readonly affectedMemberIds?: readonly string[]
}

// "Nytt tiltak" (AC-2): the case and its reporter, the creator, in one write. "Ansvarlig" is
// always sent; the creator is the type's default owner, so `ownerIsDefault` holds when they keep
// themself. Every member sees who is active, so reading the owner's status before the create
// check tells a refused creator nothing new. A due date before today is `due_in_past` (core).
// "Flere detaljer" (AC-2) goes into the same change: the affected teachers' status and role are
// read here under the creator's RLS (every member sees the teaching members, spec 0018 AC-6), and
// core writes each as `affected` and the description section; a found date after today is
// `date_in_future`.
export async function createFollowUpAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<NewFollowUpData>) {
  const owner = await memberStatus(tx, { memberId: data.ownerMemberId })
  const affectedMemberIds = data.affectedMemberIds ?? []
  const affected = await memberStatuses(tx, affectedMemberIds)
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const created = await createCaseRecord(tx, {
    id: data.id,
    type: 'follow_up',
    actor,
    build: () =>
      followUpCreate(
        {
          id: data.id,
          title: data.title,
          reporterMemberId: actor.memberId,
          ownerMemberId: data.ownerMemberId,
          owner: owner ? { status: owner.status } : undefined,
          dueOn: data.dueOn,
          severity: data.severity,
          classCode: data.classCode,
          category: data.category,
          text: data.text,
          foundOn: data.foundOn,
          affectedMemberIds,
          affected,
        },
        ctx,
      ),
  })
  if (!created.ok) return { ok: false as const, error: created.error }
  return {
    ok: true as const,
    value: { reference: caseReference('follow_up', created.value.number) },
  }
}

// What the form offers: every active member as "Ansvarlig", the creator first chosen, today in
// Europe/Oslo as the earliest deadline and the latest found date, and for "Flere detaljer" the
// licence classes and the active teaching members "Gjelder lærere" may name. Only for a member who may create a follow up (AC-2):
// `case.create` admits every role, and the roster is no one else's business.
export async function followUpOptionsAction({
  tx,
  actor,
}: SchoolHandlerContext<{ readonly slug: string }>) {
  const allowed = can(actor, {
    kind: 'create',
    type: 'follow_up',
    audience: followUp.defaultAudience,
    area: undefined,
    ownerIsDefault: true,
  })
  if (!allowed.ok) return { ok: false as const, error: allowed.error }
  const members: readonly MemberOption[] = await activeMembers(tx)
  return {
    ok: true as const,
    value: {
      members,
      teachers: await activeTeachingMembers(tx),
      classes: await licenceClasses(tx),
      creatorMemberId: actor.memberId,
      today: osloDay(new Date()),
    },
  }
}

export type FollowUpListData = {
  readonly slug: string
  readonly status: CaseListStatus
  readonly involving?: CaseListInvolving | undefined
  readonly after?: number | undefined
}

export type FollowUpList = {
  readonly rows: readonly CaseListRow[]
  readonly next: number | undefined
  // The filters as applied: "Gjelder" is never left open, it takes the viewer's default.
  readonly filters: {
    readonly status: CaseListStatus
    readonly involving: CaseListInvolving
  }
  // The default "Gjelder" for this viewer, so the URL leaves it out.
  readonly defaultInvolving: CaseListInvolving
  readonly canCreate: boolean
  readonly anyVisible: boolean | undefined
  readonly today: string
}

// "Tiltak" (AC-12): spec 0018's list on follow ups, "Gjelder meg" by default for everyone but
// leaders. RLS decides every row; core each row's columns.
export async function listFollowUpsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<FollowUpListData>) {
  const now = new Date()
  const defaultInvolving = defaultCaseListInvolving(actor.role)
  const involving = data.involving ?? defaultInvolving
  const filters: CaseListFilters = {
    status: data.status,
    severity: [],
    classCode: undefined,
    category: undefined,
    involvingMemberId: involving === 'meg' ? actor.memberId : undefined,
  }
  const page = await listCases(tx, {
    type: 'follow_up',
    filters,
    after: data.after,
    limit: caseListPageSize,
  })
  const anyVisible =
    page.cases.length === 0 && data.after === undefined
      ? await anyCases(tx, { type: 'follow_up' })
      : undefined
  const value: FollowUpList = {
    rows: page.cases.map((c) => caseListRow(actor, c, now)),
    next: page.next,
    filters: { status: data.status, involving },
    defaultInvolving,
    canCreate: followUp.creators.includes(actor.role),
    anyVisible,
    today: osloDay(now),
  }
  return { ok: true as const, value }
}

export type SendToControlData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  readonly controllerMemberId: string
}

// "Send til kontroll" (AC-6): the controller and the move to `for_control` in one change, through
// `updateCase`. `can` checks the move (the owner or a leader of the case) and `canChange` the
// controller with it. The controller's status is read only after `can` passed, so a refused
// sender learns nothing about a member id.
export async function sendFollowUpToControlAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<SendToControlData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'changeStep' },
    act: async (state) =>
      sendToControl(
        state,
        {
          expectedVersion: data.expectedVersion,
          controllerMemberId: data.controllerMemberId,
          controller: await memberStatus(tx, {
            memberId: data.controllerMemberId,
          }),
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { step: result.value.case.step } }
}
