import type { NoticeLine } from '@gront-lys/core/notice'
import { describe, expect, it } from 'vitest'
import {
  lineBadge,
  lineGroup,
  lineText,
} from '../../../src/features/change-notice/words.ts'

// Spec 0038, AC-6, AC-7, AC-12: each line's words, its badge in words, and its group.
describe('the change notice words', () => {
  const id = '01900000-0000-7000-8000-000000000001'
  const names = { [id]: 'Kari Nordmann' }
  const labels = { BE: 'Klasse BE' }
  const at = { key: 'k', date: '2026-10-06' }
  const words = (
    line: NoticeLine,
    n: Record<string, string | undefined> = names,
  ) => lineText(line, n, labels)

  it('words every kind of line', () => {
    expect(
      words({
        ...at,
        kind: 'legal_name_changed',
        from: 'Nord AS',
        to: 'Sør AS',
      }),
    ).toBe('Nytt foretaksnavn: Sør AS (var Nord AS)')
    expect(
      words({
        ...at,
        kind: 'org_number_changed',
        from: '910000004',
        to: '974760673',
      }),
    ).toBe('Nytt organisasjonsnummer: 974760673 (var 910000004)')
    expect(
      words({
        ...at,
        kind: 'place_of_business_changed',
        from: { street: 'Storgata 1', postcode: '0155', city: 'Oslo' },
        to: { street: 'Kirkegata 2', postcode: '0153', city: 'Oslo' },
      }),
    ).toBe('Nytt forretningssted: Kirkegata 2, 0153 Oslo')
    expect(
      words({
        ...at,
        kind: 'place_of_business_changed',
        from: { street: 'Storgata 1', postcode: '0155', city: 'Oslo' },
      }),
    ).toBe('Forretningssted er fjernet')
    expect(words({ ...at, kind: 'class_removed', classCode: 'BE' })).toBe(
      'Klassen Klasse BE er tatt ut av tilbudet',
    )
    expect(words({ ...at, kind: 'leader_changed', memberId: id })).toBe(
      'Ny faglig leder: Kari Nordmann',
    )
    expect(
      words({ ...at, kind: 'deputy_area_changed', area: 'mc', memberId: id }),
    ).toBe('Ny faglig medansvarlig for MC (A1, A2, A): Kari Nordmann')
    expect(words({ ...at, kind: 'deputy_area_changed', area: 'mc' })).toBe(
      'Ingen faglig medansvarlig for MC (A1, A2, A)',
    )
    expect(
      words({
        ...at,
        kind: 'staff_started',
        memberId: id,
        withdrawnInvite: false,
      }),
    ).toBe('Kari Nordmann begynner som lærer')
    expect(words({ ...at, kind: 'staff_left', memberId: id }, {})).toBe(
      '[Anonymisert] slutter som lærer',
    )
    expect(
      words({
        ...at,
        kind: 'manual',
        entryId: id,
        topic: 'owner_changed',
        text: 'Solgt til Sør AS',
      }),
    ).toBe('Skifte av eier: Solgt til Sør AS')
  })

  it('reads a straks line yellow on its day and red the day after', () => {
    const line: NoticeLine = { ...at, kind: 'class_removed', classCode: 'BE' }
    expect(lineBadge(line, '2026-10-05')).toEqual({
      tone: 'warning',
      text: 'Meldes 6. oktober 2026',
    })
    expect(lineBadge(line, '2026-10-06')).toEqual({
      tone: 'warning',
      text: 'Meldes i dag',
    })
    expect(lineBadge(line, '2026-10-07')).toEqual({
      tone: 'danger',
      text: 'Skulle vært meldt 6. oktober 2026',
    })
  })

  it('gives a staff line two weeks, and opening hours no deadline', () => {
    const left: NoticeLine = { ...at, kind: 'staff_left', memberId: id }
    expect(lineBadge(left, '2026-10-20')).toEqual({
      tone: 'warning',
      text: 'Frist 20. oktober 2026',
    })
    expect(lineBadge(left, '2026-10-21').tone).toBe('danger')
    const hours: NoticeLine = {
      ...at,
      kind: 'manual',
      entryId: id,
      topic: 'opening_hours_changed',
      text: 'Til 18',
    }
    expect(lineBadge(hours, '2030-01-01')).toEqual({
      tone: 'warning',
      text: 'Ingen frist',
    })
    expect([left, hours].map(lineGroup)).toEqual(['staff', 'other'])
  })
})
