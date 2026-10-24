import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Spec 0037, AC-2: the report actions queue nothing unless handed the real deps, so both server
// functions must pass `newCaseNoticeDeps()`. Dropping it would silently stop every email.
describe('the report server functions pass the new case email deps', () => {
  it.each([
    ['../../../src/features/cases/server.ts', 'reportDeviationAction'],
    ['../../../src/features/tea/server.ts', 'createTeaDeviationAction'],
  ])('%s calls %s with newCaseNoticeDeps()', (file, action) => {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    expect(source).toMatch(
      new RegExp(`${action}\\(\\s*ctx,[\\s\\S]{0,120}newCaseNoticeDeps\\(\\)`),
    )
  })
})
