import { randomUUID } from 'node:crypto'
import { meetingCreate } from '@gront-lys/core/cases'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { listCases } from '../src/case-list.ts'
import { createCaseRecord, loadCase } from '../src/cases.ts'
import { meetingStartTimes } from '../src/meetings.ts'
import { accessActor, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0020, AC-1, AC-3, AC-14 and AC-15: a meeting created on the app role, who sees it under
// RLS, "Kommende" ordered by date with its keyset, "Klokkeslett" read from the plan, and the
// decision link columns of migration 0030 (one follow up per decision, the decision an event of
// the meeting it came from, read past RLS by `app_decision_linked`).
describe.skipIf(!testEnv)('meetings on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  // Saturday 17 October 2026, 12:00 in Oslo: every create runs at this `now`.
  const now = new Date('2026-10-17T10:00:00Z')

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    for (const [name, role] of [
      ['leader', 'faglig_leder'],
      ['first', 'teacher'],
      ['second', 'teacher'],
      ['outsider', 'teacher'],
    ] as const) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: a.id,
        userId: users[name],
        role,
      })
    }
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function as<T>(name: string, fn: Parameters<typeof withSchool<T>>[2]) {
    return withSchool(dbs.app.db, { userId: id(users, name), slug: a.slug }, fn)
  }

  async function create(input: {
    dueOn: string
    startsAt?: string
    participants?: readonly string[]
  }): Promise<{ caseId: string; number: number }> {
    const caseId = randomUUID()
    const participants = (input.participants ?? ['first']).map((name) =>
      id(members, name),
    )
    const created = await as('leader', (tx, scope) =>
      createCaseRecord(tx, {
        id: caseId,
        actor: accessActor(scope),
        type: 'meeting',
        build: () =>
          meetingCreate(
            {
              id: caseId,
              title: `Veiledning ${input.dueOn}`,
              organiserMemberId: scope.memberId,
              organiser: { role: 'faglig_leder', deputyAreas: [] },
              category: 'guidance',
              dueOn: input.dueOn,
              plan: {
                startsAt: input.startsAt ?? '09:00',
                durationMinutes: 60,
              },
              participantMemberIds: participants,
              participants: Object.fromEntries(
                participants.map((p) => [
                  p,
                  { status: 'active', role: 'teacher' } as const,
                ]),
              ),
            },
            { now, actor: { kind: 'member', memberId: scope.memberId } },
          ),
      }),
    )
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    return { caseId, number: created.value.value.number }
  }

  async function upcoming(
    name: string,
    after?: { dueOn: string; number: number },
    limit = 50,
  ) {
    const r = await as(name, (tx) =>
      listCases(tx, {
        type: 'meeting',
        filters: { status: 'open', severity: [] },
        after: undefined,
        limit,
        dueOrder: { direction: 'asc', after },
      }),
    )
    if (!r.ok) throw new Error(r.error)
    return r.value
  }

  let first: { caseId: string; number: number }

  it('creates MØT-1, owned by its organiser, with its participant and "Tid og sted" (AC-1, AC-3)', async () => {
    first = await create({ dueOn: '2026-10-20', startsAt: '13:30' })
    expect(first.number).toBe(1)
    const { rows } = await dbs.owner.query(
      `select type, step, stage, category, owner_member_id, due_on::text as due_on
       from case_file where id = $1`,
      [first.caseId],
    )
    expect(rows).toEqual([
      {
        type: 'meeting',
        step: 'planned',
        stage: 'new',
        category: 'guidance',
        owner_member_id: id(members, 'leader'),
        due_on: '2026-10-20',
      },
    ])
    const people = await dbs.owner.query(
      `select member_id, role from case_person where case_id = $1 order by role`,
      [first.caseId],
    )
    expect(people.rows).toEqual([
      { member_id: id(members, 'first'), role: 'participant' },
      { member_id: id(members, 'leader'), role: 'reporter' },
    ])
    const plan = await dbs.owner.query(
      `select content from case_section where case_id = $1 and section_key = 'plan'`,
      [first.caseId],
    )
    expect(plan.rows).toEqual([
      { content: { startsAt: '13:30', durationMinutes: 60 } },
    ])
  })

  it('shows a meeting to its participant and not to a teacher outside it (AC-15)', async () => {
    const sees = async (name: string) =>
      as(name, async (tx) => (await loadCase(tx, { caseId: first.caseId })).ok)
    expect(await sees('first')).toEqual({ ok: true, value: true })
    expect(await sees('outsider')).toEqual({ ok: true, value: false })
  })

  it('lists "Kommende" earliest date first, paging on the date and the number without a skip (AC-14)', async () => {
    // Recorded after it was held: a date in the past is allowed.
    await create({ dueOn: '2026-10-12' })
    await create({ dueOn: '2026-10-20' })
    await create({ dueOn: '2026-11-02', participants: ['second'] })
    const all = await upcoming('leader')
    expect(all.cases.map((c) => [c.dueOn, c.number])).toEqual([
      ['2026-10-12', 2],
      ['2026-10-20', 1],
      ['2026-10-20', 3],
      ['2026-11-02', 4],
    ])
    expect(all.nextDue).toBeUndefined()

    const one = await upcoming('leader', undefined, 2)
    expect(one.cases.map((c) => c.number)).toEqual([2, 1])
    expect(one.nextDue).toEqual({ dueOn: '2026-10-20', number: 1 })
    const two = await upcoming('leader', one.nextDue, 2)
    expect(two.cases.map((c) => c.number)).toEqual([3, 4])
    expect(two.nextDue).toBeUndefined()
  })

  it('lists for a teacher only the meetings they take part in (AC-15)', async () => {
    expect((await upcoming('first')).cases.map((c) => c.number)).toEqual([
      2, 1, 3,
    ])
    expect((await upcoming('second')).cases.map((c) => c.number)).toEqual([4])
    expect((await upcoming('outsider')).cases).toEqual([])
  })

  it('reads "Klokkeslett" from the plan, only of meetings the viewer sees', async () => {
    const times = (name: string) =>
      as(name, (tx) => meetingStartTimes(tx, [1, 2, 4]))
    const leader = await times('leader')
    if (!leader.ok) throw new Error(leader.error)
    expect([...leader.value.entries()].sort()).toEqual([
      [1, '13:30'],
      [2, '09:00'],
      [4, '09:00'],
    ])
    const second = await times('second')
    if (!second.ok) throw new Error(second.error)
    expect([...second.value.entries()]).toEqual([[4, '09:00']])
  })

  describe('a decision link (migration 0030)', () => {
    let followUps: string[]
    let eventOf: (caseId: string) => Promise<string>
    let followUpNumber = 0

    async function followUp(): Promise<string> {
      followUpNumber += 1
      const { rows } = await dbs.owner.query<{ id: string }>(
        `insert into case_file (school_id, type, number, title, stage, step, owner_member_id,
           audience, due_on, created_at, updated_at)
         values ($1, 'follow_up', $2, 'Tiltak', 'new', 'open', $3, 'standard', '2026-12-01',
           $4, $4)
         returning id`,
        [a.id, followUpNumber, id(members, 'leader'), now.toISOString()],
      )
      const caseId = rows[0]?.id
      if (!caseId) throw new Error('no case')
      await dbs.owner.query(
        `insert into case_person (school_id, case_id, member_id, role, created_at, updated_at)
         values ($1, $2, $3, 'reporter', $4, $4)`,
        [a.id, caseId, id(members, 'leader'), now.toISOString()],
      )
      return caseId
    }

    const link = (
      from: string,
      to: string,
      sourceEventId: string,
      kind = 'created_from',
    ) =>
      dbs.owner.query(
        `insert into case_link (school_id, from_case_id, to_case_id, kind, source_event_id,
           created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $6)`,
        [a.id, from, to, kind, sourceEventId, now.toISOString()],
      )

    beforeAll(async () => {
      followUps = [await followUp(), await followUp(), await followUp()]
      eventOf = async (caseId) => {
        const { rows } = await dbs.owner.query<{ id: string }>(
          `select id from case_event where case_id = $1 and kind = 'created'`,
          [caseId],
        )
        const event = rows[0]?.id
        if (!event) throw new Error('no event')
        return event
      }
    })

    function nth(n: number): string {
      const value = followUps[n]
      if (!value) throw new Error(`no follow up ${n}`)
      return value
    }

    it('takes one follow up per decision, and gives it back past RLS (AC-8, AC-9)', async () => {
      const decision = await eventOf(first.caseId)
      await link(nth(0), first.caseId, decision)
      const linked = (name: string) =>
        as(name, async (tx) => {
          const r = await tx.execute<{ id: string }>(
            sql`select app_decision_linked(${first.caseId}) as id`,
          )
          return r.rows.map((row) => row.id)
        })
      expect(await linked('leader')).toEqual({ ok: true, value: [decision] })
      // The participant sees the meeting, not the follow up, and still learns the decision has one.
      expect(await linked('first')).toEqual({ ok: true, value: [decision] })
      // A member who cannot see the meeting learns nothing from its id.
      expect(await linked('outsider')).toEqual({ ok: true, value: [] })
      expect(await sqlState(link(nth(1), first.caseId, decision))).toBe('23505')
    })

    it('refuses a decision from another case, and a decision on a related link', async () => {
      const other = await dbs.owner.query<{ id: string }>(
        `select id from case_file where school_id = $1 and type = 'meeting' and number = 2`,
        [a.id],
      )
      const otherId = other.rows[0]?.id
      if (!otherId) throw new Error('no meeting 2')
      const elsewhere = await eventOf(otherId)
      expect(await sqlState(link(nth(1), first.caseId, elsewhere))).toBe(
        '23503',
      )
      const decision = await eventOf(first.caseId)
      expect(
        await sqlState(link(nth(2), first.caseId, decision, 'related')),
      ).toBe('23514')
    })
  })
})
