import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { UiStringsProvider, useUiStrings } from '../src/strings'
import { strings } from './components/strings'

function ShowClose() {
  return <span>{useUiStrings().close}</span>
}

// covers: AC-11 (components take their fixed words from one typed context that apps/web fills)
describe('UiStrings', () => {
  it('hands the provided words to a component below the provider', () => {
    const out = renderToStaticMarkup(
      <UiStringsProvider strings={strings}>
        <ShowClose />
      </UiStringsProvider>,
    )
    expect(out).toBe('<span>CLOSE</span>')
  })

  it('uses the nearest provider, so one part of a page can use other words', () => {
    const out = renderToStaticMarkup(
      <UiStringsProvider strings={strings}>
        <UiStringsProvider strings={{ ...strings, close: 'INNER' }}>
          <ShowClose />
        </UiStringsProvider>
      </UiStringsProvider>,
    )
    expect(out).toBe('<span>INNER</span>')
  })

  it('fails loudly without a provider, rather than showing a component with no words', () => {
    expect(() => renderToStaticMarkup(<ShowClose />)).toThrow(
      /needs a UiStringsProvider/,
    )
  })
})
