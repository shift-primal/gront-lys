import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colorsModule, generatedPath, tokensPath } from '../scripts/colors.ts'
import { emailContrastPairs } from '../src/color-roles.ts'
import { emailColors } from '../src/colors.generated.ts'

function channel(hex: string, at: number) {
  const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string) {
  return (
    0.2126 * channel(hex, 1) +
    0.7152 * channel(hex, 3) +
    0.0722 * channel(hex, 5)
  )
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05)
}

describe('email colours (spec 0009, AC-2)', () => {
  it('match tokens.css: after a token change, run `pnpm email:colors`', () => {
    expect(readFileSync(generatedPath, 'utf8')).toBe(
      colorsModule(readFileSync(tokensPath, 'utf8')),
    )
  })

  for (const pair of emailContrastPairs) {
    it(`${pair.use} (${pair.fg} on ${pair.bg}) is at least 4.5 to 1`, () => {
      expect(
        contrast(emailColors[pair.fg], emailColors[pair.bg]),
      ).toBeGreaterThanOrEqual(4.5)
    })
  }

  it('refuses a token that is missing or not a six digit hex colour', () => {
    expect(() => colorsModule(':root {\n  --c-text: #17201d;\n}')).toThrow(
      /--c-bg/,
    )
  })
})
