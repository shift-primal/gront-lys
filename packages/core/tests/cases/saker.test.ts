import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import type { ListedCase } from '../../src/cases/list.ts'
import { sakerRow } from '../../src/cases/saker.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const reporterId = '0199a1b2-0000-7000-8000-00000000000c'
const officeId = '0199a1b2-0000-7000-8000-00000000000f'

function member(memberId: string, role: MemberActor['role']): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas: [] }
}

function listed(extra: Partial<ListedCase> = {}): ListedCase {
  return {
    type: 'tea_deviation',
    number: 3,
    title: 'Ikke meldt inn, B, 12.10.2026',
    stage: 'new',
    step: 'reported',
    severity: undefined,
    classLabel: 'Klasse B',
    area: undefined,
    audience: 'standard',
    category: 'not_registered',
    ownerMemberId: leaderId,
    ownerName: 'Liv Leder',
    dueOn: '2026-10-16',
    createdAt: new Date('2026-10-13T08:00:00Z'),
    people: [{ memberId: reporterId, role: 'reporter' }],
    reporterName: 'Rita Melder',
    sectionValues: { report: { registrationType: 'backfill' } },
    ...extra,
  }
}

// Spec 0032, AC-14: one Saker row of any kind, its reference as stored.
describe('sakerRow', () => {
  it('carries the spine a row shows, the reference in its stored form', () => {
    expect(sakerRow(member(leaderId, 'faglig_leder'), listed())).toEqual({
      reference: 'TEA-3',
      kind: 'tea_deviation',
      title: 'Ikke meldt inn, B, 12.10.2026',
      stepKey: 'reported',
      stage: 'new',
      dueOn: '2026-10-16',
      backfill: true,
      ownerName: 'Liv Leder',
    })
  })

  it('shows a historic TEA registration only to a reader of its report (spec 0021, AC-5)', () => {
    expect(sakerRow(member(officeId, 'office'), listed()).backfill).toBe(false)
  })

  it('never marks another kind as backfilled', () => {
    const row = sakerRow(
      member(leaderId, 'faglig_leder'),
      listed({ type: 'follow_up', step: 'open', category: undefined }),
    )
    expect(row).toMatchObject({ reference: 'TIL-3', backfill: false })
  })
})
