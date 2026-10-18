import { describe, expect, it } from 'vitest'
import type { AccessActor } from '../../src/access/actor.ts'
import {
  type AudienceMatch,
  audienceMatch,
  type CaseTarget,
  inAudience,
} from '../../src/access/case.ts'
import type { CaseAudience } from '../../src/cases/define.ts'
import type { CasePersonRole } from '../../src/cases/values.ts'
import type { DeputyArea } from '../../src/tenancy/values.ts'

const me = '0199a1b2-0000-7000-8000-00000000000a'
const other = '0199a1b2-0000-7000-8000-00000000000b'

function member(
  role: 'faglig_leder' | 'deputy_lead' | 'teacher' | 'office',
  deputyAreas: readonly DeputyArea[] = [],
): AccessActor {
  return { kind: 'member', memberId: me, role, access: 'full', deputyAreas }
}

// What the list query's SQL does with a match, on one row: the same test, written out.
function rowMatches(match: AudienceMatch, target: CaseTarget): boolean {
  if (match.kind === 'all') return true
  return (
    (match.owner && target.ownerMemberId === match.memberId) ||
    target.people.some(
      (p) =>
        p.memberId === match.memberId && match.personRoles.includes(p.role),
    ) ||
    (target.area !== undefined &&
      match.leaderAreas.includes(target.area) &&
      target.audience !== 'restricted')
  )
}

const actors = [
  member('faglig_leder'),
  member('deputy_lead', ['mc']),
  member('deputy_lead'),
  member('teacher'),
  member('office'),
  { kind: 'system' } as const,
]

const places: readonly (readonly CasePersonRole[])[] = [
  [],
  ['reporter'],
  ['affected'],
  ['reporter', 'affected'],
]

const targets: CaseTarget[] = places.flatMap((roles) =>
  (['standard', 'restricted', 'team'] as const).flatMap((audience) =>
    ([undefined, 'mc', 'tractor'] as const).flatMap((area) =>
      [me, other].map((ownerMemberId) => ({
        type: 'tea_deviation',
        step: 'reported',
        ownerMemberId,
        audience,
        area,
        people: roles.map((role) => ({ memberId: me, role })),
      })),
    ),
  ),
)

const audienceLists: readonly (readonly CaseAudience[])[] = [
  ['leader', 'owner', 'reporter'],
  ['leader', 'owner'],
  ['leader', 'owner', 'faglig_leder'],
  ['faglig_leder'],
  ['affected'],
  ['everyone'],
  [],
]

describe('audienceMatch (spec 0021, AC-10)', () => {
  it('matches exactly the rows `inAudience` lets the actor in on, for every role, place, area and audience', () => {
    for (const actor of actors) {
      for (const audiences of audienceLists) {
        const match = audienceMatch(actor, audiences)
        for (const target of targets) {
          expect(
            rowMatches(match, target),
            `${actor.kind === 'member' ? actor.role : 'system'} ${audiences.join(',')} ${JSON.stringify(target)}`,
          ).toBe(inAudience(actor, target, audiences))
        }
      }
    }
  })

  it('is every row for the faglig leder reading as a leader, and for the system', () => {
    expect(audienceMatch(member('faglig_leder'), ['leader'])).toEqual({
      kind: 'all',
    })
    expect(audienceMatch({ kind: 'system' }, ['owner'])).toEqual({
      kind: 'all',
    })
  })

  it('gives a deputy their areas as a leader, and a teacher only their own places', () => {
    expect(
      audienceMatch(member('deputy_lead', ['mc']), [
        'leader',
        'owner',
        'reporter',
      ]),
    ).toEqual({
      kind: 'some',
      memberId: me,
      owner: true,
      personRoles: ['reporter'],
      leaderAreas: ['mc'],
    })
    expect(
      audienceMatch(member('teacher'), ['leader', 'owner', 'reporter']),
    ).toEqual({
      kind: 'some',
      memberId: me,
      owner: true,
      personRoles: ['reporter'],
      leaderAreas: [],
    })
  })
})
