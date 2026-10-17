import { randomUUID } from 'node:crypto'
import { meeting, type meetingCategories } from '@gront-lys/core/cases'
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
  createMeetingAction,
  listMeetingsAction,
  meetingOptionsAction,
} from '../../../src/features/meetings/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0020, AC-2, AC-3, AC-14 and AC-15: "Nytt møte" and "Møter" through their server function
// bodies, on the app role. Dates sit far in the past or the future, so "Referat mangler" never
// hangs on the day the test runs.
describe.skipIf(!testEnv)('meetings through the server functions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      deputy: 'deputy_lead',
      office: 'office',
      teacher: 'teacher',
      other: 'teacher',
      outsider: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    members.left = await fx.member({
      schoolId: school.id,
      role: 'teacher',
      status: 'deactivated',
      deactivatedAt: new Date('2026-01-01T00:00:00Z'),
    })
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
      [school.id, members.deputy],
    )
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

  function create(
    name: string,
    input: {
      category?: (typeof meetingCategories)[number]
      participants?: readonly string[]
      dueOn?: string
      startsAt?: string
      classCode?: string
      agenda?: { id: string; text: string; ownerMemberId?: string }[]
    } = {},
  ) {
    return runSchoolAction(deps(id(users, name)), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        title: 'Veiledning',
        category: input.category ?? 'guidance',
        participantMemberIds: (input.participants ?? ['teacher']).map((p) =>
          id(members, p),
        ),
        dueOn: input.dueOn ?? '2099-03-02',
        startsAt: input.startsAt ?? '09:00',
        durationMinutes: 60,
        classCode: input.classCode,
        agenda: input.agenda ?? [],
      },
      handler: createMeetingAction,
    })
  }

  function options(name: string) {
    return runSchoolAction(deps(id(users, name)), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: meetingOptionsAction,
    })
  }

  async function upcoming(name: string) {
    const answer = await runSchoolAction(deps(id(users, name)), {
      action: 'case.list',
      data: { slug: school.slug, tab: 'kommende' },
      handler: listMeetingsAction,
    })
    if (!answer.ok) throw new Error('refused')
    return answer.value
  }

  it('offers office only "Personalmøte" and "Annet", a deputy the class rule, and no teacher anything (AC-2)', async () => {
    const leader = await options('leader')
    if (!leader.ok) throw new Error('refused')
    expect(leader.value.categories).toEqual(meeting.categories)
    expect(leader.value.members.map((m) => m.id).sort()).toEqual(
      ['deputy', 'office', 'teacher', 'other', 'outsider']
        .map((n) => id(members, n))
        .sort(),
    )
    expect(leader.value.classNeededForPedagogical).toBe(false)

    const office = await options('office')
    if (!office.ok) throw new Error('refused')
    expect(office.value.categories).toEqual(['all_staff', 'other'])

    const deputy = await options('deputy')
    if (!deputy.ok) throw new Error('refused')
    expect(deputy.value.classNeededForPedagogical).toBe(true)

    expect(await options('teacher')).toEqual({ ok: false, error: 'forbidden' })
  })

  it('creates MØT-1 and refuses office a pedagogical kind and a teacher any (AC-2, AC-3)', async () => {
    expect(await create('leader', { startsAt: '13:30' })).toEqual({
      ok: true,
      value: { reference: 'MØT-1' },
    })
    expect(await create('office', { category: 'guidance' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(
      await create('office', {
        category: 'all_staff',
        participants: ['other'],
      }),
    ).toEqual({ ok: true, value: { reference: 'MØT-2' } })
    expect(
      await create('teacher', { category: 'other', participants: ['other'] }),
    ).toEqual({
      ok: false,
      error: 'forbidden',
    })
  })

  it('needs a participant who is active and not only the organiser (AC-3)', async () => {
    expect(await create('leader', { participants: ['leader'] })).toEqual({
      ok: false,
      error: 'participant_required',
    })
    expect(await create('leader', { participants: ['left'] })).toEqual({
      ok: false,
      error: 'member_not_found',
    })
  })

  it('lets a deputy lead organise a pedagogical meeting only with a class in their area (AC-2)', async () => {
    expect(await create('deputy')).toEqual({
      ok: false,
      error: 'field_required',
    })
    expect(await create('deputy', { classCode: 'T' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await create('deputy', { classCode: 'A2' })).toEqual({
      ok: true,
      value: { reference: 'MØT-3' },
    })
    expect(
      await create('deputy', {
        category: 'all_staff',
        participants: ['other'],
      }),
    ).toEqual({ ok: true, value: { reference: 'MØT-4' } })
  })

  it('lists "Kommende" earliest first, with the time, the names and "Referat mangler" (AC-14)', async () => {
    expect(
      await create('leader', {
        dueOn: '2020-05-04',
        participants: ['teacher', 'other', 'outsider'],
      }),
    ).toEqual({ ok: true, value: { reference: 'MØT-5' } })
    const list = await upcoming('leader')
    expect(list.canCreate).toBe(true)
    expect(list.next).toBeUndefined()
    expect(list.rows.map((r) => r.reference)).toEqual([
      'MØT-5',
      'MØT-1',
      'MØT-2',
      'MØT-3',
      'MØT-4',
    ])
    const [past, first] = list.rows
    expect(past).toMatchObject({
      dueOn: '2020-05-04',
      minutesMissing: true,
      participants: { more: 1 },
    })
    expect(past?.participants?.names).toHaveLength(2)
    expect(first).toMatchObject({
      startsAt: '13:30',
      category: 'guidance',
      step: 'planned',
      minutesMissing: false,
      participants: { names: [expect.any(String)], more: 0 },
    })
  })

  it('shows a teacher only the meetings they take part in, and no "Nytt møte" (AC-15)', async () => {
    const teacher = await upcoming('teacher')
    expect(teacher.canCreate).toBe(false)
    expect(teacher.rows.map((r) => r.reference)).toEqual([
      'MØT-5',
      'MØT-1',
      'MØT-3',
    ])
    const other = await upcoming('other')
    expect(other.rows.map((r) => r.reference)).toEqual([
      'MØT-5',
      'MØT-2',
      'MØT-4',
    ])
    const outsider = await upcoming('outsider')
    expect(outsider.rows.map((r) => r.reference)).toEqual(['MØT-5'])
  })
})
