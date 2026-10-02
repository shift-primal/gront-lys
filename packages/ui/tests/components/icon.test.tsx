import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Icon } from '../../src/components/icon'
import { Info } from '../../src/icons'

function svgAttr(markup: string, name: string) {
  return new RegExp(`<svg[^>]*?\\s${name}="([^"]*)"`).exec(markup)?.[1]
}

describe('Icon', () => {
  it('is hidden from screen readers by default, because words beside it carry the meaning', () => {
    const out = renderToStaticMarkup(<Icon icon={Info} />)
    expect(svgAttr(out, 'aria-hidden')).toBe('true')
    expect(svgAttr(out, 'role')).toBeUndefined()
    expect(svgAttr(out, 'aria-label')).toBeUndefined()
  })

  it('is an image with a name when it stands alone with a label', () => {
    const out = renderToStaticMarkup(<Icon icon={Info} label="Merk" />)
    expect(svgAttr(out, 'role')).toBe('img')
    expect(svgAttr(out, 'aria-label')).toBe('Merk')
    expect(svgAttr(out, 'aria-hidden')).toBeUndefined()
  })

  it('is never a tab stop of its own', () => {
    expect(
      svgAttr(renderToStaticMarkup(<Icon icon={Info} />), 'focusable'),
    ).toBe('false')
  })
})
