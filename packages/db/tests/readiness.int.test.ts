import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readReadinessFacts } from '../src/readiness.ts'
import { withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0022: the facts the board reads, in the order it lists people (AC-6).
describe.skipIf(!testEnv)('readReadinessFacts', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  const ids: Record<string, string> = {}

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    ids.leader = await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    ids.zahl = await fx.member({ schoolId: school.id, userId: await fx.user() })
    ids.oen = await fx.member({ schoolId: school.id, userId: await fx.user() })
    ids.aasen = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
    })
    const names = { leader: 'Berg', zahl: 'Zahl', oen: 'Øen', aasen: 'Åsen' }
    for (const [key, familyName] of Object.entries(names)) {
      await dbs.owner.query(
        'update member set family_name = $1 where id = $2',
        [familyName, ids[key]],
      )
    }
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it('lists people in bokmål order, Æ, Ø and Å after Z (issue 164)', async () => {
    const read = await withSchool(
      dbs.app.db,
      { userId: leaderUser, slug: school.slug },
      (tx) => readReadinessFacts(tx, { year: 2026 }),
    )
    if (!read.ok) throw new Error(read.error)
    expect(read.value.facts.members.map((m) => m.id)).toEqual([
      ids.leader,
      ids.zahl,
      ids.oen,
      ids.aasen,
    ])
  })
})
