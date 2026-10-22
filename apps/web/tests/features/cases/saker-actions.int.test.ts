import { randomUUID } from 'node:crypto'
import type { SakerCursor, SakerFilters } from '@gront-lys/core/cases'
import { addDays, osloDay } from '@gront-lys/core/oslo'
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
import { reportDeviationAction } from '../../../src/features/cases/actions.ts'
import {
  createFollowUpAction,
  listFollowUpsAction,
} from '../../../src/features/cases/follow-up-actions.ts'
import { listDeviationsAction } from '../../../src/features/cases/list-actions.ts'
import { listSakerAction } from '../../../src/features/cases/saker-actions.ts'
import {
  createHospiteringAction,
  listHospiteringAction,
} from '../../../src/features/hospitering/actions.ts'
import {
  createMeetingAction,
  listMeetingsAction,
} from '../../../src/features/meetings/actions.ts'
import { createTeaDeviationAction } from '../../../src/features/tea/actions.ts'
import { listTeaDeviationsAction } from '../../../src/features/tea/list-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0032, build plan task 8 (AC-14) on the app role, under RLS: Saker shows each role exactly
// the cases the five old lists showed it, no more and no less; its order per status; and "Vis
// flere" on the cursor, which a changed filter set ignores.
describe.skipIf(!testEnv)('Saker (spec 0032, AC-14)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const today = osloDay(new Date())
  const roles = {
    leader: 'faglig_leder',
    deputy: 'deputy_lead',
    teacher: 'teacher',
    colleague: 'teacher',
    office: 'office',
  } as const

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  function deps(name: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(id(users, name)),
      logger: { warn: () => {} },
    }
  }

  async function created(
    answer: Promise<
      { ok: true; value: { reference: string } } | { ok: false; error: unknown }
    >,
  ): Promise<string> {
    const done = await answer
    if (!done.ok) throw new Error(JSON.stringify(done.error))
    return done.value.reference
  }

  function followUp(name: string, owner: string, dueOn: string) {
    return created(
      runSchoolAction(deps(name), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          title: 'Øvelse på speilrutinen',
          ownerMemberId: id(members, owner),
          dueOn,
        },
        handler: createFollowUpAction,
      }),
    )
  }

  async function saker(
    name: string,
    filters: Partial<SakerFilters> & { readonly after?: SakerCursor } = {},
  ) {
    const answer = await runSchoolAction(deps(name), {
      action: 'case.list',
      data: { slug: school.slug, status: 'open', owner: 'all', ...filters },
      handler: listSakerAction,
    })
    if (!answer.ok) throw new Error(`${name} has no Saker`)
    return answer.value
  }

  const refs = async (
    name: string,
    filters: Partial<SakerFilters> & { readonly after?: SakerCursor } = {},
  ) => (await saker(name, filters)).rows.map((r) => r.reference)

  // Every reference the five old lists showed this member, at their widest filters.
  async function oldLists(name: string): Promise<string[]> {
    const run = async <T extends { rows: readonly { reference: string }[] }>(
      action: string,
      data: object,
      handler: (ctx: never) => Promise<{ ok: boolean; value?: T }>,
    ): Promise<string[]> => {
      const answer = (await runSchoolAction(deps(name), {
        action: action as 'case.list',
        data: { slug: school.slug, ...data },
        handler: handler as never,
      })) as { ok: boolean; value?: T }
      return answer.ok && answer.value
        ? answer.value.rows.map((r) => r.reference)
        : []
    }
    return [
      ...(await run(
        'case.list',
        { status: 'all', severity: [] },
        listDeviationsAction,
      )),
      ...(await run(
        'case.list',
        { status: 'all', due: 'all', involving: 'alle' },
        listFollowUpsAction,
      )),
      ...(await run('case.list', { status: 'all' }, listTeaDeviationsAction)),
      ...(await run('case.list', { tab: 'kommende' }, listMeetingsAction)),
      ...(await run('case.list', { tab: 'tidligere' }, listMeetingsAction)),
      ...(name === 'office'
        ? []
        : [
            ...(await run(
              'case.list',
              { tab: 'kommende' },
              listHospiteringAction,
            )),
            ...(await run(
              'case.list',
              { tab: 'tidligere' },
              listHospiteringAction,
            )),
          ]),
    ]
  }

  let overdue: string
  let soon: string
  let undated: string
  let closedEarly: string
  let closedLate: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries(roles)) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    // One case of every kind, made by different people, so each role sees a different set.
    undated = await created(
      runSchoolAction(deps('teacher'), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          category: 'near_miss',
          title: 'Nesten kollisjon',
          text: 'Bremset for sent.',
        },
        handler: reportDeviationAction,
      }),
    )
    await created(
      runSchoolAction(deps('colleague'), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          category: 'not_registered',
          classCode: 'B',
          studentReference: '40213',
          trainingOn: addDays(today, -1),
          foundOn: today,
          foundWhere: 'reporting',
          registrationType: 'ordinary',
        },
        handler: createTeaDeviationAction,
      }),
    )
    overdue = await followUp('leader', 'teacher', addDays(today, 3))
    soon = await followUp('leader', 'leader', addDays(today, 5))
    closedEarly = await followUp('leader', 'colleague', addDays(today, 9))
    closedLate = await followUp('leader', 'leader', addDays(today, 10))
    // Overdue and closed by hand: a follow up refuses a past date on create.
    await dbs.owner.query(
      `update case_file set due_on = $3::date where school_id = $1 and type = 'follow_up' and number = $2`,
      [school.id, Number(overdue.split('-')[1]), addDays(today, -2)],
    )
    for (const [reference, at] of [
      [closedEarly, '2026-01-01T10:00:00Z'],
      [closedLate, '2026-02-01T10:00:00Z'],
    ] as const) {
      await dbs.owner.query(
        `update case_file set stage = 'cancelled', step = 'cancelled', closed_at = $3 where school_id = $1 and type = 'follow_up' and number = $2`,
        [school.id, Number(reference.split('-')[1]), at],
      )
    }
    await created(
      runSchoolAction(deps('leader'), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          title: 'Personalmøte',
          category: 'all_staff',
          participantMemberIds: [id(members, 'office')],
          dueOn: addDays(today, 20),
          startsAt: '09:00',
          durationMinutes: 60,
          classCode: undefined,
          agenda: [],
        },
        handler: createMeetingAction,
      }),
    )
    await created(
      runSchoolAction(deps('leader'), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          title: 'Hospitering',
          category: 'leader',
          observedMemberId: id(members, 'teacher'),
          observerMemberId: undefined,
          dueOn: addDays(today, 30),
          startsAt: undefined,
          classCode: undefined,
          arena: 'driving',
          arenaDetail: undefined,
          place: undefined,
          purpose: 'Se på kjøring i by.',
          origin: 'planned',
          spotCheckReason: undefined,
          audience: 'standard',
        },
        handler: createHospiteringAction,
      }),
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it('shows each role exactly the cases the five old lists showed it', async () => {
    for (const name of Object.keys(roles)) {
      const all = await refs(name, { status: 'all' })
      expect([...all].sort(), name).toEqual([...(await oldLists(name))].sort())
    }
    expect((await refs('leader', { status: 'all' })).length).toBe(8)
    // Office never sees a hospitering, and gets no chip for it.
    const office = await saker('office', { status: 'all' })
    expect(office.kinds).not.toContain('hos')
    expect(office.rows.some((r) => r.kind === 'hospitering')).toBe(false)
  })

  it('lists open cases overdue first, then by due date, undated last', async () => {
    const open = await refs('leader', { type: 'til' })
    expect(open).toEqual([overdue, soon])
    const all = await refs('leader')
    expect(all.indexOf(overdue)).toBe(0)
    expect(all.indexOf(undated)).toBe(all.length - 1)
  })

  it('lists closed and cancelled cases with Lukket, the latest closed first, and after every open one with Alle', async () => {
    expect(await refs('leader', { status: 'closed' })).toEqual([
      closedLate,
      closedEarly,
    ])
    const all = await refs('leader', { status: 'all' })
    expect(all.slice(-2)).toEqual([closedLate, closedEarly])
  })

  it('narrows by owner and class, and ignores a kind or class it does not know', async () => {
    expect(
      await refs('leader', { type: 'til', status: 'all', owner: 'me' }),
    ).toEqual([soon, closedLate])
    const list = await saker('leader', { class: 'ZZ9' })
    expect(list.filters.class).toBeUndefined()
    expect(await refs('leader', { class: '_none', type: 'tea' })).toEqual([])
  })

  it('pages 50 rows at a time on the cursor, and starts over for another filter set', async () => {
    for (let n = 0; n < 50; n++) {
      await followUp('leader', 'leader', addDays(today, 40 + (n % 5)))
    }
    const first = await saker('leader', { type: 'til' })
    expect(first.rows).toHaveLength(50)
    expect(first.nextAfter).toBeDefined()
    const second = await saker('leader', {
      type: 'til',
      after: first.nextAfter,
    })
    expect(second.nextAfter).toBeUndefined()
    const seen = [...first.rows, ...second.rows].map((r) => r.reference)
    expect(new Set(seen).size).toBe(52)
    expect(seen).toEqual(await refsInOneGo())
    // The same cursor with another owner filter is page one.
    const other = await saker('leader', {
      type: 'til',
      owner: 'me',
      after: first.nextAfter,
    })
    expect(other.rows[0]?.reference).toBe(
      (await refs('leader', { type: 'til', owner: 'me' }))[0],
    )

    async function refsInOneGo(): Promise<string[]> {
      const { rows } = await dbs.owner.query(
        `select 'TIL-' || number as reference from case_file
          where school_id = $1 and type = 'follow_up' and stage in ('new', 'in_progress')
          order by (due_on < $2::date) desc, due_on asc nulls last, number desc`,
        [school.id, today],
      )
      return (rows as { reference: string }[]).map((r) => r.reference)
    }
  })
})
