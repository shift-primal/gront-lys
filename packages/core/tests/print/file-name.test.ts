import { describe, expect, it } from 'vitest'
import { printFileName } from '../../src/print/file-name.ts'

// Spec 0036, AC-10: dated by the Oslo day of the print.
describe('printFileName', () => {
  // 23.30 UTC on 2 November is 00.30 on 3 November in Oslo.
  const now = new Date('2026-11-02T23:30:00Z')

  it('names the plan, a case and the approvals by school, document and Oslo day', () => {
    expect(printFileName({ kind: 'plan', slug: 'nord', year: 2026 }, now)).toBe(
      'nord-arsplan-2026-2026-11-03.pdf',
    )
    expect(
      printFileName({ kind: 'case', slug: 'nord', reference: 'AVV-12' }, now),
    ).toBe('nord-AVV-12-2026-11-03.pdf')
    expect(printFileName({ kind: 'approvals', slug: 'nord' }, now)).toBe(
      'nord-godkjenninger-2026-11-03.pdf',
    )
    // Spec 0038, AC-20.
    expect(printFileName({ kind: 'notice', slug: 'nord' }, now)).toBe(
      'nord-endringsmelding-2026-11-03.pdf',
    )
  })
})
