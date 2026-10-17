import { meetingCategories } from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import {
  agendaFromTemplate,
  agendaTemplates,
} from '../../../src/features/meetings/agenda-template'

// Spec 0020, AC-6: each kind of meeting starts from its own agenda, in Paraglide.
describe('agenda templates', () => {
  it('gives every kind of meeting a starting agenda with words', () => {
    for (const category of meetingCategories) {
      const items = agendaTemplates[category].map((text) => text())
      expect(items.length, category).toBeGreaterThan(0)
      for (const text of items) expect(text, category).not.toBe('')
    }
  })

  it('starts guidance and staff meetings as the spec says', () => {
    const texts = (category: string) =>
      agendaFromTemplate(category, () => 'x').map((row) => row.text)
    expect(texts('guidance')).toEqual([
      'Hvordan har det gått siden sist',
      'Observasjoner',
      'Hva vi blir enige om',
      'Neste steg',
    ])
    expect(texts('all_staff')).toEqual(['Informasjon', 'Saker', 'Eventuelt'])
  })

  it('makes each item with an id from the form, and nothing for no kind', () => {
    let n = 0
    const rows = agendaFromTemplate('other', () => `id-${++n}`)
    expect(rows).toEqual([
      { id: 'id-1', text: 'Saker', ownerMemberId: '' },
      { id: 'id-2', text: 'Eventuelt', ownerMemberId: '' },
    ])
    expect(agendaFromTemplate('', () => 'x')).toEqual([])
    expect(agendaFromTemplate('toString', () => 'x')).toEqual([])
  })
})
