import { describe, expect, it } from 'vitest'
import { dpaComplete } from '../../src/tenancy/dpa.ts'

describe('dpaComplete (spec 0008)', () => {
  it('needs all three agreement fields', () => {
    const all = {
      dpaSignedOn: '2026-10-01',
      dpaVersion: '2026-10',
      dpaSignedBy: 'Kari',
    }
    expect(dpaComplete(all)).toBe(true)
    expect(dpaComplete({ ...all, dpaSignedOn: undefined })).toBe(false)
    expect(dpaComplete({ ...all, dpaVersion: undefined })).toBe(false)
    expect(dpaComplete({ ...all, dpaSignedBy: undefined })).toBe(false)
  })
})
