import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  sqlState,
  type TestDbs,
  testEnv,
} from '../support/test-db.ts'

describe.skipIf(!testEnv)('licence classes (AC-13)', () => {
  let dbs: TestDbs

  beforeAll(() => {
    dbs = connectTestDbs()
  })

  afterAll(async () => {
    await dbs?.end()
  })

  it('holds the 19 official classes, readable by app and platform', async () => {
    const expected = [
      'AM146',
      'AM147',
      'A1',
      'A2',
      'A',
      'B',
      'B78',
      'B96',
      'BE',
      'C1',
      'C1E',
      'C',
      'CE',
      'D1',
      'D1E',
      'D',
      'DE',
      'S',
      'T',
    ]
    for (const pool of [dbs.app.pool, dbs.platform.pool]) {
      const { rows } = await pool.query(
        'select code from licence_class order by sort_order',
      )
      expect(rows.map((r) => r.code)).toEqual(expected)
    }
  })

  it.each(['app', 'platform'] as const)(
    'cannot be changed on the %s role',
    async (role) => {
      const pool = role === 'app' ? dbs.app.pool : dbs.platform.pool
      expect(
        await sqlState(
          pool.query(`insert into licence_class values ('X', 'X', 99, null)`),
        ),
      ).toBe('42501')
      expect(
        await sqlState(pool.query(`update licence_class set label = 'X'`)),
      ).toBe('42501')
      expect(
        await sqlState(
          pool.query(`delete from licence_class where code = 'T'`),
        ),
      ).toBe('42501')
    },
  )
})
