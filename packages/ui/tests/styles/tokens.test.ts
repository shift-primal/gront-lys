import { describe, expect, it } from 'vitest'
import { readTokens } from './tokens'

describe('tokens.css', () => {
  const { css, light, darkDevice, darkChosen } = readTokens()

  it('defines the same dark values for the device setting and the chosen theme', () => {
    expect([...darkDevice.keys()].sort()).toEqual([...darkChosen.keys()].sort())
    for (const [name, value] of darkDevice) {
      expect(darkChosen.get(name), name).toBe(value)
    }
  })

  it('defines a dark value for every colour token', () => {
    const colours = [...light.keys()].filter((name) => name.startsWith('--c-'))
    for (const name of colours) {
      expect(darkChosen.has(name), `${name} has no dark value`).toBe(true)
    }
  })

  it('uses plain hex for every colour (no rgb, hsl, oklch or named colours)', () => {
    expect(css).not.toMatch(/\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\(/)
    for (const [name, value] of [...light, ...darkChosen]) {
      if (name.startsWith('--c-')) {
        expect(value, name).toMatch(/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/)
      }
    }
  })
})
