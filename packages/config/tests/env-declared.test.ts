import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import * as envSchemas from '../src/env.ts'

// Spec 0012, AC-5: every variable the code reads is declared in `.env.schema`, so reading an
// undeclared variable fails here instead of in a deploy. AC-3: the local owner password lives in
// `.env.development` and the compose init script, and the two must agree.

const root = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path: string) => readFileSync(join(root, path), 'utf8')

// Set by the platform or the tools, never by us.
const platformKeys: readonly string[] = [
  'NODE_ENV',
  'PORT',
  'CI',
  'DEV',
  'MODE',
]
const isPlatformKey = (key: string) =>
  platformKeys.includes(key) || key.startsWith('RAILWAY_')

const declared = new Set(
  read('.env.schema')
    .split('\n')
    .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
    .filter((key): key is string => key !== undefined),
)

// The keys a Zod env schema reads: objects, unions (discriminated or not) and the wrappers that
// refinements and transforms add.
function schemaKeys(schema: z.ZodType): readonly string[] {
  const def = (schema as unknown as { _zod: { def: Record<string, unknown> } })
    ._zod.def
  switch (def.type) {
    case 'object':
      return Object.keys(def.shape as object)
    case 'union':
      return (def.options as z.ZodType[]).flatMap(schemaKeys)
    case 'pipe':
      return [
        ...schemaKeys(def.in as z.ZodType),
        ...schemaKeys(def.out as z.ZodType),
      ]
    default:
      return []
  }
}

const sourceDirs = [
  'apps/web/src',
  'apps/web/scripts',
  'apps/web/e2e',
  'apps/worker/src',
  'packages/config/src',
  'packages/db/src',
  'packages/email/src',
  'packages/core/src',
]
const sourceFiles = [
  'apps/web/playwright.config.ts',
  'apps/web/playwright.staging.config.ts',
  'apps/web/vite.config.ts',
  'apps/worker/build.mjs',
  'vitest.config.ts',
  'vitest.integration.ts',
]

function walk(dir: string): readonly string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'node_modules' || name === 'paraglide') return []
    if (statSync(join(root, path)).isDirectory()) return walk(path)
    return /\.(ts|tsx|mjs)$/.test(name) ? [path] : []
  })
}

function codeReads(): ReadonlyMap<string, string> {
  const reads = new Map<string, string>()
  const files = [...sourceDirs.flatMap(walk), ...sourceFiles]
  for (const file of files) {
    const text = read(file)
    const patterns = [
      /process\.env\.([A-Z][A-Z0-9_]*)/g,
      /process\.env\[['"]([A-Z][A-Z0-9_]*)['"]\]/g,
      /import\.meta\.env\.([A-Z][A-Z0-9_]*)/g,
    ]
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        if (match[1]) reads.set(match[1], relative(root, join(root, file)))
      }
    }
    // Inline schemas in scripts: parseEnv(z.object({ KEY: … }))
    for (const call of text.matchAll(/parseEnv\(\s*z\.object\(\{([^}]*)\}/g)) {
      for (const key of call[1]?.matchAll(/([A-Z][A-Z0-9_]*)\s*:/g) ?? []) {
        if (key[1]) reads.set(key[1], file)
      }
    }
  }
  return reads
}

describe('.env.schema declares every variable the code reads (spec 0012, AC-5)', () => {
  const schemas = Object.entries(envSchemas).filter(([name]) =>
    name.endsWith('EnvSchema'),
  ) as [string, z.ZodType][]

  it.each(schemas)('declares every key %s reads', (_, schema) => {
    const missing = schemaKeys(schema).filter(
      (key) => !declared.has(key) && !isPlatformKey(key),
    )
    expect(missing).toEqual([])
  })

  it('finds the env schemas and their keys', () => {
    expect(schemas.length).toBeGreaterThanOrEqual(5)
    expect(schemaKeys(envSchemas.emailEnvSchema)).toContain('MAILJET_API_KEY')
    expect(schemaKeys(envSchemas.serverEnvSchema)).toContain('APP_ENV')
  })

  it('declares every direct read in apps, packages and the tool configs', () => {
    const reads = codeReads()
    expect(reads.size).toBeGreaterThan(5)
    const missing = [...reads]
      .filter(([key]) => !declared.has(key) && !isPlatformKey(key))
      .map(([key, file]) => `${key} (${file})`)
    expect(missing).toEqual([])
  })
})

describe('local passwords have one source (spec 0012, AC-3)', () => {
  it('gives the owner the password DATABASE_URL_UNPOOLED in .env.development uses', () => {
    const url = /^DATABASE_URL_UNPOOLED=(.+)$/m.exec(
      read('.env.development'),
    )?.[1]
    const password = /password '([^']+)'/.exec(
      read('ops/postgres/init.sql'),
    )?.[1]
    expect(url).toBeDefined()
    expect(password).toBeDefined()
    expect(decodeURIComponent(new URL(url ?? '').password)).toBe(password)
  })
})
