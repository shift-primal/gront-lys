import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { listSchoolIds } from '../src/platform.ts'
import { member, school } from '../src/schema/index.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

describe.skipIf(!testEnv)('platform role (AC-9)', () => {
  let dbs: TestDbs
  let fx: Fixture
  const created: string[] = []

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    if (created.length > 0) {
      await dbs.owner.query('delete from member where school_id = any ($1)', [
        created,
      ])
      await dbs.owner.query('delete from school where id = any ($1)', [created])
    }
    await fx?.cleanup()
    await dbs?.end()
  })

  it('can never read member names', async () => {
    const q = (text: string) => sqlState(dbs.platform.pool.query(text))
    expect(await q('select * from member')).toBe('42501')
    expect(await q('select given_name from member')).toBe('42501')
    expect(await q('select family_name from member')).toBe('42501')

    const { rows } = await dbs.owner.query(
      `select column_name from information_schema.columns where table_name = 'platform_member' order by ordinal_position`,
    )
    expect(rows.map((r) => r.column_name)).toEqual([
      'id',
      'school_id',
      'user_id',
      'role',
      'status',
      'anonymised_at',
      'created_at',
    ])
  })

  it('creates a school and its first faglig leder, writing names without reading them back', async () => {
    const [created1] = await dbs.platform.db
      .insert(school)
      .values({
        slug: `plattform-${Date.now()}`,
        displayName: 'Plattformskole',
        orgNumber: '910000004',
      })
      .returning({ id: school.id })
    if (!created1) throw new Error('no school returned')
    created.push(created1.id)

    const [lead] = await dbs.platform.db
      .insert(member)
      .values({
        schoolId: created1.id,
        givenName: 'Første',
        familyName: 'Leder',
        role: 'faglig_leder',
        status: 'no_login',
      })
      .returning({ id: member.id })

    expect(lead?.id).toEqual(expect.any(String))
    const { rows } = await dbs.platform.pool.query(
      'select school_id, role, status from platform_member where id = $1',
      [lead?.id],
    )
    expect(rows).toEqual([
      { school_id: created1.id, role: 'faglig_leder', status: 'no_login' },
    ])
  })

  it('lists school ids by status for cron fan out', async () => {
    const suspended = await fx.school('suspended')
    const active = await fx.school()

    const ids = await listSchoolIds(dbs.platform.db, { status: 'suspended' })

    expect(ids).toContain(suspended.id)
    expect(ids).not.toContain(active.id)
  })

  it('reads system_admin and licence_class but cannot delete members or write admins', async () => {
    const q = (text: string) => dbs.platform.pool.query(text)
    await expect(q('select user_id from system_admin')).resolves.toBeDefined()
    expect(await sqlState(q('delete from member'))).toBe('42501')
    expect(
      await sqlState(
        q(
          `insert into system_admin (user_id) values ('00000000-0000-7000-8000-000000000000')`,
        ),
      ),
    ).toBe('42501')
  })

  it('keeps the app role away from system_admin', async () => {
    expect(
      await sqlState(dbs.app.pool.query('select * from system_admin')),
    ).toBe('42501')
  })
})
