import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Every message in nb.json is used somewhere, so a removed page or field takes its words with it
// (issue 164). Messages are always called by name (`m.key()`), never built from a string, so a key
// that appears in no source file is unused.
const root = fileURLToPath(new URL('../../../', import.meta.url))
const sourceRoots = ['apps', 'packages']

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ||
        entry.name === 'paraglide' ||
        entry.name === 'tests' ||
        entry.name === 'dist'
        ? []
        : sourceFiles(path)
    }
    return /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith('.gen.ts') &&
      path.includes('/src/')
      ? [path]
      : []
  })
}

describe('nb.json', () => {
  it('holds no message that no source file uses', () => {
    const messages = JSON.parse(
      readFileSync(join(root, 'packages/i18n/messages/nb.json'), 'utf8'),
    ) as Record<string, unknown>
    const source = sourceRoots
      .flatMap((dir) => sourceFiles(join(root, dir)))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n')
    const used = new Set(source.match(/\b[a-z][a-z0-9_]*\b/g))
    const unused = Object.keys(messages).filter(
      (key) => !key.startsWith('$') && !used.has(key),
    )
    expect(unused).toEqual([])
  })
})
