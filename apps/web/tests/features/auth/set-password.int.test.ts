import { verifyPassword } from 'better-auth/crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import type { BreachAnswer } from '../../../src/features/auth/breach.ts'
import { setPassword } from '../../../src/features/auth/set-password.ts'

// Spec 0006, AC-9: `pnpm auth:set-password` applies the reset rules, replaces the credential,
// ends every session and records `password_set`; an unknown email changes nothing.
describe.skipIf(!testEnv)('setPassword', () => {
  let dbs: TestDbs
  let fx: Fixture
  const warnings: string[] = []

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(answer: BreachAnswer = 'clean') {
    return {
      db: dbs.app.db,
      checkBreached: async () => answer,
      warn: (message: string) => warnings.push(message),
    }
  }

  async function hashOf(userId: string): Promise<string | null> {
    const { rows } = await dbs.owner.query<{ password: string | null }>(
      "select password from auth_credential where user_id = $1 and provider_id = 'credential'",
      [userId],
    )
    return rows[0]?.password ?? null
  }

  it('replaces the password, ends every session and records password_set', async () => {
    const account = await fx.account()
    for (const token of ['a', 'b']) {
      await dbs.owner.query(
        "insert into session (user_id, token, expires_at) values ($1, $2, now() + interval '1 day')",
        [account.id, `${account.id}-${token}`],
      )
    }
    const result = await setPassword(deps(), {
      email: account.email.toUpperCase(),
      password: 'et-nytt-langt-passord',
    })
    expect(result).toEqual({ ok: true, value: { endedSessions: 2 } })
    expect(
      await verifyPassword({
        hash: (await hashOf(account.id)) ?? '',
        password: 'et-nytt-langt-passord',
      }),
    ).toBe(true)
    const { rows } = await dbs.owner.query(
      'select kind from account_event where user_id = $1',
      [account.id],
    )
    expect(rows).toEqual([{ kind: 'password_set' }])
  })

  it('creates the credential row for an account that has none', async () => {
    const userId = await fx.user()
    const { rows } = await dbs.owner.query<{ email: string }>(
      'select email from "user" where id = $1',
      [userId],
    )
    const result = await setPassword(deps(), {
      email: rows[0]?.email ?? '',
      password: 'et-nytt-langt-passord',
    })
    expect(result.ok).toBe(true)
    expect(await hashOf(userId)).not.toBeNull()
  })

  it('changes nothing for an unknown email, a short password or a breached one', async () => {
    const account = await fx.account()
    const before = await hashOf(account.id)
    expect(
      await setPassword(deps(), {
        email: `ingen-${account.email}`,
        password: 'et-nytt-langt-passord',
      }),
    ).toEqual({ ok: false, error: 'unknown_account' })
    expect(
      await setPassword(deps(), { email: account.email, password: 'kort' }),
    ).toEqual({ ok: false, error: 'too_short' })
    expect(
      await setPassword(deps('breached'), {
        email: account.email,
        password: 'et-nytt-langt-passord',
      }),
    ).toEqual({ ok: false, error: 'breached' })
    expect(await hashOf(account.id)).toBe(before)
  })

  it('accepts and warns when the breach check gets no answer', async () => {
    const account = await fx.account()
    warnings.length = 0
    const result = await setPassword(deps('unknown'), {
      email: account.email,
      password: 'et-nytt-langt-passord',
    })
    expect(result.ok).toBe(true)
    expect(warnings).toHaveLength(1)
  })
})
