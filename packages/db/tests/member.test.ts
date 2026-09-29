import { describe, expect, it } from 'vitest'
import { memberColumns } from '../src/member.ts'

describe('memberColumns', () => {
  it('turns a key set to undefined into null, so Drizzle writes it', () => {
    expect(
      memberColumns({ status: 'active', deactivatedAt: undefined }),
    ).toEqual({ status: 'active', deactivatedAt: null })
  })

  it('leaves out a key the change leaves out, so its column keeps its value', () => {
    expect(memberColumns({ status: 'deactivated' })).toEqual({
      status: 'deactivated',
    })
  })

  it('keeps set values as they are', () => {
    const at = new Date('2026-09-29T10:00:00Z')
    expect(
      memberColumns({
        status: 'deactivated',
        deactivatedAt: at,
        role: 'teacher',
      }),
    ).toEqual({ status: 'deactivated', deactivatedAt: at, role: 'teacher' })
  })
})
