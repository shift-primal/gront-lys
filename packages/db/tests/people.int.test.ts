import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activeTeachingMembers, memberStatus } from '../src/people.ts'
import { withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0018, AC-6: who a deviation may concern.
describe.skipIf(!testEnv)('activeTeachingMembers', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  const ids: Record<string, string> = {}

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    const other = await fx.school()
    leaderUser = await fx.user()
    ids.leader = await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    ids.deputy = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
      role: 'deputy_lead',
    })
    ids.teacher = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
    })
    ids.office = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
      role: 'office',
    })
    ids.left = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
      status: 'deactivated',
    })
    ids.invited = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
      status: 'invited',
    })
    ids.noLogin = await fx.member({ schoolId: school.id })
    ids.elsewhere = await fx.member({
      schoolId: other.id,
      userId: await fx.user(),
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it('lists the active teachers, deputies and the faglig leder, never office or anyone inactive', async () => {
    const listed = await withSchool(
      dbs.app.db,
      { userId: leaderUser, slug: school.slug },
      (tx) => activeTeachingMembers(tx),
    )
    expect(listed.ok).toBe(true)
    if (!listed.ok) return
    expect(listed.value.map((m) => m.id).sort()).toEqual(
      [ids.leader, ids.deputy, ids.teacher].sort(),
    )
    expect(listed.value.every((m) => m.name === 'Test Testesen')).toBe(true)
  })

  it('sorts names in bokmål order, Æ, Ø and Å after Z (issue 164)', async () => {
    const names = { leader: 'Åse', deputy: 'Zara', teacher: 'Øystein' }
    for (const [key, givenName] of Object.entries(names)) {
      await dbs.owner.query('update member set given_name = $1 where id = $2', [
        givenName,
        ids[key],
      ])
    }
    const listed = await withSchool(
      dbs.app.db,
      { userId: leaderUser, slug: school.slug },
      (tx) => activeTeachingMembers(tx),
    )
    expect(listed.ok && listed.value.map((m) => m.name)).toEqual([
      'Zara Testesen',
      'Øystein Testesen',
      'Åse Testesen',
    ])
  })

  it('reads a member’s status and role, and nothing for another school’s member', async () => {
    const read = await withSchool(
      dbs.app.db,
      { userId: leaderUser, slug: school.slug },
      async (tx) => ({
        office: await memberStatus(tx, { memberId: ids.office ?? '' }),
        elsewhere: await memberStatus(tx, { memberId: ids.elsewhere ?? '' }),
      }),
    )
    expect(read).toEqual({
      ok: true,
      value: {
        office: { status: 'active', role: 'office' },
        elsewhere: undefined,
      },
    })
  })
})
