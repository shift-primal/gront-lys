import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// Spec 0004, AC-1: every server function goes through the school wrapper, so forgetting the
// permission check fails CI, not production.
const src = join(import.meta.dirname, '../../../src')

// Account and public server functions that legitimately run outside a school. Empty today.
const allowList: readonly string[] = []

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.gen.ts')
      ? [path]
      : []
  })
}

// Each `createServerFn(` call up to the next statement at the start of a line. Full line
// comments are blanked first, keeping line numbers.
function serverFnProblems(raw: string, file: string): string[] {
  const source = raw.replace(/^\s*\/\/.*$/gm, '')
  const starts = [...source.matchAll(/createServerFn\s*\(/g)].map(
    (m) => m.index ?? 0,
  )
  return starts.flatMap((start) => {
    const rest = source.slice(start + 1)
    const end = rest.search(/\n(export |const |let |function )/)
    const chain = end === -1 ? rest : rest.slice(0, end)
    const line = source.slice(0, start).split('\n').length
    return [
      !/\.validator\(\s*schoolInput\(/.test(chain) &&
        `${file}:${line}: server function without .validator(schoolInput(…))`,
      !/\.handler\(\s*schoolHandler\(/.test(chain) &&
        `${file}:${line}: server function without .handler(schoolHandler(…))`,
    ].filter((p): p is string => typeof p === 'string')
  })
}

describe('every server function runs the permission check (AC-1)', () => {
  it('finds no server function outside the school wrapper', () => {
    const problems = sourceFiles(src)
      .map((path) => relative(src, path))
      .filter((file) => !allowList.includes(file))
      .flatMap((file) =>
        serverFnProblems(readFileSync(join(src, file), 'utf8'), file),
      )
    expect(problems).toEqual([])
  })

  it('catches a raw server function, in a route too', () => {
    const raw = `import { createServerFn } from '@tanstack/react-start'
export const leak = createServerFn({ method: 'GET' }).handler(async () => 1)
`
    expect(serverFnProblems(raw, 'routes/x.tsx')).toEqual([
      'routes/x.tsx:2: server function without .validator(schoolInput(…))',
      'routes/x.tsx:2: server function without .handler(schoolHandler(…))',
    ])
  })

  it('passes a wrapped one, and checks each function in a file on its own', () => {
    const wrapped = `export const ok = createServerFn({ method: 'POST' })
  .validator(schoolInput(z.object({ caseId: z.uuid() })))
  .handler(schoolHandler('case.read', async ({ tx }) => tx))

export const bad = createServerFn({ method: 'POST' })
  .validator(schoolInput(z.object({})))
  .handler(async () => 1)
`
    expect(serverFnProblems(wrapped, 'features/cases/x.ts')).toEqual([
      'features/cases/x.ts:5: server function without .handler(schoolHandler(…))',
    ])
  })
})
