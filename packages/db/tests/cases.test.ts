import { describe, expect, it } from 'vitest'
import { caseColumns } from '../src/cases.ts'

describe('caseColumns', () => {
  it('turns a nullable key set to undefined into null, so Drizzle writes it', () => {
    expect(caseColumns({ dueOn: undefined, closedAt: undefined })).toEqual({
      dueOn: null,
      closedAt: null,
    })
  })

  it('leaves out a not null key set to undefined, so the update keeps its value (issue 161)', () => {
    expect(
      caseColumns({ title: undefined, stage: undefined, severity: undefined }),
    ).toEqual({ severity: null })
  })

  it('keeps set values as they are', () => {
    expect(caseColumns({ title: 'Ny tittel', classCode: 'B' })).toEqual({
      title: 'Ny tittel',
      classCode: 'B',
    })
  })
})
