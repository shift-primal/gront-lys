import type { TeaCorrection, TeaReport } from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import type { CasePageData } from '../../../src/features/cases/actions'
import {
  teaCorrectionHint,
  teaDeadlineFact,
  teaDeadlinePrint,
} from '../../../src/features/tea/deadline'

// Issue 237: a fixed TEA case printed "Frist: Ingen frist", and a fix of content "Rettet: For
// sent". The deadline stays, with whether it was met, and a case with none says why.

const report: TeaReport = {
  studentReference: '2938',
  trainingOn: '2026-10-01',
  foundOn: '2026-10-02',
  foundWhere: 'reporting',
  registrationType: 'ordinary',
  reportTiming: 'unknown',
}
const correction = (registeredOn: string): TeaCorrection => ({
  action: 'Meldt inn.',
  registeredOn,
  correctionTiming: 'on_time',
})

type Page = Parameters<typeof teaDeadlineFact>[0]
const page = (fields: Partial<Page> = {}): Page => ({
  type: 'tea_deviation',
  category: 'not_registered',
  teaReport: { content: report, canSave: false },
  dueOn: '2026-10-05',
  ...fields,
})
const fixed = (registeredOn: string, fields: Partial<Page> = {}) =>
  page({
    dueOn: undefined,
    teaCorrection: { content: correction(registeredOn), canSave: false },
    ...fields,
  })

describe('the four day deadline on the case and its printout', () => {
  it('shows an open deadline with its weekday, as derived', () => {
    expect(teaDeadlineFact(page())).toEqual({
      day: 'mandag 5. oktober 2026',
      derived: true,
      cautious: true,
    })
    expect(teaDeadlinePrint(teaDeadlineFact(page()))).toBe(
      'mandag 5. oktober 2026',
    )
  })

  it('keeps the deadline after the fix and says whether it was met', () => {
    const met = teaDeadlineFact(fixed('2026-10-05'))
    expect(met).toMatchObject({
      day: 'mandag 5. oktober 2026',
      short: 'Holdt',
      met: true,
    })
    expect(teaDeadlinePrint(met)).toBe(
      'mandag 5. oktober 2026. Holdt. Registrert riktig i TSK mandag 5. oktober 2026.',
    )
    expect(teaDeadlineFact(fixed('2026-10-06'))).toMatchObject({
      short: 'Ikke holdt',
      met: false,
      status: 'Ikke holdt. Registrert riktig i TSK tirsdag 6. oktober 2026.',
    })
  })

  it('says why a fix of content has no deadline', () => {
    const content = fixed('2026-10-09', {
      category: 'wrong_date',
      teaReport: {
        content: { ...report, tskReportedOn: '2026-10-02' },
        canSave: false,
      },
    })
    expect(teaDeadlineFact(content)).toEqual({
      status:
        'Opplæringen er meldt inn i TSK. Forskriften har ingen frist for å rette innholdet.',
      derived: false,
      cautious: false,
    })
    expect(teaDeadlinePrint(teaDeadlineFact(content))).toBe(
      'Ingen frist. Opplæringen er meldt inn i TSK. Forskriften har ingen frist for å rette innholdet.',
    )
  })

  it('keeps the deadline for a viewer who does not read the fix', () => {
    expect(
      teaDeadlineFact(page({ dueOn: undefined, teaCorrection: undefined })),
    ).toMatchObject({
      day: 'mandag 5. oktober 2026',
      status: 'Rettingen er registrert i TSK.',
    })
  })

  it('words the correction hint for why the four days hold, or that none do', () => {
    expect(teaCorrectionHint('not_registered', { kind: 'open', on: 'x' })).toBe(
      'Opplæringen var ikke meldt inn. Den skal være meldt inn senest fire dager etter at den ble gjennomført (trafikkopplæringsforskriften § 7-6 (1)), og «Rettet» måles mot den fristen.',
    )
    expect(teaCorrectionHint('wrong_date', { kind: 'none' })).toContain(
      'Forskriften har ingen frist for å rette innholdet',
    )
    expect(
      teaCorrectionHint('wrong_date', { kind: 'open', on: 'x' }),
    ).toContain('Det er ikke oppgitt når opplæringen ble meldt inn i TSK')
    expect(
      teaCorrectionHint('wrong_student', { kind: 'open', on: 'x' }),
    ).toContain('ikke meldt inn på riktig elev')
  })
})

describe('only the TEA type', () => {
  it('has no deadline view outside a TEA deviation', () => {
    const other: Page = { ...page(), type: 'deviation' } as CasePageData
    expect(teaDeadlineFact(other).day).toBe('mandag 5. oktober 2026')
  })
})
