import { describe, expect, it } from 'vitest'
import { isRecordedRead, roleAt } from '../../src/audit/entries.ts'

describe('roleAt', () => {
  const changes = [
    { at: '2026-05-01T10:00:00.000000Z', fromRole: 'teacher' as const },
    { at: '2026-08-01T10:00:00.000000Z', fromRole: 'deputy_lead' as const },
  ]

  it('takes the role left at the first change after the entry', () => {
    expect(roleAt('office', changes, '2026-04-01T10:00:00.000000Z')).toBe(
      'teacher',
    )
    expect(roleAt('office', changes, '2026-06-01T10:00:00.000000Z')).toBe(
      'deputy_lead',
    )
  })

  it('uses the current role when nothing changed later', () => {
    expect(roleAt('office', changes, '2026-09-01T10:00:00.000000Z')).toBe(
      'office',
    )
    expect(roleAt('teacher', [], '2026-09-01T10:00:00.000000Z')).toBe('teacher')
  })

  it('does not count a change at the same instant', () => {
    expect(roleAt('office', changes, '2026-08-01T10:00:00.000000Z')).toBe(
      'office',
    )
  })

  it('does not depend on the order of the changes', () => {
    expect(
      roleAt('office', [...changes].reverse(), '2026-04-01T10:00:00.000000Z'),
    ).toBe('teacher')
  })
})

describe('isRecordedRead', () => {
  it('skips your own card only', () => {
    expect(isRecordedRead('a', 'a')).toBe(false)
    expect(isRecordedRead('a', 'b')).toBe(true)
    expect(isRecordedRead('a', undefined)).toBe(true)
  })
})
