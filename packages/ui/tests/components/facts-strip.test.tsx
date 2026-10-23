import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FactsStrip } from '../../src/components/facts-strip'

// The class lists of the strip and of each cell, in order. Whether a strip turns into rows on a
// phone is a layout choice only, so the classes are what there is to check.
function classes(facts: Parameters<typeof FactsStrip>[0]['facts']) {
  const out = renderToStaticMarkup(<FactsStrip facts={facts} />)
  const strip = /<dl[^>]*class="([^"]*)"/.exec(out)?.[1]?.split(' ') ?? []
  const cells = [...out.matchAll(/<div class="([^"]*)"/g)].map((match) =>
    (match[1] ?? '').split(' '),
  )
  return { out, strip, cells }
}

// Spec 0032, AC-17: on a phone a word too long for its cell turns the strip into rows, the first
// fact alone on the first row, rather than breaking the word.
describe('FactsStrip', () => {
  it('keeps short facts in one row of cells at every width', () => {
    const { strip, cells } = classes([
      { label: 'Frist', value: 'Om 3 dager' },
      { label: 'Ansvarlig', value: 'Liv Leder' },
      { label: 'Steg', value: 'Tiltak' },
    ])
    expect(strip).toContain('grid-cols-3')
    expect(strip).not.toContain('sm:grid-cols-3')
    expect(cells.flat()).not.toContain('col-span-2')
  })

  it('puts the first fact on its own row on a phone when a value word is too long for its cell', () => {
    // "Faglig medansvarlig": "medansvarlig" is 12 letters, the large first value of three holds 9.
    const { strip, cells } = classes([
      { label: 'Rolle', value: 'Faglig medansvarlig' },
      { label: 'Klasser', value: 'B, BE' },
      { label: 'Godkjent til', value: '1. mars 2027' },
    ])
    expect(strip).toContain('grid-cols-2')
    expect(strip).toContain('sm:grid-cols-3')
    expect(cells[0]).toContain('col-span-2')
    expect(cells[0]).toContain('sm:col-span-1')
    // The second fact now starts a row, so it keeps the gutter on a phone.
    expect(cells[1]).toContain('pl-gutter')
    expect(cells[1]).not.toContain('col-span-2')
    expect(cells[2]).not.toContain('col-span-2')
  })

  it('turns into rows when a capital label is too long for its cell', () => {
    // "Organisasjonsnummer" is 19 letters, a label of two cells holds 15.
    const { strip, cells } = classes([
      { label: 'Adresse', value: 'vest' },
      { label: 'Organisasjonsnummer', value: '910000004' },
    ])
    expect(strip).toContain('sm:grid-cols-2')
    // With two facts the second is left alone on its row and takes it too.
    expect(cells[0]).toContain('col-span-2')
    expect(cells[1]).toContain('col-span-2')
  })

  it('measures a cell by its longest word, not its whole text', () => {
    // Many short words fit where one long word would not.
    const { strip } = classes([
      { label: 'Frist', value: 'Om 3 dager' },
      { label: 'Klasser', value: 'A, A1, A2, B, BE, C1, C1E' },
      { label: 'Steg', value: 'Til kontroll' },
    ])
    expect(strip).not.toContain('sm:grid-cols-3')
  })

  it('holds a longer first value in two cells than in three', () => {
    // "Trafikklærer" is 12 letters: too long for the first of three (9), fine for the first of two (14).
    const role = { label: 'Rolle', value: 'Trafikklærer' }
    const two = classes([role, { label: 'Klasser', value: 'B' }])
    const three = classes([
      role,
      { label: 'Klasser', value: 'B' },
      { label: 'Steg', value: 'Ny' },
    ])
    expect(two.strip).not.toContain('sm:grid-cols-2')
    expect(three.strip).toContain('sm:grid-cols-3')
  })

  it('keeps every label and value in the list, in order, either way', () => {
    const { out } = classes([
      { label: 'Rolle', value: 'Faglig medansvarlig' },
      { label: 'Klasser', value: 'B' },
    ])
    expect(out).toMatch(
      /<dt[^>]*>Rolle<\/dt><dd[^>]*>Faglig medansvarlig<\/dd>.*<dt[^>]*>Klasser<\/dt><dd[^>]*>B<\/dd>/,
    )
  })
})
