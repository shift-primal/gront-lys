import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Callout } from '../../src/components/callout'

function html(node: ReactNode) {
  return renderToStaticMarkup(node)
}

describe('Callout', () => {
  it('shows its label, an icon hidden from screen readers and the words', () => {
    const out = html(<Callout label="Mangler:">The email.</Callout>)
    expect(out).toContain('Mangler:')
    expect(out).toContain('The email.')
    expect(out).toContain('aria-hidden="true"')
  })

  it('is no live region', () => {
    const out = html(<Callout label="Mangler:">The email.</Callout>)
    expect(out).not.toContain('role=')
  })
})
