import { DrizzleQueryError } from 'drizzle-orm'
import pg from 'pg'
import { describe, expect, it } from 'vitest'
import { mapConstraintError } from '../src/errors.ts'

function pgError(code: string, constraint?: string) {
  const error = new pg.DatabaseError('failed', 0, 'error')
  error.code = code
  error.constraint = constraint
  return error
}

describe('mapConstraintError', () => {
  it.each([
    ['23505', 'conflict', 'member_one_faglig_leder'],
    ['23503', 'invalid_reference', 'member_school_fk'],
    ['23514', 'check_failed', 'school_slug_format'],
  ] as const)('maps %s to %s', (code, kind, constraint) => {
    expect(mapConstraintError(pgError(code, constraint))).toEqual({
      kind,
      constraint,
    })
  })

  it('looks through the Drizzle wrapper to the pg error', () => {
    const wrapped = new DrizzleQueryError(
      'update member ...',
      [],
      pgError('23505', 'member_one_per_account'),
    )

    expect(mapConstraintError(wrapped)).toEqual({
      kind: 'conflict',
      constraint: 'member_one_per_account',
    })
  })

  it('gives an empty constraint name when the driver reports none', () => {
    expect(mapConstraintError(pgError('23505'))).toEqual({
      kind: 'conflict',
      constraint: '',
    })
  })

  it('throws a wrapped database error again as the original wrapper', () => {
    const wrapped = new DrizzleQueryError(
      'select * from member',
      [],
      pgError('42501'),
    )

    expect(() => mapConstraintError(wrapped)).toThrow(wrapped)
  })

  it('throws a network error again, even though it also carries a string code', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
    })

    expect(() => mapConstraintError(refused)).toThrow(refused)
  })

  it('throws any other database error again', () => {
    const denied = pgError('42501')
    expect(() => mapConstraintError(denied)).toThrow(denied)
  })

  it('throws an error that did not come from the database again', () => {
    const boom = new Error('boom')
    expect(() => mapConstraintError(boom)).toThrow(boom)
    expect(() => mapConstraintError('text')).toThrow()
  })
})
