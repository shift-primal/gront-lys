import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readTokens } from './styles/tokens'

const root = fileURLToPath(new URL('../../../', import.meta.url))

describe('design.md', () => {
  const doc = readFileSync(join(root, 'design.md'), 'utf8')
  const { css } = readTokens()

  it('names at least one token', () => {
    expect(doc).toMatch(/`--[\w-]+`/)
  })

  it('names only tokens that exist in tokens.css', () => {
    const named = [...doc.matchAll(/`(--[\w-]+)`/g)].map((m) => m[1] ?? '')
    const missing = named.filter((name) => !css.includes(`${name}:`))
    expect(missing).toEqual([])
  })
})
