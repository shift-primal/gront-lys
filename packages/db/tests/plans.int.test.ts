import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  createPlanRecord,
  readPlan,
} from '../src/plans.ts'
import { accessActor, type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0025, milestone 1: create a plan, add a line, record an execution (AC-1, AC-3, AC-7,
// AC-18), what each role reads (AC-11, AC-17), and the database's own guards (AC-5, AC-17).
describe.skipIf(!testEnv)('annual plan (spec 0025)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  let teacher: string
  let otherAccount: string
  let other: string
  let deputyAccount: string
  let deputy: string
  let officeAccount: string
  let office: string
  const now = new Date('2026-03-10T11:00:00Z')
  const planId = randomUUID()
  const lineId = randomUUID()
  const otherLineId = randomUUID()
  const executionId = randomUUID()

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    s = await fx.school()
    leaderAccount = await fx.user()
    leader = await fx.member({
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
    officeAccount = await fx.user()
    office = await fx.member({
      schoolId: s.id,
      userId: officeAccount,
      role: 'office',
    })
    for (const code of ['A', 'B']) {
      await dbs.owner.query(
        `insert into class_offered (school_id, class_code, offered_from)
         values ($1, $2, '2020-01-01')`,
        [s.id, code],
      )
    }
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2025-01-01')`,
      [s.id, deputy],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function as<T>(account: string, fn: (tx: Tx) => Promise<T>) {
    const result = await withSchool(
      dbs.app.db,
      { userId: account, slug: s.slug },
      fn,
    )
    if (!result.ok) throw new Error(result.error)
    return result.value
  }

  const asLeader = <T>(
    fn: (tx: Tx, actor: ReturnType<typeof accessActor>) => Promise<T>,
  ) =>
    withSchool(
      dbs.app.db,
      { userId: leaderAccount, slug: s.slug },
      (tx, scope) => fn(tx, accessActor(scope)),
    ).then((r) => {
      if (!r.ok) throw new Error(r.error)
      return r.value
    })

  async function stateAs(account: string, statement: ReturnType<typeof sql>) {
    try {
      await as(account, (tx) => tx.execute(statement))
      return 'ok'
    } catch (error) {
      return sqlState(Promise.reject(error))
    }
  }

  const lineForm = (id: string, memberId: string) => ({
    id,
    planId,
    memberId,
    kind: 'guidance' as const,
    classCode: 'A',
    topic: 'Trinn 3',
    when: 'month' as const,
    fromMonth: 3,
    toMonth: undefined,
    purpose: 'routine' as const,
    comment: 'Ny på MC',
    reason: undefined,
  })

  const create = (id: string, year = 2026) =>
    asLeader((tx, actor) =>
      createPlanRecord(tx, {
        schoolId: s.id,
        actor,
        now,
        form: { id, year, lockOn: '2026-04-01', method: 'Samtale hver vår' },
      }),
    )

  it('creates the plan with plan_created and method_saved stamped with now, once per year (AC-1, AC-18)', async () => {
    expect(await create(planId)).toEqual({
      ok: true,
      value: { id: planId, year: 2026, replayed: false },
    })
    // The same form again answers with the first plan.
    expect(await create(planId)).toEqual({
      ok: true,
      value: { id: planId, year: 2026, replayed: true },
    })
    expect(await create(randomUUID())).toEqual({
      ok: false,
      error: 'plan_exists',
    })
    const { rows } = await dbs.owner.query(
      `select kind, created_at, actor_member_id, body from plan_event
       where plan_id = $1 order by kind`,
      [planId],
    )
    expect(rows).toEqual([
      {
        kind: 'method_saved',
        created_at: now,
        actor_member_id: leader,
        body: { method: { from: null, to: 'Samtale hver vår' } },
      },
      {
        kind: 'plan_created',
        created_at: now,
        actor_member_id: leader,
        body: { year: 2026, lockOn: '2026-04-01' },
      },
    ])
  })

  it('adds a line once, only for a planned teacher and an offered class (AC-3, AC-18)', async () => {
    const add = (form: ReturnType<typeof lineForm>) =>
      asLeader((tx, actor) =>
        addPlanLineRecord(tx, { schoolId: s.id, actor, now, form }),
      )
    expect(await add(lineForm(lineId, teacher))).toEqual({
      ok: true,
      value: { id: lineId, replayed: false },
    })
    expect(await add(lineForm(lineId, teacher))).toEqual({
      ok: true,
      value: { id: lineId, replayed: true },
    })
    // The same id for another teacher is not a repeat.
    expect(await add(lineForm(lineId, other))).toEqual({
      ok: false,
      error: 'id_conflict',
    })
    expect(await add(lineForm(randomUUID(), office))).toEqual({
      ok: false,
      error: 'member_not_planned',
    })
    expect(await add(lineForm(randomUUID(), leader))).toEqual({
      ok: false,
      error: 'member_not_planned',
    })
    expect(
      await add({ ...lineForm(randomUUID(), teacher), classCode: 'C' }),
    ).toEqual({ ok: false, error: 'invalid_class' })
    expect(
      await add({ ...lineForm(otherLineId, other), classCode: 'B' }),
    ).toMatchObject({ ok: true })
    const { rows } = await dbs.owner.query(
      'select period_start::text, period_end::text, source from plan_line where id = $1',
      [lineId],
    )
    expect(rows).toEqual([
      {
        period_start: '2026-03-01',
        period_end: '2026-03-31',
        source: 'by_hand',
      },
    ])
  })

  it('records an execution naming the area holder present, once (AC-7, AC-18)', async () => {
    const record = (form: {
      id: string
      lineId: string
      coPresentMemberId?: string
      doneOn?: string
    }) =>
      asLeader((tx, actor) =>
        addPlanExecutionRecord(tx, {
          schoolId: s.id,
          actor,
          now,
          form: {
            method: 'conversation',
            note: 'Gikk gjennom kjøring i by',
            doneOn: '2026-03-09',
            coPresentMemberId: undefined,
            ...form,
          },
        }),
      )
    expect(
      await record({ id: executionId, lineId, coPresentMemberId: deputy }),
    ).toEqual({ ok: true, value: { id: executionId, replayed: false } })
    expect(
      await record({ id: executionId, lineId, coPresentMemberId: deputy }),
    ).toEqual({ ok: true, value: { id: executionId, replayed: true } })
    expect(
      await record({ id: randomUUID(), lineId, coPresentMemberId: other }),
    ).toEqual({ ok: false, error: 'co_present_invalid' })
    // Class B has no deputy area, so nobody may be named present on that line.
    expect(
      await record({
        id: randomUUID(),
        lineId: otherLineId,
        coPresentMemberId: deputy,
      }),
    ).toEqual({ ok: false, error: 'co_present_invalid' })
    expect(
      await record({ id: randomUUID(), lineId, doneOn: '2026-03-11' }),
    ).toEqual({ ok: false, error: 'date_in_future' })
    const { rows } = await dbs.owner.query(
      'select performed_by_member_id, co_present_member_id from plan_execution where id = $1',
      [executionId],
    )
    expect(rows).toEqual([
      { performed_by_member_id: leader, co_present_member_id: deputy },
    ])
  })

  it('reads the whole plan for the leader, with the people and the area holders', async () => {
    const read = await asLeader((tx) => readPlan(tx, { year: 2026 }))
    expect(read.plan?.id).toBe(planId)
    expect(read.years).toEqual([2026])
    expect(read.lines.map((l) => l.id).sort()).toEqual(
      [lineId, otherLineId].sort(),
    )
    expect(read.executions.map((e) => e.id)).toEqual([executionId])
    expect(read.people.map((p) => p.id)).toEqual(
      expect.arrayContaining([teacher, other, deputy, leader]),
    )
    expect(read.people.map((p) => p.id)).not.toContain(office)
    expect(read.holders).toEqual({ mc: deputy })
    expect(read.classes.map((c) => c.code)).toEqual(['A', 'B'])
    const none = await asLeader((tx) => readPlan(tx, { year: 2025 }))
    expect(none.plan).toBe(undefined)
    expect(none.lines).toEqual([])
  })

  it('lets a teacher read only their own lines, and a deputy named present only that execution and its line (AC-11, AC-17)', async () => {
    const lines = (account: string) =>
      as(account, async (tx) =>
        (
          await tx.execute<{ id: string }>(
            sql`select id from plan_line order by id`,
          )
        ).rows.map((r) => r.id),
      )
    const count = (account: string, table: string) =>
      as(account, async (tx) =>
        Number(
          (
            await tx.execute<{ n: string }>(
              sql.raw(`select count(*) as n from ${table}`),
            )
          ).rows[0]?.n,
        ),
      )
    expect(await lines(teacherAccount)).toEqual([lineId])
    expect(await lines(otherAccount)).toEqual([otherLineId])
    expect(await lines(deputyAccount)).toEqual([lineId])
    expect(await lines(officeAccount)).toEqual([])
    expect(await count(teacherAccount, 'plan_execution')).toBe(1)
    expect(await count(otherAccount, 'plan_execution')).toBe(0)
    expect(await count(deputyAccount, 'plan_execution')).toBe(1)
    expect(await count(teacherAccount, 'annual_plan')).toBe(1)
    expect(await count(officeAccount, 'annual_plan')).toBe(0)
    // Events of their own line, never the plan's own (the method text).
    expect(await count(teacherAccount, 'plan_event')).toBe(2)
    expect(await count(otherAccount, 'plan_event')).toBe(1)
    expect(await count(deputyAccount, 'plan_event')).toBe(1)
    expect(await count(leaderAccount, 'plan_event')).toBe(5)
  })

  it('refuses every plan write but the confirm to anyone but the leader (AC-17)', async () => {
    expect(
      await stateAs(
        teacherAccount,
        sql`insert into annual_plan (school_id, year, lock_on) values (${s.id}, 2027, '2027-01-15')`,
      ),
    ).toBe('42501')
    expect(
      await stateAs(
        teacherAccount,
        sql`update plan_line set topic = 'Endret' where id = ${lineId}`,
      ),
    ).toBe('ok')
    const [topic] = (
      await dbs.owner.query('select topic from plan_line where id = $1', [
        lineId,
      ])
    ).rows
    // The update matched no row the teacher may change.
    expect(topic).toEqual({ topic: 'Trinn 3' })
    // The note is never updated by the app role, not even by the leader.
    expect(
      await stateAs(
        leaderAccount,
        sql`update plan_execution set note = 'Endret' where id = ${executionId}`,
      ),
    ).toBe('42501')
    // The teacher may not withdraw, and the leader may not confirm.
    expect(
      await stateAs(
        teacherAccount,
        sql`update plan_execution set withdrawn_at = now(), withdrawn_reason = 'Feil' where id = ${executionId}`,
      ),
    ).toBe('42501')
    expect(
      await stateAs(
        leaderAccount,
        sql`update plan_execution set teacher_confirmed_at = now() where id = ${executionId}`,
      ),
    ).toBe('42501')
    // Only as the acting member: the leader cannot record a guidance in another's name.
    expect(
      await stateAs(
        leaderAccount,
        sql`insert into plan_execution (school_id, line_id, done_on, method, note, performed_by_member_id)
            values (${s.id}, ${lineId}, '2026-03-01', 'other', 'Ikke meg', ${other})`,
      ),
    ).toBe('23514')
    // A line for an office member never exists.
    expect(
      await stateAs(
        leaderAccount,
        sql`insert into plan_line (school_id, plan_id, member_id, kind, topic, period_start, period_end, purpose, source, added_on)
            values (${s.id}, ${planId}, ${office}, 'guidance', 'Kontor', '2026-05-01', '2026-05-31', 'routine', 'by_hand', '2026-05-01')`,
      ),
    ).toBe('23514')
  })

  it('lets the line teacher confirm once, with their own event, and nobody else (AC-10, AC-17)', async () => {
    expect(
      await stateAs(
        otherAccount,
        sql`update plan_execution set teacher_confirmed_at = now() where id = ${executionId}`,
      ),
    ).toBe('ok')
    expect(
      (
        await dbs.owner.query(
          'select teacher_confirmed_at from plan_execution where id = $1',
          [executionId],
        )
      ).rows[0],
    ).toEqual({ teacher_confirmed_at: null })
    expect(
      await stateAs(
        teacherAccount,
        sql`update plan_execution set teacher_confirmed_at = ${now} where id = ${executionId}`,
      ),
    ).toBe('ok')
    expect(
      await stateAs(
        teacherAccount,
        sql`update plan_execution set teacher_confirmed_at = ${new Date()} where id = ${executionId}`,
      ),
    ).toBe('42501')
    expect(
      await stateAs(
        teacherAccount,
        sql`insert into plan_event (school_id, created_at, plan_id, line_id, execution_id, kind, actor_member_id)
            values (${s.id}, ${now}, ${planId}, ${lineId}, ${executionId}, 'execution_confirmed', ${teacher})`,
      ),
    ).toBe('ok')
    expect(
      await stateAs(
        teacherAccount,
        sql`insert into plan_event (school_id, created_at, plan_id, line_id, kind, actor_member_id)
            values (${s.id}, ${now}, ${planId}, ${lineId}, 'line_removed', ${teacher})`,
      ),
    ).toBe('42501')
  })

  it('keeps the history append only, on every role, and redacts it only through app_redact_plan_event (AC-5)', async () => {
    const [added] = (
      await dbs.owner.query(
        `select id from plan_event where execution_id = $1 and kind = 'execution_added'`,
        [executionId],
      )
    ).rows as { id: string }[]
    const eventId = added?.id ?? ''
    expect(
      await sqlState(
        dbs.owner.query(`update plan_event set reason = 'x' where id = $1`, [
          eventId,
        ]),
      ),
    ).toBe('23514')
    expect(
      await sqlState(
        dbs.owner.query('delete from plan_event where id = $1', [eventId]),
      ),
    ).toBe('23514')
    expect(
      await stateAs(
        leaderAccount,
        sql`update plan_event set body = null where id = ${eventId}`,
      ),
    ).toBe('42501')
    const redact = sql`select app_redact_plan_event(${eventId}::uuid, 'Navn på elev', ${now}::timestamptz)`
    expect(await stateAs(teacherAccount, redact)).toBe('42501')
    expect(await stateAs(leaderAccount, redact)).toBe('ok')
    const event = (
      await dbs.owner.query(
        'select body, reason, redacted_at, redacted_by_member_id, redaction_reason from plan_event where id = $1',
        [eventId],
      )
    ).rows[0]
    expect(event).toEqual({
      body: null,
      reason: null,
      redacted_at: now,
      redacted_by_member_id: leader,
      redaction_reason: 'Navn på elev',
    })
    expect(
      (
        await dbs.owner.query('select note from plan_execution where id = $1', [
          executionId,
        ])
      ).rows[0],
    ).toEqual({ note: '[Fjernet]' })
    // A second redaction is refused by the trigger.
    expect(await stateAs(leaderAccount, redact)).toBe('23514')
  })

  it('redacts a line_added event and replaces the live text only where it still holds it (AC-5)', async () => {
    const [added] = (
      await dbs.owner.query(
        `select id from plan_event where line_id = $1 and kind = 'line_added'`,
        [lineId],
      )
    ).rows as { id: string }[]
    expect(
      await stateAs(
        leaderAccount,
        sql`update plan_line set topic = 'Trinn 4' where id = ${lineId}`,
      ),
    ).toBe('ok')
    expect(
      await stateAs(
        leaderAccount,
        sql`select app_redact_plan_event(${added?.id ?? ''}::uuid, 'Feil', ${now}::timestamptz)`,
      ),
    ).toBe('ok')
    expect(
      (
        await dbs.owner.query(
          'select topic, comment from plan_line where id = $1',
          [lineId],
        )
      ).rows[0],
    ).toEqual({ topic: 'Trinn 4', comment: '[Fjernet]' })
  })

  it('answers id_conflict when a plan or an execution id is used for something else (AC-18)', async () => {
    expect(await create(planId, 2027)).toEqual({
      ok: false,
      error: 'id_conflict',
    })
    const moved = await asLeader((tx, actor) =>
      addPlanExecutionRecord(tx, {
        schoolId: s.id,
        actor,
        now,
        form: {
          id: executionId,
          lineId: otherLineId,
          doneOn: '2026-03-09',
          method: 'conversation',
          note: 'Samme id, annen linje',
          coPresentMemberId: undefined,
        },
      }),
    )
    expect(moved).toEqual({ ok: false, error: 'id_conflict' })
  })

  it('keeps a removed line removed, and lets an office member keep old lines (AC-6)', async () => {
    expect(
      await stateAs(
        leaderAccount,
        sql`update plan_line set removed_at = ${now} where id = ${otherLineId}`,
      ),
    ).toBe('ok')
    expect(
      await stateAs(
        leaderAccount,
        sql`update plan_line set removed_at = null where id = ${otherLineId}`,
      ),
    ).toBe('23514')
    // The role check is on insert only: a line of someone later made office can still change.
    await dbs.owner.query("update member set role = 'office' where id = $1", [
      other,
    ])
    try {
      expect(
        await stateAs(
          leaderAccount,
          sql`update plan_line set comment = 'Ny stilling' where id = ${otherLineId}`,
        ),
      ).toBe('ok')
    } finally {
      await dbs.owner.query(
        "update member set role = 'teacher' where id = $1",
        [other],
      )
    }
  })
})
