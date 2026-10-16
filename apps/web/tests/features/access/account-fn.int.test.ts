import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import {
  accountInput,
  runAccountAction,
} from '../../../src/features/access/account-fn.ts'

// Spec 0006, AC-14: the account pair refuses without a session, and otherwise runs the
// handler inside withAccount, where RLS sees the signed in account only.
describe.skipIf(!testEnv)('runAccountAction on the app role', () => {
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

  it('answers unauthenticated with no session, and never runs the handler', async () => {
    let ran = false
    const result = await runAccountAction(
      { db: dbs.app.db, resolveSession: async () => undefined },
      {
        data: {},
        requiresTwoFactor: false,
        handler: async () => {
          ran = true
          return { ok: true as const }
        },
      },
    )
    expect(result).toEqual({ ok: false, error: 'unauthenticated' })
    expect(ran).toBe(false)
  })

  it('runs the handler with the user, the session and the data, with the account context set', async () => {
    const userId = await fx.user()
    const school = await fx.school()
    await fx.member({ schoolId: school.id, userId, role: 'faglig_leder' })
    const other = await fx.school()
    await fx.member({ schoolId: other.id, userId: await fx.user() })
    const sessionId = '0199a1b2-0000-7000-8000-000000000042'

    const result = await runAccountAction(
      { db: dbs.app.db, resolveSession: async () => ({ userId, sessionId }) },
      {
        data: { n: 1 },
        requiresTwoFactor: false,
        handler: async ({ tx, data, ...who }) => {
          const { rows } = await tx.execute<{ id: string }>(
            'select app_user_id()::text as id',
          )
          const members = await tx.execute<{ school_id: string }>(
            'select school_id from member',
          )
          return {
            who,
            data,
            context: rows[0]?.id,
            schools: members.rows.map((r) => r.school_id),
          }
        },
      },
    )
    expect(result).toEqual({
      who: { userId, sessionId },
      data: { n: 1 },
      context: userId,
      schools: [school.id],
    })
  })
  it('answers two_factor_setup_required only where the function asks for two factor (spec 0014, AC-4)', async () => {
    const userId = await fx.user()
    const school = await fx.school()
    await fx.member({
      schoolId: school.id,
      userId,
      role: 'faglig_leder',
      twoFactor: false,
    })
    const deps = {
      db: dbs.app.db,
      resolveSession: async () => ({
        userId,
        sessionId: '0199a1b2-0000-7000-8000-000000000043',
      }),
    }
    const run = (requiresTwoFactor: boolean) =>
      runAccountAction(deps, {
        data: {},
        requiresTwoFactor,
        handler: async () => ({ ok: true as const }),
      })

    expect(await run(true)).toEqual({
      ok: false,
      error: 'two_factor_setup_required',
    })
    expect(await run(false)).toEqual({ ok: true })

    await dbs.owner.query(
      'update "user" set two_factor_enabled = true where id = $1',
      [userId],
    )
    expect(await run(true)).toEqual({ ok: true })
  })

  it('lets a deactivated leader through: only an active faglig leder needs two factor (spec 0014, AC-4)', async () => {
    const userId = await fx.user()
    const school = await fx.school()
    await fx.member({
      schoolId: school.id,
      userId,
      role: 'faglig_leder',
      status: 'deactivated',
      twoFactor: false,
    })
    const result = await runAccountAction(
      {
        db: dbs.app.db,
        resolveSession: async () => ({
          userId,
          sessionId: '0199a1b2-0000-7000-8000-000000000044',
        }),
      },
      {
        data: {},
        requiresTwoFactor: true,
        handler: async () => ({ ok: true as const }),
      },
    )
    expect(result).toEqual({ ok: true })
  })
})

describe('accountInput', () => {
  it('validates with the given Zod schema and adds nothing', () => {
    const schema = accountInput(z.object({ sessionId: z.uuid() }))
    expect(schema.safeParse({ sessionId: 'nope' }).success).toBe(false)
    expect(schema.safeParse({}).success).toBe(false)
  })
})
