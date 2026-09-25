import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mapConstraintError } from '../../src/errors.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from '../support/test-db.ts'

describe.skipIf(!testEnv)('school constraints', () => {
  let dbs: TestDbs
  let fx: Fixture

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it.each([
    ['Ugyldig Slug', '910000004', 'school_slug_format'],
    ['ok-slug-but-bad-org', '910000005', 'school_org_number_valid'],
  ])(
    'rejects slug %j with org number %s (AC-12)',
    async (slug, org, constraint) => {
      const failed = await dbs.owner
        .query(
          `insert into school (slug, display_name, org_number) values ($1, 'Test', $2)`,
          [slug, org],
        )
        .then(
          () => undefined,
          (error: unknown) => mapConstraintError(error),
        )

      expect(failed).toEqual({ kind: 'check_failed', constraint })
    },
  )

  it('refuses to change a slug on the platform role (AC-12)', async () => {
    const s = await fx.school()
    expect(
      await sqlState(
        dbs.platform.pool.query(
          `update school set slug = 'nytt-slug' where id = $1`,
          [s.id],
        ),
      ),
    ).toBe('42501')
  })
})
