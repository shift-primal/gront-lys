import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type { DeputyArea, MemberRole } from '../tenancy/values.ts'
import {
  addPerson,
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CasePerson,
  type CaseState,
  changeFields,
  createCase,
  type NewCaseEvent,
  removePerson,
  saveSection,
} from './case.ts'
import type { SuggestedMember } from './flows.ts'
import { meetingInFuture } from './meeting.ts'
import {
  type HospiteringCategory,
  hospiteringCategories,
  hospiteringCollegialObserverRoles,
  hospiteringObservedRoles,
} from './types/hospitering.ts'
import { type Audience, isFrozen } from './values.ts'

// A hospitering's flows (spec 0026): the create, and its section saves. Pure: the members'
// status and role, the active faglig leder and the class's area come in from the edge.

// Who a hospitering is about and who observes (AC-2, AC-4), as the form or "Endre deltakere"
// names them, with each named member's status and role as the edge read them; a missing id is
// no member.
export type HospiteringPeopleInput = {
  readonly category: HospiteringCategory
  readonly observedMemberId?: string
  // On `leader` the active faglig leder and at most one medansvarlig; on `collegial` one member.
  readonly observerMemberIds: readonly string[]
  // The school's active faglig leder, read by the edge.
  readonly activeLeaderId?: string
  readonly members: Readonly<Record<string, SuggestedMember>>
}

function activeIn(
  member: SuggestedMember | undefined,
  roles: readonly MemberRole[],
): boolean {
  return member?.status === 'active' && roles.includes(member.role)
}

function memberOf(
  input: HospiteringPeopleInput,
  memberId: string,
): SuggestedMember | undefined {
  return Object.hasOwn(input.members, memberId)
    ? input.members[memberId]
    : undefined
}

// The people rules of AC-2 and AC-4, checked before anything is written: exactly one observed,
// an active teacher or deputy lead (`observed_required`); on `leader` the active faglig leder
// always among the observers (`no_owner` with none active, else `observer_required`), plus at
// most one medansvarlig, an active deputy lead; on `collegial` exactly one observer, an active
// teacher, deputy lead or faglig leder; never one person in both roles (`same_person`). The
// people they make: the observed as `observed`, each observer as `observer`.
export function hospiteringPeople(
  input: HospiteringPeopleInput,
): Result<readonly CasePerson[], CaseError> {
  const observed = input.observedMemberId
  if (observed === undefined) return err('observed_required')
  const observers = [...new Set(input.observerMemberIds)]
  if (input.category === 'leader' && input.activeLeaderId === undefined) {
    return err('no_owner')
  }
  if (observers.length === 0) return err('observer_required')
  if (observers.includes(observed)) return err('same_person')
  if (!activeIn(memberOf(input, observed), hospiteringObservedRoles)) {
    return err('member_not_found')
  }
  if (input.category === 'leader') {
    const leader = input.activeLeaderId
    if (leader === undefined || !observers.includes(leader)) {
      return err('observer_required')
    }
    const others = observers.filter((id) => id !== leader)
    if (others.length > 1) return err('invalid_content')
    if (others.some((id) => !activeIn(memberOf(input, id), ['deputy_lead']))) {
      return err('member_not_found')
    }
  } else {
    if (observers.length > 1) return err('invalid_content')
    if (
      observers.some(
        (id) =>
          !activeIn(memberOf(input, id), hospiteringCollegialObserverRoles),
      )
    ) {
      return err('member_not_found')
    }
  }
  return ok([
    { memberId: observed, role: 'observed' },
    ...observers.map(
      (memberId): CasePerson => ({ memberId, role: 'observer' }),
    ),
  ])
}

export type HospiteringPlanInput = {
  readonly startsAt?: string
  readonly arena: string
  readonly arenaDetail?: string
  readonly place?: string
  readonly purpose: string
  readonly origin: string
  readonly spotCheckReason?: string
}

