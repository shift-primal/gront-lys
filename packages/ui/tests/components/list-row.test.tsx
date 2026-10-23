import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ListRow } from '../../src/components/list-row'

describe('ListRow', () => {
  it('takes a leaving row out of the tab order and the accessibility tree', () => {
    const out = renderToStaticMarkup(
      <ListRow onClick={() => {}} title="Sak" leaving />,
    )
    expect(out).toMatch(/<li[^>]*data-leaving="true"[^>]*inert=""/)
  })

  it('leaves a row that stays usable', () => {
    const out = renderToStaticMarkup(<ListRow onClick={() => {}} title="Sak" />)
    expect(out).not.toContain('inert')
    expect(out).not.toContain('data-leaving')
  })
})
