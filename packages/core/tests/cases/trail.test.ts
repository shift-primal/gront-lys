import { describe, expect, it } from 'vitest'
import { caseTrail, type TrailEvent } from '../../src/cases/trail.ts'

const saved = (sectionKey: string): TrailEvent => ({
  kind: 'section_saved',
  sectionKey,
  from: undefined,
  to: undefined,
})
const moved = (
  kind: TrailEvent['kind'],
  from: string,
  to: string,
): TrailEvent => ({ kind, sectionKey: undefined, from, to })

describe('caseTrail (spec 0021, AC-7)', () => {
  it('counts every save on a case still at its first step', () => {
    expect(caseTrail([saved('report'), saved('triage')], 'reported')).toEqual({
      savedSinceEntry: ['report', 'triage'],
      leftStep: undefined,
    })
  })

  it('counts only the saves after the latest entry into the step, each once', () => {
    const events = [
      saved('triage'),
      moved('step_changed', 'reported', 'investigating'),
      saved('investigation'),
      moved('step_changed', 'investigating', 'correcting'),
      saved('correction'),
      moved('step_changed', 'correcting', 'notifying'),
      moved('step_changed', 'notifying', 'verifying'),
      moved('step_changed', 'verifying', 'correcting'),
      saved('investigation'),
      saved('investigation'),
    ]
    expect(caseTrail(events, 'correcting')).toEqual({
      savedSinceEntry: ['investigation'],
      leftStep: undefined,
    })
  })

  it('takes a reopen as an entry, and a closed or cancelled case keeps the step it left', () => {
    const cancelled = [
      saved('triage'),
      moved('step_changed', 'reported', 'investigating'),
      moved('cancelled', 'investigating', 'cancelled'),
    ]
    expect(caseTrail(cancelled, 'cancelled').leftStep).toBe('investigating')
    const reopened = [
      ...cancelled,
      moved('reopened', 'cancelled', 'investigating'),
    ]
    expect(caseTrail(reopened, 'investigating')).toEqual({
      savedSinceEntry: [],
      leftStep: undefined,
    })
    const closed = [
      ...reopened,
      saved('investigation'),
      moved('closed', 'verifying', 'closed'),
    ]
    expect(caseTrail(closed, 'closed').leftStep).toBe('verifying')
  })
})