// The plan as stored: no empty keys, and a spot check's reason only on a spot check.
function planContent(plan: HospiteringPlanInput): Record<string, unknown> {
  const { spotCheckReason, ...rest } = plan
  const reason =
    typeof spotCheckReason === 'string'
      ? spotCheckReason.trim() || undefined
      : spotCheckReason
  return Object.fromEntries(
    Object.entries({
      ...rest,
      ...(plan.origin === 'spot_check' ? { spotCheckReason: reason } : {}),
    }).filter(([, v]) => v !== undefined),
  )
}

// "Hvorfor uanmeldt?" (AC-2): a spot check needs its reason.
function planProblem(plan: HospiteringPlanInput): CaseError | undefined {
  const reason = plan.spotCheckReason
  return plan.origin === 'spot_check' &&
    (reason === undefined || (typeof reason === 'string' && !reason.trim()))
    ? 'reason_required'
    : undefined
}

// "Ny hospitering" (spec 0026, AC-2): the case, its people and its `plan` section in one change
// with the form's id. The creator owns it and is its reporter; the observed teacher and the
// observers come from `hospiteringPeople`. A teacher must be the observer or the observed
// (`creator_not_involved`); a deputy lead planning the faglig leder's own hospitering gives a
// class in their area (`field_required`, then `forbidden`), as for a meeting. A teacher creates
// only a collegial one, which `can` checks on the create's category.
export function hospiteringCreate(
  input: HospiteringPeopleInput & {
    readonly id: string
    readonly title: string
    readonly creatorMemberId: string
    // The creator's role and the areas they hold, from the edge's actor.
    readonly creator: {
      readonly role: MemberRole
      readonly deputyAreas: readonly DeputyArea[]
    }
    readonly audience: Audience
    readonly dueOn: string
    readonly classCode?: string
    // The deputy area of `classCode`, read by the edge; none for no class or a class with none.
    readonly classArea?: DeputyArea
    readonly plan: HospiteringPlanInput
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError | 'forbidden'> {
  const created = createCase(
    {
      id: input.id,
      type: 'hospitering',
      title: input.title,
      reporterMemberId: input.creatorMemberId,
      dueOn: input.dueOn,
      classCode: input.classCode,
      category: input.category,
      audience: input.audience,
    },
    ctx,
  )
  if (!created.ok) return created
  const people = hospiteringPeople(input)
  if (!people.ok) return people
  if (
    input.creator.role === 'teacher' &&
    !people.value.some((p) => p.memberId === input.creatorMemberId)
  ) {
    return err('creator_not_involved')
  }
  if (input.creator.role === 'deputy_lead' && input.category === 'leader') {
    if (input.classCode === undefined) return err('field_required')
    if (
      input.classArea === undefined ||
      !input.creator.deputyAreas.includes(input.classArea)
    ) {
      return err('forbidden')
    }
  }
  const problem = planProblem(input.plan)
  if (problem) return err(problem)
  const insert = created.value.insert
  if (!insert) throw new Error('createCase made no case')
  const state: CaseState = {
    case: { ...insert, number: 0, closedAt: undefined, version: 0 },
    area: undefined,
    sections: [],
    people: created.value.addPeople ?? [],
  }
  const added: CasePerson[] = []
  const events: NewCaseEvent[] = []
  for (const person of people.value) {
    const member = memberOf(input, person.memberId)
    const change = addPerson(state, { ...person, member }, ctx)
    if (!change.ok) return change
    added.push(...(change.value.addPeople ?? []))
    events.push(...change.value.events)
  }
  const plan = saveSection(
    state,
    { key: 'plan', content: planContent(input.plan) },
    ctx,
  )
  if (!plan.ok) return plan
  return ok({
    ...created.value,
    addPeople: [...(created.value.addPeople ?? []), ...added],
    sections: plan.value.sections ?? [],
    events: [...created.value.events, ...events, ...plan.value.events],
  })
}

// One save of a hospitering's document section (spec 0026, AC-3): the section's schema, writers
// and steps as for any section, plus the plan's own rule, a spot check's reason
// (`reason_required`). The plan is stored without empty keys, so an unchanged plan writes
// nothing.
export function saveHospiteringDocument(
  state: CaseState,
  input: {
    readonly key: string
    readonly content: Record<string, unknown>
    readonly expectedVersion?: number
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (input.key !== 'plan') return saveSection(state, input, ctx)
  const plan = input.content as HospiteringPlanInput
  const problem =
    typeof plan.origin === 'string' ? planProblem(plan) : undefined
  if (problem) return err(problem)
  return saveSection(
    state,
    {
      key: 'plan',
      content:
        typeof plan.origin === 'string' ? planContent(plan) : input.content,
      expectedVersion: input.expectedVersion,
    },
    ctx,
  )
}

// The roles "Endre deltakere" sets (AC-4): the type's `flowRoles`.
const flowRoles: readonly CasePerson['role'][] = ['observer', 'observed']

// "Endre deltakere" (spec 0026, AC-4): who is observed and who observes, by AC-2's rules
// (`hospiteringPeople`), only while the hospitering is planned (`case_frozen` once closed or
// cancelled, `invalid_transition` once observed). The people who leave are removed and the new
// ones added in one change, each with its own person event, which `canChange` checks as this
// flow. A teacher who owns it stays the observer or the observed (`creator_not_involved`), as when
// they made it. Naming the same people again is an empty change.
export function hospiteringChangePeople(
  state: CaseState,
  input: Omit<HospiteringPeopleInput, 'category'> & {
    // The owner's role, read by the edge.
    readonly ownerRole?: MemberRole
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (current.type !== 'hospitering') return err('invalid_transition')
  if (isFrozen(current.stage)) return err('case_frozen')
  if (current.step !== 'planned') return err('invalid_transition')
  const category = hospiteringCategories.find((c) => c === current.category)
  if (!category) return err('invalid_category')
  const people = hospiteringPeople({ ...input, category })
  if (!people.ok) return people
  if (
    input.ownerRole === 'teacher' &&
    !people.value.some((p) => p.memberId === current.ownerMemberId)
  ) {
    return err('creator_not_involved')
  }
  const same = (a: CasePerson, b: CasePerson) =>
    a.memberId === b.memberId && a.role === b.role
  const before = state.people.filter((p) => flowRoles.includes(p.role))
  const leaving = before.filter((p) => !people.value.some((q) => same(p, q)))
  const coming = people.value.filter((p) => !before.some((q) => same(p, q)))
  const removePeople: CasePerson[] = []
  const addPeople: CasePerson[] = []
  const events: NewCaseEvent[] = []
  for (const person of leaving) {
    const change = removePerson(state, person, ctx)
    if (!change.ok) return change
    removePeople.push(...(change.value.removePeople ?? []))
    events.push(...change.value.events)
  }
  for (const person of coming) {
    const change = addPerson(
      state,
      { ...person, member: memberOf({ ...input, category }, person.memberId) },
      ctx,
    )
    if (!change.ok) return change
    addPeople.push(...(change.value.addPeople ?? []))
    events.push(...change.value.events)
  }
  return ok({
    ...(removePeople.length > 0 ? { removePeople } : {}),
    ...(addPeople.length > 0 ? { addPeople } : {}),
    events,
  })
}

// "Flytt hospiteringen" (spec 0026, AC-5): the date, with its reason (`due_changed`, spec 0003
// AC-5). Once observed, a date after today in Europe/Oslo is `hospitering_in_future`, so an
// observed hospitering never has a future date. While it is counted on a plan line (`counted`,
// read by the edge; spec 0025 AC-9) the date stays as counted (`hospitering_counted`). The
// generic due change refuses a hospitering's date, so this is the only way it moves; the time is
// part of "Planlegging".
export function hospiteringMove(
  state: CaseState,
  input: {
    readonly expectedVersion: number
    readonly dueOn: string
    readonly reason?: string
    readonly counted: boolean
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (current.type !== 'hospitering') return err('invalid_transition')
  if (isFrozen(current.stage)) return err('case_frozen')
  if (input.counted) return err('hospitering_counted')
  if (current.step === 'observed' && meetingInFuture(input, osloDay(ctx.now))) {
    return err('hospitering_in_future')
  }
  return changeFields(
    state,
    {
      expectedVersion: input.expectedVersion,
      dueOn: input.dueOn,
      reason: input.reason,
    },
    ctx,
  )
}
