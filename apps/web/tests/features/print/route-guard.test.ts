import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// Spec 0036, AC-18: a route file under routes/s/ that answers requests itself (`server.handlers`)
// must go through `printRoute` or `runSchoolAction`, so it can never skip the session, the
// school or `can`. The server modules load inside the handler, so React PDF never reaches the
// client bundle.
const routes = join(import.meta.dirname, '../../../src/routes/s')

// Routes allowed to answer without either. Empty.
const allowList: readonly string[] = []

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return routeFiles(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

const files = routeFiles(routes).map((path) => ({
  file: relative(routes, path),
  source: readFileSync(path, 'utf8').replace(/^\s*\/\/.*$/gm, ''),
}))

describe('school routes with server handlers', () => {
  it('finds the four printouts, so the check is not vacuous', () => {
    expect(files.map((f) => f.file)).toEqual(
      expect.arrayContaining([
        '$schoolSlug/utskrift/arsplan.tsx',
        '$schoolSlug/utskrift/sak/$reference.tsx',
        '$schoolSlug/utskrift/godkjenninger.tsx',
        '$schoolSlug/utskrift/endringsmelding.tsx',
      ]),
    )
  })

  it('go through printRoute or runSchoolAction', () => {
    const problems = files
      .filter((f) => /server\s*:\s*\{[\s\S]*handlers\s*:/.test(f.source))
      .filter((f) => !allowList.includes(f.file))
      .filter((f) => !/\b(printRoute|runSchoolAction)\s*\(/.test(f.source))
      .map((f) => f.file)
    expect(problems).toEqual([])
  })

  // The page's own pieces (the form and its `?utskrift=` notice) hold no React PDF.
  it('import the print modules only inside a handler, never at the top', () => {
    const problems = files
      .filter((f) =>
        /^import[^\n]*['"]#\/features\/print\/(?!notice['"]|print-form['"])/m.test(
          f.source,
        ),
      )
      .map((f) => f.file)
    expect(problems).toEqual([])
  })
})
