import { describe, expect, it } from 'vitest'
import { uiStrings } from '../../../src/features/shell/ui-strings'

// covers: AC-11 (the fixed component words come from the Paraglide messages, in bokmål)
describe('uiStrings', () => {
  it('fills every word a component needs from the messages', () => {
    const strings = uiStrings()
    for (const [key, value] of Object.entries(strings))
      expect(value.trim(), key).not.toBe('')
  })

  it('gives the words the spec names, in bokmål', () => {
    expect(uiStrings()).toMatchObject({
      required: 'Påkrevd',
      loading: 'Laster',
      edit: 'Rediger',
      save: 'Lagre',
      cancel: 'Avbryt',
      saved: 'Lagret',
      seeChanges: 'Se endringene',
      keepMine: 'Behold mine',
    })
  })

  it('never hands a message key instead of its text', () => {
    for (const value of Object.values(uiStrings()))
      expect(value).not.toMatch(/^ui_/)
  })
})
