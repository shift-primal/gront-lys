import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// Spec 0004, AC-1, spec 0006, AC-14 and spec 0008, AC-3: every server function goes through the
// school, account, platform or invite pair, so forgetting the session or permission check fails
// CI, not production. The invite pair is allowed only in features/invite/.
const src = join(import.meta.dirname, '../../../src')

// Public server functions that need neither pair. Empty: sign in goes through /api/auth.
const allowList: readonly string[] = []

const pairs: readonly {
  readonly input: string
  readonly handler: string
  readonly onlyIn?: string
}[] = [
  { input: 'schoolInput', handler: 'schoolHandler' },
  { input: 'accountInput', handler: 'accountHandler' },
  { input: 'platformInput', handler: 'platformHandler' },
  {
    input: 'inviteInput',
    handler: 'inviteHandler',
    onlyIn: 'features/invite/',
  },
]

const missing =
  'server function without one of the pairs .validator(schoolInput(…)) and .handler(schoolHandler(…)), accountInput and accountHandler, platformInput and platformHandler, or inviteInput and inviteHandler'
const misplaced = 'the invite pair is allowed only in features/invite/'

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
    const matched = pairs.find(
      (pair) =>
        new RegExp(`\\.validator\\(\\s*${pair.input}\\(`).test(chain) &&
        new RegExp(`\\.handler\\(\\s*${pair.handler}\\(`).test(chain),
    )
    if (!matched) return [`${file}:${line}: ${missing}`]
    return matched.onlyIn && !file.startsWith(matched.onlyIn)
      ? [`${file}:${line}: ${misplaced}`]
      : []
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
      `routes/x.tsx:2: ${missing}`,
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
      `features/cases/x.ts:5: ${missing}`,
    ])
  })

  it('passes the account pair, and refuses a mixed pair (spec 0006, AC-14)', () => {
    const source = `export const mine = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(accountHandler(async ({ tx }) => tx))

export const mixed = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(schoolHandler('case.read', async ({ tx }) => tx))
`
    expect(serverFnProblems(source, 'features/account/x.ts')).toEqual([
      `features/account/x.ts:5: ${missing}`,
    ])
  })

  it('passes the platform pair anywhere and the invite pair only in features/invite/ (spec 0008, AC-3)', () => {
    const source = `export const admin = createServerFn({ method: 'GET' })
  .validator(platformInput(z.object({})))
  .handler(platformHandler('school.list', async ({ tx }) => tx))

export const accept = createServerFn({ method: 'POST' })
  .validator(inviteInput(z.object({})))
  .handler(inviteHandler(async ({ data }) => data))
`
    expect(serverFnProblems(source, 'features/invite/server.ts')).toEqual([])
    expect(serverFnProblems(source, 'features/admin/server.ts')).toEqual([
      `features/admin/server.ts:5: ${misplaced}`,
    ])
  })

  it('refuses a platform validator with an account handler', () => {
    const source = `export const mixed = createServerFn({ method: 'GET' })
  .validator(platformInput(z.object({})))
  .handler(accountHandler(async ({ tx }) => tx))
`
    expect(serverFnProblems(source, 'features/admin/x.ts')).toEqual([
      `features/admin/x.ts:1: ${missing}`,
    ])
  })
})
