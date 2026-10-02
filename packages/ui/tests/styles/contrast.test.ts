import { describe, expect, it } from 'vitest'
import { contrastPairs } from '../../src/styles/contrast-pairs'
import { readTokens } from './tokens'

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

describe('contrast pairs', () => {
  const { light, darkChosen } = readTokens()
  const modes = [
    ['light', light],
    ['dark', new Map([...light, ...darkChosen])],
  ] as const

  for (const [mode, tokens] of modes) {
    for (const pair of contrastPairs) {
      it(`${mode}: ${pair.use} (${pair.fg} on ${pair.bg}) is at least ${pair.min} to 1`, () => {
        const fg = tokens.get(`--c-${pair.fg}`)
        const bg = tokens.get(`--c-${pair.bg}`)
        expect(fg, `--c-${pair.fg} is not defined`).toBeDefined()
        expect(bg, `--c-${pair.bg} is not defined`).toBeDefined()
        expect(contrast(fg ?? '', bg ?? '')).toBeGreaterThanOrEqual(pair.min)
      })
    }
  }
})
