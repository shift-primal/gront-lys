import { EnvError } from '@gront-lys/config/env'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertRlsBound } from '../src/client.ts'
import { connectTestDbs, type TestDbs, testEnv } from './support/test-db.ts'

describe.skipIf(!testEnv)('assertRlsBound on the real roles (AC-9)', () => {
  let dbs: TestDbs

  beforeAll(() => {
    dbs = connectTestDbs()
  })

  afterAll(async () => {
    await dbs?.end()
  })

  it('passes the app and platform connections', async () => {
    await expect(assertRlsBound(dbs.app.pool, 'app')).resolves.toBeUndefined()
    await expect(
      assertRlsBound(dbs.platform.pool, 'platform'),
    ).resolves.toBeUndefined()
  })

  it('refuses the owner connection', async () => {
    await expect(assertRlsBound(dbs.owner, 'app')).rejects.toThrow(EnvError)
  })

  it('refuses a role that can become a role above RLS (issue 164)', async () => {
    const power = 'gront_lys_test_power'
    await dbs.owner.query(`drop role if exists ${power}`)
    await dbs.owner.query(`create role ${power} nologin bypassrls`)
    try {
      await dbs.owner.query(`grant ${power} to gront_lys_app`)
      await expect(assertRlsBound(dbs.app.pool, 'app')).rejects.toThrow(
        `uses role gront_lys_app, which can become ${power}`,
      )
    } finally {
      await dbs.owner.query(`drop role ${power}`)
    }
    await expect(assertRlsBound(dbs.app.pool, 'app')).resolves.toBeUndefined()
  })

  it('refuses the app and platform connections in each other’s slot', async () => {
    await expect(assertRlsBound(dbs.platform.pool, 'app')).rejects.toThrow(
      'uses role gront_lys_platform, which is not gront_lys_app',
    )
    await expect(assertRlsBound(dbs.app.pool, 'platform')).rejects.toThrow(
      'uses role gront_lys_app, which is not gront_lys_platform',
    )
  })
})
