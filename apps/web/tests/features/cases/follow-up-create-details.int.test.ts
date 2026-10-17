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
import { caseByReferenceAction } from '../../../src/features/cases/actions.ts'
import {
  createFollowUpAction,
  followUpOptionsAction,
  type NewFollowUpData,
} from '../../../src/features/cases/follow-up-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0019, AC-2 "Flere detaljer" on the app role, under RLS: the description, kind, priority,
// class and the affected teachers written with the case in one transaction; only an active
// teaching member of this school may be named, and a refused create writes nothing.
describe.skipIf(!testEnv)('"Flere detaljer" on a new follow up', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let stranger: string
  let classCode: string
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      owner: 'teacher',
      teacher: 'teacher',
      deputy: 'deputy_lead',
      office: 'office',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    const other = await fx.school()
    stranger = await fx.member({
      schoolId: other.id,
      userId: await fx.user(),
      role: 'teacher',
    })
    const { rows } = await dbs.owner.query(
      'select code from licence_class where deputy_area is null order by sort_order limit 1',
    )
    classCode = (rows[0] as { code: string }).code
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(name: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(users[name]),
      logger: { warn: () => {} },
    }
  }

  function create(details: Partial<NewFollowUpData>, id = randomUUID()) {
    return runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id,
        title: 'Øv på speilrutinen',
        ownerMemberId: members.owner ?? '',
        dueOn: '2099-06-01',
        ...details,
      },
      handler: createFollowUpAction,
    })
  }

  async function count(table: string): Promise<number> {
    const { rows } = await dbs.owner.query(
      `select count(*)::int as n from ${table} where school_id = $1`,
      [school.id],
    )
    return (rows[0] as { n: number }).n
  }

  it('offers the classes and the active teaching members, never office (AC-2)', async () => {
    const answer = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: followUpOptionsAction,
    })
    if (!answer.ok) throw new Error('refused')
    expect(answer.value.teachers.map((t) => t.id).sort()).toEqual(
      [members.leader, members.owner, members.teacher, members.deputy].sort(),
    )
    expect(answer.value.classes.map((c) => c.code)).toContain(classCode)
  })

  it('writes the details, the description and each affected teacher with the case (AC-2)', async () => {
    const today = osloDay(new Date())
    const answer = await create({
      text: 'Tre økter med speil og skulderblikk.',
      foundOn: today,
      category: 'training_guidance',
      severity: 'high',
      classCode,
      affectedMemberIds: [members.teacher ?? '', members.deputy ?? ''],
    })
    expect(answer).toEqual({ ok: true, value: { reference: 'TIL-1' } })
    const read = await runSchoolAction(deps('teacher'), {
      action: 'case.read',
      data: { slug: school.slug, reference: 'TIL-1' },
      handler: caseByReferenceAction,
    })
    if (!read.ok) throw new Error('the affected teacher sees the follow up')
    expect(read.value).toMatchObject({
      category: 'training_guidance',
      severity: 'high',
      followUpDescription: {
        version: 1,
        content: {
          text: 'Tre økter med speil og skulderblikk.',
          foundOn: today,
        },
      },
    })
    // The teacher sees only their own place on it.
    expect(read.value.people).toEqual([
      { memberId: members.teacher, role: 'affected' },
    ])
    const { rows } = await dbs.owner.query(
      `select kind from case_event e join case_file c on c.id = e.case_id
       where c.school_id = $1 order by e.created_at, e.id`,
      [school.id],
    )
    expect(rows.map((r: { kind: string }) => r.kind)).toEqual([
      'created',
      'person_added',
      'person_added',
      'section_saved',
    ])
  })

  it('refuses office, a member of another school and a future found date, writing nothing and taking no number (AC-2)', async () => {
    const before = [await count('case_file'), await count('case_person')]
    for (const memberId of [members.office ?? '', stranger]) {
      expect(await create({ affectedMemberIds: [memberId] })).toEqual({
        ok: false,
        error: 'member_not_found',
      })
    }
    expect(await create({ text: 'Senere', foundOn: '2999-01-01' })).toEqual({
      ok: false,
      error: 'date_in_future',
    })
    expect(await create({ foundOn: osloDay(new Date()) })).toEqual({
      ok: false,
      error: 'invalid_content',
    })
    expect([await count('case_file'), await count('case_person')]).toEqual(
      before,
    )
    expect(await create({})).toEqual({
      ok: true,
      value: { reference: 'TIL-2' },
    })
  })

  it('lands a repeated create with its details on the first case (AC-2)', async () => {
    const id = randomUUID()
    const details = {
      text: 'Gjenta',
      affectedMemberIds: [members.teacher ?? ''],
    }
    expect(await create(details, id)).toEqual({
      ok: true,
      value: { reference: 'TIL-3' },
    })
    expect(await create(details, id)).toEqual({
      ok: true,
      value: { reference: 'TIL-3' },
    })
    const { rows } = await dbs.owner.query(
      `select count(*)::int as n from case_person where case_id = $1 and role = 'affected'`,
      [id],
    )
    expect((rows[0] as { n: number }).n).toBe(1)
  })
})
