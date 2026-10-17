import { randomUUID } from 'node:crypto'
import { osloDay } from '@gront-lys/core/oslo'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import {
  runSchoolAction,
  type SchoolDeps,
} from '../../../src/features/access/school-fn.ts'
import {
  createFollowUpAction,
  followUpOptionsAction,
  listFollowUpsAction,
} from '../../../src/features/cases/follow-up-actions.ts'
import { followUpFiltersOf } from '../../../src/features/cases/list-words.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0019, AC-2 and AC-12: "Nytt tiltak" and the "Tiltak" list through their server function
// bodies, on the app role.
describe.skipIf(!testEnv)('follow ups through the server functions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      teacher: 'teacher',
      other: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string | undefined): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(userId),
      logger: { warn: () => {} },
    }
  }

  function create(name: string, input: { owner: string; dueOn?: string }) {
    return runSchoolAction(deps(users[name]), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        title: 'Øvelse på speilrutinen',
        ownerMemberId: members[input.owner] ?? '',
        dueOn: input.dueOn ?? '2099-06-01',
      },
      handler: createFollowUpAction,
    })
  }

  async function titles(name: string, raw: Record<string, unknown> = {}) {
    const answer = await runSchoolAction(deps(users[name]), {
      action: 'case.list',
      data: { slug: school.slug, ...followUpFiltersOf(raw) },
      handler: listFollowUpsAction,
    })
    if (!answer.ok) throw new Error('refused')
    return answer.value
  }

  it('offers every active member as "Ansvarlig", the creator chosen, and today as the earliest day (AC-2)', async () => {
    const answer = await runSchoolAction(deps(users.leader), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: followUpOptionsAction,
    })
    if (!answer.ok) throw new Error('refused')
    expect(answer.value.creatorMemberId).toBe(members.leader)
    expect(answer.value.members.map((o) => o.id).sort()).toEqual(
      [members.leader, members.teacher, members.other].sort(),
    )
    expect(answer.value.today).toBe(osloDay(new Date()))
  })

  it('gives the member list only to those who may create a follow up (AC-2)', async () => {
    const answer = await runSchoolAction(deps(users.teacher), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: followUpOptionsAction,
    })
    expect(answer).toEqual({ ok: false, error: 'forbidden' })
  })

  it('creates TIL-1 for the teacher it names, and refuses a past deadline and a teacher creator (AC-2)', async () => {
    expect(await create('leader', { owner: 'teacher' })).toEqual({
      ok: true,
      value: { reference: 'TIL-1' },
    })
    expect(
      await create('leader', { owner: 'teacher', dueOn: '2020-01-01' }),
    ).toEqual({ ok: false, error: 'due_in_past' })
    expect(await create('teacher', { owner: 'teacher' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await create('leader', { owner: 'leader' })).toMatchObject({
      ok: true,
      value: { reference: 'TIL-2' },
    })
  })

  it('lists every follow up for the leader and only those that concern a teacher by default (AC-12)', async () => {
    const leader = await titles('leader')
    expect(leader.rows.map((r) => r.reference)).toEqual(['TIL-2', 'TIL-1'])
    expect(leader.filters.involving).toBe('alle')
    expect(leader.canCreate).toBe(true)
    // "Gjelder meg" for the leader is what they own.
    expect(
      (await titles('leader', { involving: 'meg' })).rows.map(
        (r) => r.reference,
      ),
    ).toEqual(['TIL-2'])

    const teacher = await titles('teacher')
    expect(teacher.filters.involving).toBe('meg')
    expect(teacher.canCreate).toBe(false)
    expect(teacher.rows.map((r) => r.reference)).toEqual(['TIL-1'])
    expect(teacher.rows[0]).toMatchObject({
      dueOn: '2099-06-01',
      overdue: false,
      step: 'open',
    })
    // "Alle" for a teacher is still only what RLS shows them.
    const other = await titles('other', { involving: 'alle' })
    expect(other.rows).toEqual([])
    expect(other.anyVisible).toBe(false)
  })
})
