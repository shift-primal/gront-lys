import { describe, expect, it } from 'vitest'
import type { PlanHistoryView } from '../../../src/features/planning/actions.ts'
import { planSearch } from '../../../src/features/planning/search.ts'
import {
  doneLateText,
  executionsText,
  filterResultText,
  historyWords,
  periodText,
  planFieldError,
  refusalText,
  statusBadge,
} from '../../../src/features/planning/words.ts'

// Spec 0025: the plan page's words and its URL (AC-3, AC-12, AC-13).
describe('the plan page words', () => {
  it('words each period as the line shows it', () => {
    expect(periodText({ kind: 'month', month: 3 })).toBe('Mars')
    expect(periodText({ kind: 'months', from: 3, to: 6 })).toBe('Mars til juni')
    expect(periodText({ kind: 'half', half: 1 })).toBe('1. halvår')
    expect(periodText({ kind: 'half', half: 2 })).toBe('2. halvår')
  })

  it('counts days late and executions in the singular and plural', () => {
    expect(statusBadge('overdue', 1).text).toBe('1 dag forsinket')
    expect(statusBadge('overdue', 2)).toEqual({
      text: '2 dager forsinket',
      tone: 'danger',
    })
    expect(statusBadge('left', undefined).text).toBe('Sluttet')
    // Done after its period (issue 236).
    expect(statusBadge('done', undefined, false, true)).toEqual({
      text: 'Gjennomført etter perioden',
      tone: 'ok',
    })
    expect(doneLateText({ kind: 'half', half: 1 }, '2026-10-24')).toBe(
      'Planlagt 1. halvår, gjennomført 24. oktober 2026.',
    )
    expect(doneLateText({ kind: 'months', from: 3, to: 4 }, '2026-05-02')).toBe(
      'Planlagt mars til april, gjennomført 2. mai 2026.',
    )
    expect(
      doneLateText({ kind: 'month', month: 3 }, '2026-05-02', 'Syk i mars'),
    ).toBe('Planlagt mars, gjennomført 2. mai 2026. Grunn: Syk i mars')
    expect(executionsText(1)).toBe('Gjennomført 1 gang')
    expect(executionsText(3)).toBe('Gjennomført 3 ganger')
  })

  it('words every refusal, the year where it names one', () => {
    expect(refusalText('plan_exists', 2027)).toBe(
      'Det finnes allerede en årsplan for 2027.',
    )
    expect(refusalText('line_left', 2027)).toBe('Læreren har sluttet.')
    expect(refusalText('something_else', 2027)).not.toBe('something_else')
    expect(
      planFieldError([{ code: 'custom', message: 'period_reversed' }], 2027),
    ).toBe('Til måned kan ikke være før fra måned.')
    expect(refusalText('line_has_execution', 2027)).toBe(
      'Linjen har en registrert gjennomføring. Trekk den tilbake først.',
    )
    for (const code of [
      'stale',
      'plan_locked',
      'already_redacted',
      'not_redactable',
      'execution_withdrawn',
      'not_found',
    ]) {
      expect(refusalText(code, 2027)).not.toBe(
        refusalText('something_else', 2027),
      )
    }
  })

  it('says how many lines a filter shows', () => {
    expect(filterResultText(1)).toBe('Viser 1 linje')
    expect(filterResultText(4)).toBe('Viser 4 linjer')
  })
})

// Spec 0025, AC-5: each history line in words.
describe('the plan history words', () => {
  const memberId = '00000000-0000-4000-8000-000000000001'
  const lookup = {
    names: { [memberId]: 'Kari Berg' },
    classLabels: { B: 'Klasse B' },
  }
  const event = (over: Partial<PlanHistoryView>): PlanHistoryView => ({
    id: 'e',
    kind: 'line_added',
    at: new Date('2027-01-10T10:00:00Z'),
    who: 'Faglig Leder',
    body: undefined,
    reason: undefined,
    redaction: undefined,
    redactable: false,
    ...over,
  })

  it('words a new line with its teacher, kind, topic and period', () => {
    expect(
      historyWords(
        event({
          body: {
            memberId,
            kind: 'control',
            topic: 'Trinn 3',
            periodStart: '2027-03-01',
            periodEnd: '2027-04-30',
          },
        }),
        lookup,
      ),
    ).toEqual([
      'La til linjen for Kari Berg: Kontroll, «Trinn 3», Mars til april.',
    ])
  })

  it('words each changed field of a line, an empty value as "ingen"', () => {
    expect(
      historyWords(
        event({
          kind: 'line_changed',
          body: {
            kind: { from: 'guidance', to: 'both' },
            classCode: { from: 'B', to: null },
            periodStart: { from: '2027-03-01', to: '2027-01-01' },
            periodEnd: { from: '2027-03-31', to: '2027-06-30' },
            comment: { from: null, to: 'Første år' },
          },
        }),
        lookup,
      ),
    ).toEqual([
      'Endret linjen:',
      'Hva: Veiledning → Veiledning og kontroll',
      'Klasse: Klasse B → ingen',
      'Når: Mars → 1. halvår',
      'Kommentar: ingen → Første år',
    ])
  })

  it('words the plan’s own events, and a redacted one as removed', () => {
    expect(
      historyWords(
        event({
          kind: 'lock_moved',
          body: { lockOn: { from: '2027-01-15', to: '2027-02-01' } },
        }),
        lookup,
      )[0],
    ).toMatch(/^Flyttet låsedatoen fra 15\. januar 2027 til 1\. februar 2027/)
    expect(
      historyWords(
        event({
          kind: 'method_saved',
          redaction: { who: 'Faglig Leder', at: new Date(), reason: 'Navn' },
        }),
        lookup,
      ),
    ).toEqual(['Innhold fjernet'])
    expect(historyWords(event({ kind: 'line_removed' }), lookup)).toEqual([
      'Fjernet linjen.',
    ])
  })
})

describe('the plan page URL', () => {
  it('keeps a valid year, teacher, status and the readiness fix’s teacher, and drops the rest', () => {
    const id = '00000000-0000-4000-8000-000000000001'
    expect(
      planSearch({ ar: 2027, laerer: id, status: 'forsinket', ny: id }),
    ).toEqual({
      ar: 2027,
      laerer: id,
      status: 'forsinket',
      ny: id,
    })
    expect(
      planSearch({ ar: 1999, laerer: 'x', status: 'alle', ny: 'x' }),
    ).toEqual({
      ar: undefined,
      laerer: undefined,
      status: undefined,
      ny: undefined,
    })
  })
})
