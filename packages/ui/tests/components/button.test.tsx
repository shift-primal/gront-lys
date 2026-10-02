import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Button } from '../../src/components/button'

function attr(markup: string, name: string) {
  return new RegExp(`<button[^>]*?\\s${name}="([^"]*)"`).exec(markup)?.[1]
}

describe('Button', () => {
  it('is a plain button by default, so one inside a form never submits it by accident', () => {
    const out = renderToStaticMarkup(<Button>Rediger</Button>)
    expect(out).toMatch(/^<button/)
    expect(attr(out, 'type')).toBe('button')
  })

  it('submits its form when asked to', () => {
    const out = renderToStaticMarkup(<Button type="submit">Lagre</Button>)
    expect(attr(out, 'type')).toBe('submit')
  })

  it('names an icon only button with its aria-label', () => {
    const out = renderToStaticMarkup(
      <Button iconOnly aria-label="Lukk">
        <svg aria-hidden="true" />
      </Button>,
    )
    expect(attr(out, 'aria-label')).toBe('Lukk')
  })

  it('is disabled for real when disabled, so it cannot be clicked or focused', () => {
    const out = renderToStaticMarkup(<Button disabled>Lagre</Button>)
    expect(out).toMatch(/<button[^>]*\sdisabled=""/)
  })

  it('keeps a class the caller adds', () => {
    const out = renderToStaticMarkup(<Button className="w-full">Lagre</Button>)
    expect(attr(out, 'class')?.split(' ')).toContain('w-full')
  })

  it('shows the words it is given', () => {
    expect(renderToStaticMarkup(<Button>Lagre</Button>)).toContain('>Lagre<')
  })
})
