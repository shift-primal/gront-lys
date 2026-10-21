import { can, timelineActor } from '@gront-lys/core/access'
import {
  caseReference,
  hospitering,
  hospiteringChangePeople,
  hospiteringCollegialObserverRoles,
  hospiteringCreate,
  hospiteringMove,
  hospiteringObservedRoles,
  type newHospiteringForm,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import { classesCell } from '@gront-lys/core/people'
import type { CountHospiteringForm } from '@gront-lys/core/planning'
import type { MemberRole } from '@gront-lys/core/tenancy'
import {
  activeLeaderId,
  activeMembers,
  areaOf,
  type ClassOption,
  countHospiteringRecord,
  createCaseRecord,
  hospiteringCounted,
  licenceClasses,
  listOfferedClasses,
  type MemberOption,
  memberStatus,
  memberStatuses,
  readAuthorisationsOf,
  updateCase,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { staleOf } from '#/features/cases/actions'

// The hospitering server function bodies (spec 0026), run by `schoolHandler` inside the school's
// transaction after the school action's check.

export type NewHospiteringData = z.output<typeof newHospiteringForm> & {
  readonly slug: string
}

// "Ny hospitering" (AC-2): the case, its people and its `plan` in one write, with the form's id
// for repeats. On the faglig leder's own the active faglig leder is always an observer, read here,
// with the optional medansvarlig beside them; on a collegial one the one observer the form names.
// The named members' status and role are read under the creator's RLS (every member sees who is
// active, as on "Nytt møte"), and the class's area for a deputy creator, before core checks
// them; `createCaseRecord` then runs `can` with the category and the audience, so a teacher
// creates only a collegial one and no hospitering is open to the whole staff (`forbidden`).
export async function createHospiteringAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<NewHospiteringData>) {
  const area = await areaOf(tx, data.classCode)
  if (!area.ok) return { ok: false as const, error: area.error }
  const leaderId =
    data.category === 'leader' ? await activeLeaderId(tx) : undefined
  const observerMemberIds = [
    ...(leaderId ? [leaderId] : []),
    ...(data.observerMemberId ? [data.observerMemberId] : []),
  ]
  const members = await memberStatuses(tx, [
    data.observedMemberId,
    ...observerMemberIds,
  ])
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const created = await createCaseRecord(tx, {
    id: data.id,
    type: 'hospitering',
    actor,
    build: () =>
      hospiteringCreate(
        {
          id: data.id,
          title: data.title,
          category: data.category,
          observedMemberId: data.observedMemberId,
          observerMemberIds,
          activeLeaderId: leaderId,
          members,
          creatorMemberId: actor.memberId,
          creator: { role: actor.role, deputyAreas: actor.deputyAreas },
          audience: data.audience,
          dueOn: data.dueOn,
          classCode: data.classCode,
          classArea: area.value,
          plan: {
            startsAt: data.startsAt,
            arena: data.arena,
            arenaDetail: data.arenaDetail,
            place: data.place,
            purpose: data.purpose,
            origin: data.origin,
            spotCheckReason: data.spotCheckReason,
          },
        },
        ctx,
      ),
  })
  if (!created.ok) return { ok: false as const, error: created.error }
  return {
    ok: true as const,
    value: { reference: caseReference('hospitering', created.value.number) },
  }
}

export type HospiteringOptions = {
  // The kinds this creator may plan: a teacher only `collegial`, and `leader` only while the
  // school has an active faglig leder.
  readonly categories: readonly string[]
  // Whether the school has an active faglig leder, for the faglig leder's own (AC-2).
  readonly leader?: MemberOption
  // "Hvem observeres": active teachers and deputy leads.
  readonly observable: readonly MemberOption[]
  // "Observatør" on a collegial one: active teachers, deputy leads and the faglig leder.
  readonly collegialObservers: readonly MemberOption[]
  // "Medansvarlig som er med" on the faglig leder's own: active deputy leads.
  readonly deputies: readonly MemberOption[]
  // Each observable member's active class authorisations, in class order, which "Klasse" lists
  // first. Only the faglig leder reads other members' authorisations (RLS), so for anyone else
  // only their own are here.
  readonly authorisedClasses: Readonly<Record<string, readonly string[]>>
  // The school's offered classes, or every licence class while it has none registered.
  readonly classes: readonly ClassOption[]
  // A deputy lead gives a class in their area for the faglig leder's own (AC-2).
  readonly classNeededForLeader: boolean
  readonly creatorMemberId: string
  readonly today: string
}

function withRoles(
  members: readonly MemberOption[],
  roles: Readonly<Record<string, { readonly role: MemberRole }>>,
  allowed: readonly MemberRole[],
): MemberOption[] {
  return members.filter((option) => {
    const role = roles[option.id]?.role
    return role !== undefined && allowed.includes(role)
  })
}

// What "Ny hospitering" offers, only to a role that may create one: `case.create` admits every
// role, and the roster is no one else's business. Today is the Oslo date of the server's clock.
export async function hospiteringOptionsAction({
  tx,
  actor,
}: SchoolHandlerContext<{ readonly slug: string }>) {
  const creates = (category?: string) =>
    can(actor, {
      kind: 'create',
      type: 'hospitering',
      audience: hospitering.defaultAudience,
      area: undefined,
      ownerIsDefault: true,
      category,
    }).ok
  if (!creates()) return { ok: false as const, error: 'forbidden' as const }
  const now = new Date()
  const today = osloDay(now)
  const [members, leaderId, offered, licence] = await Promise.all([
    activeMembers(tx),
    activeLeaderId(tx),
    listOfferedClasses(tx),
    licenceClasses(tx),
  ])
  const roles = await memberStatuses(
    tx,
    members.map((option) => option.id),
  )
  const observable = withRoles(members, roles, hospiteringObservedRoles)
  const authorisations = await readAuthorisationsOf(
    tx,
    observable.map((option) => option.id),
  )
  // Every listed member is active; a `left` profile on an active member is rare, and only moves
  // a class down the list, so the cell reads them as employed.
  const authorisedClasses = Object.fromEntries(
    observable.map((option) => [
      option.id,
      classesCell(
        authorisations.get(option.id) ?? [],
        { status: 'active' },
        { employmentStatus: 'active' },
        today,
      ).codes,
    ]),
  )
  const current = offered.filter((row) => row.removedOn === undefined)
  const value: HospiteringOptions = {
    categories: hospitering.categories.filter(
      (category) =>
        creates(category) && (category !== 'leader' || leaderId !== undefined),
    ),
    ...(leaderId
      ? {
          leader: members.find((option) => option.id === leaderId) ?? {
            id: leaderId,
            name: '',
          },
        }
      : {}),
    observable,
    collegialObservers: withRoles(
      members,
      roles,
      hospiteringCollegialObserverRoles,
    ),
    deputies: withRoles(members, roles, ['deputy_lead']),
    authorisedClasses,
    classes:
      current.length > 0
        ? [
            ...new Map(
              current.map((row) => [
                row.code,
                { code: row.code, label: row.label },
              ]),
            ).values(),
          ]
        : licence,
    classNeededForLeader: actor.role === 'deputy_lead',
    creatorMemberId: actor.memberId,
    today,
  }
  return { ok: true as const, value }
}

export type MoveHospiteringData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  readonly dueOn: string
  readonly reason?: string
}

