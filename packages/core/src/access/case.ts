import type { CasePerson, CaseState } from '../cases/case.ts'
import type { CaseAudience } from '../cases/define.ts'
import { type CaseTypeRegistry, caseTypes } from '../cases/registry.ts'
import {
  type Audience,
  type CasePersonRole,
  casePersonRoles,
} from '../cases/values.ts'
import type { DeputyArea } from '../tenancy/values.ts'
import type { AccessActor } from './actor.ts'

// What the rules need to know about a case the member can already see.
export type CaseTarget = {
  readonly type: string
  // The current step, for the type's `stepMovers` (spec 0019, AC-6).
  readonly step: string
  readonly ownerMemberId: string
  readonly audience: Audience
  readonly area: DeputyArea | undefined
  readonly people: readonly CasePerson[]
  // The step a closed or cancelled case left, from its trail (spec 0021, AC-7), for who may reopen
  // it; none on an open case or when the trail was not loaded.
  readonly leftStep?: string
}

export function caseTarget(state: CaseState): CaseTarget {
  const leftStep = state.trail?.leftStep
  return {
    type: state.case.type,
    step: state.case.step,
    ownerMemberId: state.case.ownerMemberId,
    audience: state.case.audience,
    area: state.area,
    people: state.people,
    ...(leftStep !== undefined ? { leftStep } : {}),
  }
}

// The faglig leder leads every case. A deputy leads the cases in an area they hold, unless
// the case is restricted (tof § 6-6 (5): the faglig leder keeps the main responsibility). Nobody
// leads a case they are on in the type's `observedNotLeader` role (spec 0026, AC-10): the
// observed teacher never leads their own hospitering.
export function isCaseLeader(
  actor: AccessActor,
  target: CaseTarget,
  types: CaseTypeRegistry = caseTypes,
): boolean {
  if (actor.kind !== 'member') return false
  // A type outside the registry (a test fixture) declares no such role.
  const observed = Object.hasOwn(types, target.type)
    ? types[target.type]?.observedNotLeader
    : undefined
  if (
    observed !== undefined &&
    target.people.some(
      (p) => p.memberId === actor.memberId && p.role === observed,
    )
  ) {
    return false
  }
  if (actor.role === 'faglig_leder') return true
  return (
    actor.role === 'deputy_lead' &&
    target.audience !== 'restricted' &&
    target.area !== undefined &&
    actor.deputyAreas.includes(target.area)
  )
}

// Whether the actor is in any of the audiences a type declares. The system is in all of them.
export function inAudience(
  actor: AccessActor,
  target: CaseTarget,
  audiences: readonly CaseAudience[],
  types?: CaseTypeRegistry,
): boolean {
  if (actor.kind !== 'member') return true
  return audiences.some((a) => {
    if (a === 'everyone') return true
    if (a === 'leader') return isCaseLeader(actor, target, types)
    if (a === 'owner') return target.ownerMemberId === actor.memberId
    // The school's active faglig leder, never a deputy, whatever the area or audience (spec 0021,
    // AC-8). A member actor is active by construction: `withSchool` admits only active members.
    if (a === 'faglig_leder') return actor.role === 'faglig_leder'
    return target.people.some(
      (p) => p.memberId === actor.memberId && p.role === a,
    )
  })
}

// `inAudience` as a list query tests it on each row (spec 0021, AC-10): `all` when the actor is
// in the audiences on every case they can see (the faglig leder leads every case, and the system
// is in every audience), else the parts a row can match: owning it, a place on it, or leading it
// as a deputy (an area they hold, on a case that is not restricted). The SQL in `@gront-lys/db`
// only translates this; the rule stays here, beside `inAudience`.
export type AudienceMatch =
  | { readonly kind: 'all' }
  | {
      readonly kind: 'some'
      readonly memberId: string
      readonly owner: boolean
      readonly personRoles: readonly CasePersonRole[]
      readonly leaderAreas: readonly DeputyArea[]
    }

export function audienceMatch(
  actor: AccessActor,
  audiences: readonly CaseAudience[],
): AudienceMatch {
  if (actor.kind !== 'member' || audiences.includes('everyone')) {
    return { kind: 'all' }
  }
  if (
    actor.role === 'faglig_leder' &&
    (audiences.includes('leader') || audiences.includes('faglig_leder'))
  ) {
    return { kind: 'all' }
  }
  return {
    kind: 'some',
    memberId: actor.memberId,
    owner: audiences.includes('owner'),
    personRoles: casePersonRoles.filter((role) => audiences.includes(role)),
    leaderAreas:
      audiences.includes('leader') && actor.role === 'deputy_lead'
        ? actor.deputyAreas
        : [],
  }
}
