import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { runPlatformAction } from '../../../src/features/access/platform-fn.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0008, AC-2, AC-3: the platform pair answers `not_found` to anyone without a
// `system_admin` row, signed in or not, and runs an admin's work on the platform role.
describe.skipIf(!testEnv)('runPlatformAction', () => {
  let dbs: TestDbs
  let fx: Fixture
  const warnings: Record<string, unknown>[] = []

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string | undefined) {
    return {
      db: dbs.platform.db,
      resolveSession: async () => signedInAs(userId),
      logger: {
        warn: (fields: Record<string, unknown>) => warnings.push(fields),
      },
    }
  }

  async function run(userId: string | undefined) {
    let ran = false
    const result = await runPlatformAction(deps(userId), {
      action: 'school.list',
      data: { n: 1 },
      handler: async ({ tx, userId: who, data, now }) => {
        ran = true
        const { rows } = await tx.execute<{ role: string }>(
          'select current_user as role',
        )
        return {
          ok: true as const,
          value: { role: rows[0]?.role, who, data, now },
        }
      },
    })
    return { result, ran }
  }

  it('answers not_found when signed out, without a warning', async () => {
    const before = warnings.length
    const { result, ran } = await run(undefined)
    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(ran).toBe(false)
    expect(warnings.length).toBe(before)
  })

  it('answers not_found to a signed in account that is no system admin, and logs the refusal by action only', async () => {
    const userId = await fx.user()
    const school = await fx.school()
    await fx.member({ schoolId: school.id, userId, role: 'faglig_leder' })
    const { result, ran } = await run(userId)
    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(ran).toBe(false)
    expect(warnings.at(-1)).toEqual({
      event: 'permission_denied',
      action: 'school.list',
      answer: 'not_found',
    })
  })

  it('runs a system admin’s handler on the platform role', async () => {
    const userId = await fx.user()
    await fx.admin(userId)
    const { result, ran } = await run(userId)
    expect(ran).toBe(true)
    expect(result).toMatchObject({
      ok: true,
      value: { role: 'gront_lys_platform', who: userId, data: { n: 1 } },
    })
  })
  it('answers two_factor_setup_required to a system admin without two factor, running nothing (spec 0014, AC-4)', async () => {
    const userId = await fx.user()
    await fx.admin(userId, { twoFactor: false })
    const { result, ran } = await run(userId)
    expect(result).toEqual({ ok: false, error: 'two_factor_setup_required' })
    expect(ran).toBe(false)
    expect(warnings.at(-1)).toEqual({
      event: 'permission_denied',
      action: 'school.list',
      answer: 'two_factor_setup_required',
    })
  })
})
