import { describe, expect, it } from 'vitest'
import type { AccessActor } from '../../src/access/actor.ts'
import type { CaseTarget } from '../../src/access/case.ts'
import { canPrintCase } from '../../src/access/print.ts'
import type { DeputyArea } from '../../src/tenancy/values.ts'

// Spec 0036, AC-11: a case prints for its leaders, on a printable type, and for nobody else.
const me = '0199a1b2-0000-7000-8000-00000000000a'
const other = '0199a1b2-0000-7000-8000-00000000000b'

function member(
  role: 'faglig_leder' | 'deputy_lead' | 'teacher' | 'office',
  deputyAreas: readonly DeputyArea[] = [],
): AccessActor {
  return { kind: 'member', memberId: me, role, access: 'full', deputyAreas }
}

const target = (input: Partial<CaseTarget> = {}): CaseTarget => ({
  type: 'deviation',
  step: 'reported',
  ownerMemberId: other,
  audience: 'standard',
  area: 'mc',
  people: [],
  ...input,
})

describe('canPrintCase', () => {
  it('lets the faglig leder print an avvik and a TEA avvik, restricted or not', () => {
    for (const type of ['deviation', 'tea_deviation']) {
      for (const audience of ['standard', 'restricted', 'team'] as const) {
        expect(
          canPrintCase(member('faglig_leder'), target({ type, audience })),
        ).toBe(true)
      }
    }
  })

  it('lets a deputy lead print a case in an area they hold, unless it is restricted', () => {
    const deputy = member('deputy_lead', ['mc'])
    expect(canPrintCase(deputy, target())).toBe(true)
    expect(canPrintCase(deputy, target({ audience: 'restricted' }))).toBe(false)
    expect(canPrintCase(deputy, target({ area: 'tractor' }))).toBe(false)
    expect(canPrintCase(deputy, target({ area: undefined }))).toBe(false)
  })

  it('refuses teachers and office, even as owner or reporter, and the other case types', () => {
    for (const role of ['teacher', 'office'] as const) {
      expect(
        canPrintCase(
          member(role),
          target({
            ownerMemberId: me,
            people: [{ memberId: me, role: 'reporter' }],
          }),
        ),
      ).toBe(false)
    }
    for (const type of ['follow_up', 'meeting', 'hospitering']) {
      expect(canPrintCase(member('faglig_leder'), target({ type }))).toBe(false)
    }
    expect(canPrintCase({ kind: 'system' }, target())).toBe(false)
  })
})
