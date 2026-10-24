import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import { newCaseNotice } from '../../src/cases/new-case-notice.ts'
import { caseTypes } from '../../src/cases/registry.ts'
import { meeting } from '../../src/cases/types/meeting.ts'
import type { MemberRole } from '../../src/tenancy/index.ts'

const leaderId = '00000000-0000-4000-8000-000000000001'

function member(role: MemberRole, memberId: string): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas: [] }
}

const teacher = member('teacher', '00000000-0000-4000-8000-000000000002')
const base = {
  reporter: teacher,
  leaderMemberId: leaderId,
  replayed: false,
  dueOn: undefined,
}

describe('newCaseNotice (spec 0037)', () => {
  it('emails the leader when a teacher, the office or a deputy reports an avvik or a TEA avvik (AC-1)', () => {
    for (const role of ['teacher', 'office', 'deputy_lead'] as const) {
      const reporter = member(role, '00000000-0000-4000-8000-000000000003')
      expect(newCaseNotice({ ...base, type: 'deviation', reporter })).toEqual({
        leaderMemberId: leaderId,
      })
    }
    expect(
      newCaseNotice({ ...base, type: 'tea_deviation', dueOn: '2026-10-28' }),
    ).toEqual({ leaderMemberId: leaderId, dueOn: '2026-10-28' })
  })

  it('never emails for a follow up, a meeting or a hospitering (AC-1)', () => {
    for (const type of ['follow_up', 'meeting', 'hospitering']) {
      expect(newCaseNotice({ ...base, type })).toBeUndefined()
    }
  })

  it('skips the leader’s own report, a school with no leader, a replay and the system (AC-2)', () => {
    const type = 'tea_deviation'
    expect(
      newCaseNotice({
        ...base,
        type,
        reporter: member('faglig_leder', leaderId),
      }),
    ).toBeUndefined()
    expect(
      newCaseNotice({ ...base, type, leaderMemberId: undefined }),
    ).toBeUndefined()
    expect(newCaseNotice({ ...base, type, replayed: true })).toBeUndefined()
    expect(
      newCaseNotice({ ...base, type, reporter: { kind: 'system' } }),
    ).toBeUndefined()
  })

  it('carries a due date only when the type calls it a deadline (AC-5)', () => {
    const types = {
      ...caseTypes,
      dated: { ...meeting, key: 'dated', notifiesLeader: true as const },
    }
    expect(
      newCaseNotice({ ...base, type: 'dated', dueOn: '2026-11-02' }, types),
    ).toEqual({ leaderMemberId: leaderId })
  })
})
