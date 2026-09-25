import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { catalogProblems, readCatalog } from '../src/catalog.ts'
import { connectTestDbs, type TestDbs, testEnv } from './support/test-db.ts'

describe.skipIf(!testEnv)('tenancy catalog guard (AC-10)', () => {
  let dbs: TestDbs

  beforeAll(() => {
    dbs = connectTestDbs()
  })

  afterAll(async () => {
    await dbs?.end()
  })

  it('finds every table with school_id fully protected', async () => {
    const tables = await readCatalog(dbs.owner)

    expect(tables.filter((t) => t.hasSchoolId).map((t) => t.table)).toContain(
      'member',
    )
    expect(catalogProblems(tables)).toEqual([])
  })
})
