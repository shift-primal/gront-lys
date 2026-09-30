import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  schoolHandler,
  schoolInput,
} from '../../../src/features/access/school-fn.ts'

describe('schoolInput (spec 0004, AC-1)', () => {
  const schema = schoolInput(z.object({ caseId: z.uuid() }))

  it('adds a checked slug and keeps the function’s own fields', () => {
    const caseId = '0199a1b2-0000-7000-8000-000000000100'
    expect(schema.parse({ caseId, slug: 'trafikkskolen' })).toEqual({
      caseId,
      slug: 'trafikkskolen',
    })
    expect(schema.safeParse({ caseId }).success).toBe(false)
    expect(schema.safeParse({ caseId, slug: 'Ikke gyldig!' }).success).toBe(
      false,
    )
  })
})

describe('schoolHandler', () => {
  it('refuses to run before boot has configured it, rather than skip the check', async () => {
    const handler = schoolHandler('case.list', async () => 'rows')
    expect(() => handler({ data: { slug: 'trafikkskolen' } })).toThrow(
      'configureSchoolFns was never called',
    )
  })
})
