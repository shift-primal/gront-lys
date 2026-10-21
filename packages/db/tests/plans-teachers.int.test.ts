import { randomUUID } from 'node:crypto'
import { readiness } from '@gront-lys/core/readiness'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  confirmPlanExecutionRecord,
  createPlanRecord,
  overdueLineCount,
  planLineMembers,
  readMyPlan,
  removePlanLineRecord,
  unconfirmedCount,
  withdrawPlanExecutionRecord,
} from '../src/plans.ts'
import { readReadinessFacts } from '../src/readiness.ts'
import { accessActor, type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0025, milestone 3: withdraw (AC-8), the teacher's confirm (AC-10), "Min plan" and "Der du
// var med" (AC-11), the readiness gap's facts (AC-14) and the Innboks counts (AC-15).
describe.skipIf(!testEnv)('annual plan for teachers (spec 0025)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let teacherAccount: string
  let teacher: string
  let otherAccount: string
  let other: string
  let deputyAccount: string
  let deputy: string
  // 2025's plan is two years back on 2 April 2027, 2026's is last year's, 2027's this year's.
  const old = { now: new Date('2025-03-10T11:00:00Z'), id: randomUUID() }
  const last = { now: new Date('2026-03-10T11:00:00Z'), id: randomUUID() }
  const current = { now: new Date('2027-03-10T11:00:00Z'), id: randomUUID() }
  const april = new Date('2027-04-02T11:00:00Z')
  const oldLine = randomUUID()
  const lastLine = randomUUID()
  const line = randomUUID()
  const otherLine = randomUUID()
  const removedLine = randomUUID()
  const execution = randomUUID()
  const present = randomUUID()
  const otherExecution = randomUUID()
  const lastExecution = randomUUID()

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    s = await fx.school()
    leaderAccount = await fx.user()
    await fx.member({
      schoolId: s.id,
      userId: leaderAccount,
      role: 'faglig_leder',
    })
    teacherAccount = await fx.user()
    teacher = await fx.member({ schoolId: s.id, userId: teacherAccount })
    otherAccount = await fx.user()
    other = await fx.member({ schoolId: s.id, userId: otherAccount })
    deputyAccount = await fx.user()
    deputy = await fx.member({
      schoolId: s.id,
      userId: deputyAccount,
      role: 'deputy_lead',
    })
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'A', '2020-01-01')`,
      [s.id],
    )
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2020-01-01')`,
      [s.id, deputy],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const as = <T>(
    account: string,
    fn: (tx: Tx, actor: ReturnType<typeof accessActor>) => Promise<T>,
  ) =>
    withSchool(dbs.app.db, { userId: account, slug: s.slug }, (tx, scope) =>
      fn(tx, accessActor(scope)),
    ).then((r) => {
      if (!r.ok) throw new Error(r.error)
      return r.value
    })

  const lineForm = (
    id: string,
    planId: string,
    memberId: string,
    topic = 'Trinn 3',
  ) => ({
    id,
    planId,
    memberId,
    kind: 'guidance' as const,
    classCode: 'A',
    topic,
    when: 'month' as const,
    fromMonth: 3,
    toMonth: undefined,
    purpose: 'routine' as const,
    comment: undefined,
    reason: undefined,
  })

  async function planWithLine(
    at: { now: Date; id: string },
    year: number,
    lineId: string,
  ) {
    await as(leaderAccount, (tx, actor) =>
      createPlanRecord(tx, {
        schoolId: s.id,
        actor,
        now: at.now,
        form: { id: at.id, year, lockOn: `${year}-04-01` },
      }),
    )
    const added = await as(leaderAccount, (tx, actor) =>
      addPlanLineRecord(tx, {
        schoolId: s.id,
        actor,
        now: at.now,
        form: lineForm(lineId, at.id, teacher),
      }),
    )
    expect(added.ok).toBe(true)
  }

  const record = (
    at: Date,
    id: string,
    lineId: string,
    coPresentMemberId?: string,
  ) =>
    as(leaderAccount, (tx, actor) =>
      addPlanExecutionRecord(tx, {
        schoolId: s.id,
        actor,
        now: at,
        form: {
          id,
          lineId,
          doneOn: at.toISOString().slice(0, 10),
          method: 'conversation',
          note: 'Gikk gjennom trinn 3',
          coPresentMemberId,
        },
      }),
    )

  const version = async (id: string) =>
    (
      await dbs.owner.query<{ version: number }>(
        'select version from plan_execution where id = $1',
        [id],
      )
    ).rows[0]?.version ?? 0

  it('builds the three years of plans the counts read', async () => {
    await planWithLine(old, 2025, oldLine)
    await planWithLine(last, 2026, lastLine)
    await planWithLine(current, 2027, line)
    for (const [id, memberId, topic] of [
      [otherLine, other, 'Kjøring i by'],
      [removedLine, teacher, 'Fjernet'],
    ] as const) {
      const added = await as(leaderAccount, (tx, actor) =>
        addPlanLineRecord(tx, {
          schoolId: s.id,
          actor,
          now: current.now,
          form: lineForm(id, current.id, memberId, topic),
        }),
      )
      expect(added.ok).toBe(true)
    }
    const removed = await as(leaderAccount, (tx, actor) =>
      removePlanLineRecord(tx, {
        schoolId: s.id,
        actor,
        now: current.now,
        form: { lineId: removedLine, expectedVersion: 1, reason: undefined },
      }),
    )
    expect(removed.ok).toBe(true)
    expect((await record(current.now, execution, line)).ok).toBe(true)
    expect((await record(current.now, present, otherLine, deputy)).ok).toBe(
      true,
    )
    expect((await record(current.now, otherExecution, otherLine)).ok).toBe(true)
    expect((await record(last.now, lastExecution, lastLine)).ok).toBe(true)
  })

  it('withdraws with a reason under the plan lock, and a second time is an empty change (AC-8)', async () => {
    const withdraw = (expectedVersion: number, reason: string) =>
      as(leaderAccount, (tx, actor) =>
        withdrawPlanExecutionRecord(tx, {
          schoolId: s.id,
          actor,
          now: april,
          form: { executionId: otherExecution, expectedVersion, reason },
        }),
      )
    expect(await withdraw(9, 'Feil lærer')).toEqual({
      ok: false,
      error: 'stale',
    })
    expect(await withdraw(1, 'Feil lærer')).toEqual({
      ok: true,
      value: { id: otherExecution },
    })
    expect(await withdraw(1, 'Igjen')).toEqual({
      ok: true,
      value: { id: otherExecution },
    })
    const { rows } = await dbs.owner.query(
      `select withdrawn_reason, (withdrawn_at = $2) as at_now, version
       from plan_execution where id = $1`,
      [otherExecution, april],
    )
    expect(rows[0]).toEqual({
      withdrawn_reason: 'Feil lærer',
      at_now: true,
      version: 2,
    })
    const events = await dbs.owner.query(
      `select kind, reason, (created_at = $2) as at_now from plan_event
       where execution_id = $1 order by id`,
      [otherExecution, april],
    )
    expect(events.rows).toEqual([
      { kind: 'execution_added', reason: null, at_now: false },
      { kind: 'execution_withdrawn', reason: 'Feil lærer', at_now: true },
    ])
    // The teacher never withdraws: they may not lock the plan, so it is not found.
    expect(
      await as(teacherAccount, (tx, actor) =>
        withdrawPlanExecutionRecord(tx, {
          schoolId: s.id,
          actor,
          now: april,
          form: {
            executionId: execution,
            expectedVersion: 1,
            reason: 'Nei',
          },
        }),
      ),
    ).toEqual({ ok: false, error: 'not_found' })
  })

  it('lets only the line’s teacher confirm, once, with their own event (AC-10)', async () => {
    const confirm = (
      account: string,
      executionId: string,
      expectedVersion: number,
    ) =>
      as(account, (tx, actor) =>
        confirmPlanExecutionRecord(tx, {
          schoolId: s.id,
          actor,
          now: april,
          form: { executionId, expectedVersion },
        }),
      )
    // The deputy named present reads the execution, but it is not their line.
    expect(await confirm(deputyAccount, present, 1)).toEqual({
      ok: false,
      error: 'not_found',
    })
    // Another teacher does not see it at all.
    expect(await confirm(otherAccount, execution, 1)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await confirm(teacherAccount, execution, 9)).toEqual({
      ok: false,
      error: 'stale',
    })
    expect(await confirm(teacherAccount, execution, 1)).toEqual({
      ok: true,
      value: { id: execution },
    })
    expect(await confirm(teacherAccount, execution, 1)).toEqual({
      ok: true,
      value: { id: execution },
    })
    // A withdrawn one is never confirmed.
    expect(await confirm(otherAccount, otherExecution, 2)).toEqual({
      ok: false,
      error: 'execution_withdrawn',
    })
    expect(await version(execution)).toBe(2)
    const { rows } = await dbs.owner.query(
      `select e.kind, (e.created_at = $2) as at_now, e.actor_member_id,
         (x.teacher_confirmed_at = $2) as confirmed_now
       from plan_event e join plan_execution x on x.id = e.execution_id
       where e.execution_id = $1 and e.kind = 'execution_confirmed'`,
      [execution, april],
    )
    expect(rows).toEqual([
      {
        kind: 'execution_confirmed',
        at_now: true,
        actor_member_id: teacher,
        confirmed_now: true,
      },
    ])
  })

  it('reads "Min plan": own lines not removed, their executions and history, and "Der du var med" (AC-11)', async () => {
    const mine = await as(teacherAccount, (tx) =>
      readMyPlan(tx, { year: 2027, memberId: teacher }),
    )
    expect(mine.plan?.id).toBe(current.id)
    expect(mine.years).toEqual([2027, 2026, 2025])
    expect(mine.lines.map((l) => l.id)).toEqual([line])
    expect(mine.executions.map((e) => e.id)).toEqual([execution])
    expect(mine.events.map((e) => e.kind)).toEqual([
      'line_added',
      'execution_added',
      'execution_confirmed',
    ])
    expect(mine.present).toEqual([])
    expect(mine.me).toEqual({ role: 'teacher', status: 'active' })

    const deputyView = await as(deputyAccount, (tx) =>
      readMyPlan(tx, { year: 2027, memberId: deputy }),
    )
    expect(deputyView.lines).toEqual([])
    expect(deputyView.present.map((e) => [e.id, e.teacherId, e.topic])).toEqual(
      [[present, other, 'Kjøring i by']],
    )
    // Only the teacher and topic of that line: none of its history.
    expect(deputyView.events).toEqual([])

    const none = await as(otherAccount, (tx) =>
      readMyPlan(tx, { year: 2024, memberId: other }),
    )
    expect(none.plan).toBeUndefined()
    expect(none.lines).toEqual([])
  })

  it('counts overdue lines for this and last year, never two years back (AC-15)', async () => {
    // On 2 April 2027 every March line is overdue but the done ones; 2025's is too old.
    const summary = await as(leaderAccount, (tx) => overdueLineCount(tx, april))
    // 2026: lastLine has an execution, so done. 2027: line done, otherLine's only counted
    // execution is the present one, so done; the removed line never counts.
    expect(summary).toEqual({ count: 0, year: undefined })
    const withdrawn = await as(leaderAccount, (tx, actor) =>
      withdrawPlanExecutionRecord(tx, {
        schoolId: s.id,
        actor,
        now: april,
        form: {
          executionId: lastExecution,
          expectedVersion: 1,
          reason: 'Feil år',
        },
      }),
    )
    expect(withdrawn.ok).toBe(true)
    expect(
      await as(leaderAccount, (tx) => overdueLineCount(tx, april)),
    ).toEqual({ count: 1, year: 2026 })
    await dbs.owner.query(
      `update annual_plan set closed_at = $2, closed_by_member_id =
         (select id from member where school_id = $3 and role = 'faglig_leder')
       where id = $1`,
      [last.id, april, s.id],
    )
    expect(
      await as(leaderAccount, (tx) => overdueLineCount(tx, april)),
    ).toEqual({ count: 0, year: undefined })
  })

  it('counts a member’s executions to confirm on their own lines only (AC-15)', async () => {
    expect(
      await as(teacherAccount, (tx) =>
        unconfirmedCount(tx, { memberId: teacher, now: april }),
      ),
    ).toEqual({ count: 0, year: undefined })
    expect(
      await as(otherAccount, (tx) =>
        unconfirmedCount(tx, { memberId: other, now: april }),
      ),
    ).toEqual({ count: 1, year: 2027 })
    // The deputy is named present on that one, but it is not their line.
    expect(
      await as(deputyAccount, (tx) =>
        unconfirmedCount(tx, { memberId: deputy, now: april }),
      ),
    ).toEqual({ count: 0, year: undefined })
  })

  it('gives the readiness board the members with a line this year, so the gap clears (AC-14)', async () => {
    expect(
      [...(await as(leaderAccount, (tx) => planLineMembers(tx, 2027)))].sort(),
    ).toEqual([teacher, other].sort())
    expect(await as(leaderAccount, (tx) => planLineMembers(tx, 2028))).toEqual(
      [],
    )
    const board = await as(leaderAccount, async (tx) =>
      readiness(
        (await readReadinessFacts(tx, { year: 2027 })).facts,
        '2027-04-02',
      ),
    )
    const gapped = board.people
      .filter((p) => p.gaps.some((g) => g.kind === 'plan_line_missing'))
      .map((p) => p.memberId)
    expect(gapped).toEqual([deputy])
  })
})
