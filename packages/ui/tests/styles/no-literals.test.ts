import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const roots = ['packages/ui/src', 'apps/web/src']
const skip = new Set([
  'packages/ui/src/styles/tokens.css',
  'apps/web/src/routeTree.gen.ts',
])

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

const files = roots
  .flatMap((dir) => filesUnder(join(root, dir)))
  .map((path) => relative(root, path))
  .filter((path) => /\.(?:tsx?|css)$/.test(path) && !skip.has(path))

// A hex colour, or a colour function.
const colourLiteral =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/
// A Tailwind arbitrary value such as w-[37px] or bg-[#fff] (a number, a hash or a function inside brackets).
const arbitraryValue = /\b[a-z][\w:-]*-\[[^\]\s]*(?:\d|#|\()[^\]\s]*\]/

describe('design values stay in tokens.css', () => {
  it('scans the source files', () => {
    expect(files.length).toBeGreaterThan(5)
  })

  for (const file of files) {
    it(`${file} has no colour literal and no arbitrary value`, () => {
      const text = readFileSync(join(root, file), 'utf8')
      expect(text.match(colourLiteral)?.[0], 'colour literal').toBeUndefined()
      expect(text.match(arbitraryValue)?.[0], 'arbitrary value').toBeUndefined()
    })
  }

  it('switches the default Tailwind palette off', () => {
    const base = readFileSync(
      join(root, 'packages/ui/src/styles/base.css'),
      'utf8',
    )
    expect(base).toMatch(/--color-\*:\s*initial/)
  })
})