// "Flytt hospiteringen" (AC-5): core's `hospiteringMove` through `updateCase`, declared as the
// date change it is (`changeDue`: a leader or the owner). Whether a plan line counts it is read
// under the row lock and after `can` passed.
export async function moveHospiteringAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<MoveHospiteringData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'changeFields', fields: ['due'] },
    act: async (state) =>
      hospiteringMove(
        state,
        {
          expectedVersion: data.expectedVersion,
          dueOn: data.dueOn,
          reason: data.reason,
          counted: await hospiteringCounted(tx, state.case.id),
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { version: result.value.case.version } }
}

export type HospiteringPeopleData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly observedMemberId: string
  // The colleague on a collegial one, the optional medansvarlig on the faglig leder's own.
  readonly observerMemberId?: string
}

// "Endre deltakere" (AC-4): core's `hospiteringChangePeople` through `updateCase`, declared as
// the type's own people flow (`changeFlowPeople`: leaders and the owner). As on "Ny
// hospitering", the active faglig leder is always an observer on their own, read here; the named
// members' status and role, and the owner's role, are read only once `can` passed.
export async function changeHospiteringPeopleAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<HospiteringPeopleData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'changeFlowPeople' },
    act: async (state) => {
      const leaderId =
        state.case.category === 'leader' ? await activeLeaderId(tx) : undefined
      const observerMemberIds = [
        ...(leaderId ? [leaderId] : []),
        ...(data.observerMemberId ? [data.observerMemberId] : []),
      ]
      const [members, owner] = await Promise.all([
        memberStatuses(tx, [data.observedMemberId, ...observerMemberIds]),
        memberStatus(tx, { memberId: state.case.ownerMemberId }),
      ])
      return hospiteringChangePeople(
        state,
        {
          observedMemberId: data.observedMemberId,
          observerMemberIds,
          activeLeaderId: leaderId,
          members,
          ownerRole: owner?.role,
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
  return { ok: true as const, value: { version: result.value.case.version } }
}

// "Tell for årsplanen" (AC-7): under `plan.manage`, so only the active faglig leder, spec 0025's
// `countHospitering` in the same transaction, after reading the case under their own visibility.
export async function countHospiteringForPlanAction({
  tx,
  actor,
  scope,
  data,
}: SchoolHandlerContext<CountHospiteringForm & { readonly slug: string }>) {
  return countHospiteringRecord(tx, {
    form: {
      id: data.id,
      lineId: data.lineId,
      caseId: data.caseId,
      note: data.note,
    },
    schoolId: scope.schoolId,
    actor,
    now: new Date(),
  })
}
