import { verifyPassword } from 'better-auth/crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPooledDb } from '../../../../../packages/db/src/client.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import {
  type AdminPrompts,
  createAdmin,
} from '../../../src/features/admin/create-admin.ts'
import type { BreachAnswer } from '../../../src/features/auth/breach.ts'

// Spec 0008, AC-1: `pnpm admin:create` on the owner connection.
describe.skipIf(!testEnv)('createAdmin', () => {
  let dbs: TestDbs
  let fx: Fixture
  let owner: ReturnType<typeof createPooledDb>

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    owner = createPooledDb(testEnv?.TEST_DATABASE_URL_UNPOOLED ?? '')
  })

  afterAll(async () => {
    await fx?.cleanup()
    await owner?.pool.end()
    await dbs?.end()
  })

  function prompts(input: Partial<Record<keyof AdminPrompts, unknown>>) {
    const asked: string[] = []
    const ask: AdminPrompts = {
      name: async () => {
        asked.push('name')
        return String(input.name ?? 'Ada Admin')
      },
      confirmReplace: async () => {
        asked.push('confirm')
        return input.confirmReplace !== false
      },
      password: async () => {
        asked.push('password')
        return String(input.password ?? 'et-langt-adminpassord')
      },
    }
    return { ask, asked }
  }

  function deps(ask: AdminPrompts, answer: BreachAnswer = 'clean') {
    return {
      owner: owner.db,
      checkBreached: async () => answer,
      warn: () => {},
      ask,
    }
  }

  async function userIdOf(email: string): Promise<string | undefined> {
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where email = $1',
      [email],
    )
    return rows[0]?.id
  }

  it('creates a new account as admin, asks for its name, and then refuses a second run', async () => {
    const email = `admin-${crypto.randomUUID().slice(0, 8)}@example.no`
    const first = prompts({})
    const made = await createAdmin(deps(first.ask), { email })
    const userId = await userIdOf(email)
    if (userId) fx.adopt(userId)
    expect(made).toEqual({
      ok: true,
      value: { created: true, endedSessions: 0 },
    })
    expect(first.asked).toEqual(['name', 'password'])
    const events = await dbs.owner.query<{ kind: string }>(
      "select kind from platform_event where actor_user_id = $1 and kind = 'admin_created'",
      [userId],
    )
    expect(events.rowCount).toBe(1)

    const again = prompts({})
    expect(await createAdmin(deps(again.ask), { email })).toEqual({
      ok: false,
      error: 'already_admin',
    })
    expect(again.asked).toEqual([])
  })

  it('asks before replacing an existing account’s password, and changes nothing without a yes', async () => {
    const account = await fx.account()
    const no = prompts({ confirmReplace: false })
    expect(await createAdmin(deps(no.ask), { email: account.email })).toEqual({
      ok: false,
      error: 'not_confirmed',
    })
    const short = prompts({ password: 'kort' })
    expect(
      await createAdmin(deps(short.ask), { email: account.email }),
    ).toEqual({ ok: false, error: 'too_short' })
    const breached = prompts({})
    expect(
      await createAdmin(deps(breached.ask, 'breached'), {
        email: account.email,
      }),
    ).toEqual({ ok: false, error: 'breached' })
    const admins = await dbs.owner.query(
      'select 1 from system_admin where user_id = $1',
      [account.id],
    )
    expect(admins.rowCount).toBe(0)

    const yes = prompts({})
    expect(await createAdmin(deps(yes.ask), { email: account.email })).toEqual({
      ok: true,
      value: { created: false, endedSessions: 0 },
    })
    expect(yes.asked).toEqual(['confirm', 'password'])
    const { rows } = await dbs.owner.query<{ password: string }>(
      "select password from auth_credential where user_id = $1 and provider_id = 'credential'",
      [account.id],
    )
    expect(
      await verifyPassword({
        hash: rows[0]?.password ?? '',
        password: 'et-langt-adminpassord',
      }),
    ).toBe(true)
  })

  it('refuses a bad email and a blank name for a new account before any write', async () => {
    const bad = prompts({})
    expect(
      await createAdmin(deps(bad.ask), { email: 'ikke-en-epost' }),
    ).toEqual({
      ok: false,
      error: 'invalid_email',
    })
    expect(bad.asked).toEqual([])

    const email = `admin-${crypto.randomUUID().slice(0, 8)}@example.no`
    const blank = prompts({ name: '   ' })
    expect(await createAdmin(deps(blank.ask), { email })).toEqual({
      ok: false,
      error: 'invalid_name',
    })
    expect(await userIdOf(email)).toBeUndefined()
  })
})
