import { describe, expect, it, vi } from 'vitest'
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
  it('fails without a valid env rather than skip the check, and never runs the handler', async () => {
    vi.stubEnv('DATABASE_URL', '')
    let ran = false
    const handler = schoolHandler('case.list', async () => {
      ran = true
      return 'rows'
    })
    await expect(handler({ data: { slug: 'trafikkskolen' } })).rejects.toThrow(
      /Invalid environment/,
    )
    expect(ran).toBe(false)
    vi.unstubAllEnvs()
  })
})
