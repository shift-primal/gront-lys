import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  changePlanLineRecord,
  createPlanRecord,
  movePlanLockRecord,
  readPlan,
  readSuggestions,
  redactPlanEventRecord,
  removePlanLineRecord,
  savePlanMethodRecord,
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

// Spec 0025, milestone 2: suggested lines (AC-2), the lock date and reasons (AC-4), the history
// and redaction (AC-5), changing and removing a line (AC-6), conflicts and repeats (AC-18), and
// issue 167's guards on milestone 1's tables.
describe.skipIf(!testEnv)('annual plan edits (spec 0025)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let veteran: string
  let newcomer: string
  let leaver: string
  const topics = {
    newTeacher: 'Oppfølging av ny lærer',
    routine: 'Årlig oppfølging',
  }
  const topicsOf = { topics }
  // 2026: last year's plan, made in March; 2027's, made in December, once next year's plan
  // opens (spec 0033, AC-7).
  const march = new Date('2026-03-10T11:00:00Z')
  const december = new Date('2026-12-05T11:00:00Z')
  const lastPlan = randomUUID()
  const lastLine = randomUUID()
  const leaverLine = randomUUID()
  const plan = randomUUID()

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
    veteran = await fx.member({ schoolId: s.id, userId: await fx.user() })
    newcomer = await fx.member({ schoolId: s.id, userId: await fx.user() })
    leaver = await fx.member({ schoolId: s.id, userId: await fx.user() })
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'B', '2020-01-01')`,
      [s.id],
    )
    await dbs.owner.query(
      `insert into teacher_profile (school_id, member_id, employed_from)
       values ($1, $2, '2019-08-01'), ($1, $3, '2026-12-10')`,
      [s.id, veteran, newcomer],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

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

  async function leaderState(statement: ReturnType<typeof sql>) {
    try {
      await asLeader((tx) => tx.execute(statement))
      return 'ok'
    } catch (error) {
      return sqlState(Promise.reject(error))
    }
  }

  const lineForm = (id: string, planId: string, memberId: string) => ({
    id,
    planId,
    memberId,
    kind: 'control' as const,
    classCode: 'B',
    topic: 'Trinn 3',
    when: 'months' as const,
    fromMonth: 2,
    toMonth: 4,
    purpose: 'follow_up' as const,
    comment: 'Ny på B',
    reason: undefined,
  })

  const addLineAt = (now: Date, form: ReturnType<typeof lineForm>) =>
    asLeader((tx, actor) =>
      addPlanLineRecord(tx, { schoolId: s.id, actor, now, form }),
    )

  const lineRow = async (id: string) =>
    (
      await dbs.owner.query(
        'select topic, comment, class_code, period_end::text, removed_at, version from plan_line where id = $1',
        [id],
      )
    ).rows[0]

  const eventsOf = async (lineId: string) =>
    (
      await dbs.owner.query(
        'select kind, body, reason from plan_event where line_id = $1 order by id',
        [lineId],
      )
    ).rows

  it('suggests last year’s lines and a line per teacher without one, and writes only the kept ones (AC-1, AC-2)', async () => {
    const made = await asLeader((tx, actor) =>
      createPlanRecord(tx, {
        schoolId: s.id,
        actor,
        now: march,
        form: { id: lastPlan, year: 2026, lockOn: '2026-04-01' },
      }),
    )
    expect(made.ok).toBe(true)
    expect(
      (await addLineAt(march, lineForm(lastLine, lastPlan, veteran))).ok,
    ).toBe(true)
    expect(
      (await addLineAt(march, lineForm(leaverLine, lastPlan, leaver))).ok,
    ).toBe(true)
    await dbs.owner.query(
      `insert into teacher_profile (school_id, member_id, employment_status, employed_to)
       values ($1, $2, 'left', '2026-10-31')`,
      [s.id, leaver],
    )

    const suggested = await asLeader((tx) =>
      readSuggestions(tx, { year: 2027, now: december, ...topicsOf }),
    )
    expect(
      suggested.map((l) => [
        l.key,
        l.memberId,
        l.periodStart,
        l.periodEnd,
        l.source,
      ]),
    ).toEqual([
      [
        `last_year:${lastLine}`,
        veteran,
        '2027-02-01',
        '2027-04-30',
        'last_year',
      ],
      [
        `member:${newcomer}`,
        newcomer,
        '2027-01-01',
        '2027-01-31',
        'new_teacher',
      ],
    ])

    const created = await asLeader((tx, actor) =>
      createPlanRecord(tx, {
        schoolId: s.id,
        actor,
        now: december,
        topics,
        form: {
          id: plan,
          year: 2027,
          lockOn: '2027-01-15',
          // The newcomer's suggestion was unticked.
          keep: [`last_year:${lastLine}`, 'last_year:unknown'],
        },
      }),
    )
    expect(created).toEqual({
      ok: true,
      value: { id: plan, year: 2027, replayed: false },
    })
    const lines = (
      await dbs.owner.query(
        'select id, member_id, kind, class_code, topic, period_start::text, source, comment from plan_line where plan_id = $1',
        [plan],
      )
    ).rows
    expect(lines).toEqual([
      {
        id: expect.any(String),
        member_id: veteran,
        kind: 'control',
        class_code: 'B',
        topic: 'Trinn 3',
        period_start: '2027-02-01',
        source: 'last_year',
        comment: null,
      },
    ])
    expect(await eventsOf(lines[0].id)).toEqual([
      {
        kind: 'line_added',
        body: expect.objectContaining({
          topic: 'Trinn 3',
          source: 'last_year',
        }),
        reason: null,
      },
    ])
  })

  it('changes a line freely on the lock date, and only with a reason the day after (AC-4, AC-5, AC-6)', async () => {
    const line = randomUUID()
    expect((await addLineAt(december, lineForm(line, plan, veteran))).ok).toBe(
      true,
    )
    const change = (now: Date, over: Record<string, unknown>) =>
      asLeader((tx, actor) =>
        changePlanLineRecord(tx, {
          schoolId: s.id,
          actor,
          now,
          form: {
            ...lineForm(line, plan, veteran),
            lineId: line,
            expectedVersion: 1,
            ...over,
          },
        }),
      )
    const lockDay = new Date('2027-01-15T11:00:00Z')
    const dayAfter = new Date('2027-01-16T11:00:00Z')
    expect(await change(lockDay, { topic: 'Kjøring i by' })).toEqual({
      ok: true,
      value: { id: line },
    })
    expect(await change(dayAfter, { expectedVersion: 2, toMonth: 6 })).toEqual({
      ok: false,
      error: 'reason_required',
    })
    // A second tab still on version 1 is stale, and writes nothing.
    expect(await change(dayAfter, { toMonth: 6, reason: 'Utsatt' })).toEqual({
      ok: false,
      error: 'stale',
    })
    expect(
      await change(dayAfter, {
        expectedVersion: 2,
        toMonth: 6,
        topic: 'Kjøring i by',
        reason: 'Utsatt',
      }),
    ).toEqual({ ok: true, value: { id: line } })
    expect(await lineRow(line)).toEqual(
      expect.objectContaining({
        topic: 'Kjøring i by',
        period_end: '2027-06-30',
        version: 3,
      }),
    )
    expect(await eventsOf(line)).toEqual([
      expect.objectContaining({ kind: 'line_added', reason: null }),
      {
        kind: 'line_changed',
        body: { topic: { from: 'Trinn 3', to: 'Kjøring i by' } },
        reason: null,
      },
      {
        kind: 'line_changed',
        body: {
          periodStart: { from: '2027-02-01', to: '2027-02-01' },
          periodEnd: { from: '2027-04-30', to: '2027-06-30' },
        },
        reason: 'Utsatt',
      },
    ])
  })

  it('removes a line with a reason after the lock, never one something counts on (AC-6)', async () => {
    const counted = randomUUID()
    const free = randomUUID()
    const january = new Date('2027-01-10T11:00:00Z')
    expect(
      (await addLineAt(january, lineForm(counted, plan, newcomer))).ok,
    ).toBe(true)
    expect((await addLineAt(january, lineForm(free, plan, newcomer))).ok).toBe(
      true,
    )
    const execution = await asLeader((tx, actor) =>
      addPlanExecutionRecord(tx, {
        schoolId: s.id,
        actor,
        now: january,
        form: {
          id: randomUUID(),
          lineId: counted,
          doneOn: '2027-01-08',
          method: 'conversation',
          note: 'Gikk gjennom trinn 2',
          coPresentMemberId: undefined,
        },
      }),
    )
    expect(execution.ok).toBe(true)
    const remove = (lineId: string, reason?: string) =>
      asLeader((tx, actor) =>
        removePlanLineRecord(tx, {
          schoolId: s.id,
          actor,
          now: new Date('2027-02-01T11:00:00Z'),
          form: { lineId, expectedVersion: 1, reason },
        }),
      )
    expect(await remove(counted, 'Feil lærer')).toEqual({
      ok: false,
      error: 'line_has_execution',
    })
    expect(await remove(free)).toEqual({ ok: false, error: 'reason_required' })
    expect(await remove(free, 'Dobbel linje')).toEqual({
      ok: true,
      value: { id: free },
    })
    expect((await lineRow(free))?.removed_at).toEqual(
      new Date('2027-02-01T11:00:00Z'),
    )
    expect(await remove(free, 'Igjen')).toEqual({
      ok: false,
      error: 'line_removed',
    })
  })

  it('moves the lock date only before it passes, and saves the method with a reason after it (AC-4)', async () => {
    const version = async () =>
      (
        await dbs.owner.query(
          'select version, lock_on::text, method from annual_plan where id = $1',
          [plan],
        )
      ).rows[0]
    const before = await version()
    const move = (now: Date, lockOn: string, expectedVersion: number) =>
      asLeader((tx, actor) =>
        movePlanLockRecord(tx, {
          schoolId: s.id,
          actor,
          now,
          form: { planId: plan, expectedVersion, lockOn },
        }),
      )
    expect(
      await move(
        new Date('2026-12-01T11:00:00Z'),
        '2027-02-01',
        before.version,
      ),
    ).toEqual({ ok: true, value: { id: plan } })
    expect(
      await move(
        new Date('2027-02-02T11:00:00Z'),
        '2027-03-01',
        before.version + 1,
      ),
    ).toEqual({ ok: false, error: 'plan_locked' })
    const save = (reason: string | undefined, expectedVersion: number) =>
      asLeader((tx, actor) =>
        savePlanMethodRecord(tx, {
          schoolId: s.id,
          actor,
          now: new Date('2027-02-02T11:00:00Z'),
          form: {
            planId: plan,
            expectedVersion,
            method: 'Ny lærer: hver måned. Erfaren: hvert halvår.',
            reason,
          },
        }),
      )
    expect(await save(undefined, before.version + 1)).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(await save('Ny rutine', before.version)).toEqual({
      ok: false,
      error: 'stale',
    })
    expect(await save('Ny rutine', before.version + 1)).toEqual({
      ok: true,
      value: { id: plan },
    })
    expect(await version()).toEqual({
      version: before.version + 2,
      lock_on: '2027-02-01',
      method: 'Ny lærer: hver måned. Erfaren: hvert halvår.',
    })
    const planEvents = (
      await dbs.owner.query(
        `select kind, body, reason from plan_event
         where plan_id = $1 and line_id is null order by id`,
        [plan],
      )
    ).rows
    expect(planEvents.map((e) => [e.kind, e.reason])).toEqual([
      ['plan_created', null],
      ['lock_moved', null],
      ['method_saved', 'Ny rutine'],
    ])
  })

  it('reads the history with the plan, in the order it was written (AC-5)', async () => {
    const read = await asLeader((tx) => readPlan(tx, { year: 2027 }))
    expect(read.events.length).toBeGreaterThan(5)
    expect(read.events.map((e) => e.id)).toEqual(
      [...read.events.map((e) => e.id)].sort(),
    )
    expect(read.events[0]?.kind).toBe('plan_created')
    // Everyone a history line names is among the people, the leader too.
    expect(read.people.some((p) => p.id === leader)).toBe(true)
  })

  it('redacts a change and replaces the live text it set, once, and never an event without text (AC-5)', async () => {
    const line = randomUUID()
    expect((await addLineAt(december, lineForm(line, plan, veteran))).ok).toBe(
      true,
    )
    const changed = await asLeader((tx, actor) =>
      changePlanLineRecord(tx, {
        schoolId: s.id,
        actor,
        now: december,
        form: {
          ...lineForm(line, plan, veteran),
          lineId: line,
          expectedVersion: 1,
          comment: 'Elevens navn her',
        },
      }),
    )
    expect(changed.ok).toBe(true)
    const [event] = (
      await dbs.owner.query(
        `select id from plan_event where line_id = $1 and kind = 'line_changed'`,
        [line],
      )
    ).rows as { id: string }[]
    const [created] = (
      await dbs.owner.query(
        `select id from plan_event where plan_id = $1 and kind = 'plan_created'`,
        [plan],
      )
    ).rows as { id: string }[]
    const redact = (eventId: string) =>
      asLeader((tx, actor) =>
        redactPlanEventRecord(tx, {
          schoolId: s.id,
          actor,
          now: december,
          form: { eventId, reason: 'Navn på elev' },
        }),
      )
    expect(await redact(event?.id ?? '')).toEqual({
      ok: true,
      value: { id: event?.id },
    })
    expect((await lineRow(line))?.comment).toBe('[Fjernet]')
    expect(await redact(event?.id ?? '')).toEqual({
      ok: false,
      error: 'already_redacted',
    })
    expect(await redact(created?.id ?? '')).toEqual({
      ok: false,
      error: 'not_redactable',
    })
    expect(await redact(randomUUID())).toEqual({
      ok: false,
      error: 'not_found',
    })
  })

  it('answers id_conflict for a line form id sent again with other content (AC-18, issue 167)', async () => {
    const line = randomUUID()
    expect((await addLineAt(december, lineForm(line, plan, veteran))).ok).toBe(
      true,
    )
    expect(await addLineAt(december, lineForm(line, plan, veteran))).toEqual({
      ok: true,
      value: { id: line, replayed: true },
    })
    expect(
      await addLineAt(december, {
        ...lineForm(line, plan, veteran),
        topic: 'Annet',
      }),
    ).toEqual({ ok: false, error: 'id_conflict' })
    // The method saved after the plan was made is not part of its form, so the form sent again
    // is still a repeat.
    expect(
      await asLeader((tx, actor) =>
        createPlanRecord(tx, {
          schoolId: s.id,
          actor,
          now: december,
          form: { id: plan, year: 2027, lockOn: '2027-01-15' },
        }),
      ),
    ).toEqual({ ok: true, value: { id: plan, year: 2027, replayed: true } })
    // A plan form sent again with another lock date is another plan.
    expect(
      await asLeader((tx, actor) =>
        createPlanRecord(tx, {
          schoolId: s.id,
          actor,
          now: december,
          form: { id: plan, year: 2027, lockOn: '2027-03-01' },
        }),
      ),
    ).toEqual({ ok: false, error: 'id_conflict' })
  })

  it('compares a repeated plan form with the method it wrote, nothing once that is redacted (AC-18)', async () => {
    const id = randomUUID()
    // A year no other test makes a plan for, made the December before.
    const now = new Date('2030-12-05T11:00:00Z')
    const form = {
      id,
      year: 2031,
      lockOn: '2031-01-15',
      method: 'Samtale hvert halvår.',
    }
    const create = (sent: typeof form | Omit<typeof form, 'method'>) =>
      asLeader((tx, actor) =>
        createPlanRecord(tx, { schoolId: s.id, actor, now, form: sent }),
      )
    expect(await create(form)).toEqual({
      ok: true,
      value: { id, year: 2031, replayed: false },
    })
    expect(await create({ ...form, method: 'Annet' })).toEqual({
      ok: false,
      error: 'id_conflict',
    })
    expect(await create({ id, year: 2031, lockOn: '2031-01-15' })).toEqual({
      ok: false,
      error: 'id_conflict',
    })
    const [method] = (
      await dbs.owner.query(
        `select id from plan_event where plan_id = $1 and kind = 'method_saved'`,
        [id],
      )
    ).rows as { id: string }[]
    expect(
      await asLeader((tx, actor) =>
        redactPlanEventRecord(tx, {
          schoolId: s.id,
          actor,
          now,
          form: { eventId: method?.id ?? '', reason: 'Navn' },
        }),
      ),
    ).toEqual({ ok: true, value: { id: method?.id } })
    expect(await create(form)).toEqual({
      ok: true,
      value: { id, year: 2031, replayed: true },
    })
  })

  it('answers the loser of two raced redactions as already redacted (AC-5)', async () => {
    const line = randomUUID()
    expect((await addLineAt(december, lineForm(line, plan, veteran))).ok).toBe(
      true,
    )
    const [added] = (
      await dbs.owner.query(
        `select id from plan_event where line_id = $1 and kind = 'line_added'`,
        [line],
      )
    ).rows as { id: string }[]
    const redact = () =>
      asLeader((tx, actor) =>
        redactPlanEventRecord(tx, {
          schoolId: s.id,
          actor,
          now: december,
          form: { eventId: added?.id ?? '', reason: 'Navn' },
        }),
      )
    const answers = await Promise.all([redact(), redact()])
    expect(answers.map((a) => (a.ok ? 'ok' : a.error)).sort()).toEqual([
      'already_redacted',
      'ok',
    ])
  })

  it('answers a repeat that raced the first write with the first line (AC-18, issue 167)', async () => {
    const line = randomUUID()
    const form = lineForm(line, plan, veteran)
    const answers = await Promise.all([
      addLineAt(december, form),
      addLineAt(december, form),
    ])
    expect(answers.map((a) => a.ok && a.value.replayed).sort()).toEqual([
      false,
      true,
    ])
    expect(
      (
        await dbs.owner.query(
          `select count(*)::int as n from plan_event where line_id = $1`,
          [line],
        )
      ).rows[0],
    ).toEqual({ n: 1 })
  })

  it('refuses a history line naming a line of another plan or an execution of another line (issue 167)', async () => {
    const insert = (lineId: string, executionId: string | null) =>
      sqlState(
        dbs.owner.query(
          `insert into plan_event (school_id, plan_id, line_id, execution_id, kind, actor_member_id, created_at)
           values ($1, $2, $3, $4, 'line_changed', $5, now())`,
          [s.id, plan, lineId, executionId, leader],
        ),
      )
    // lastLine is on last year's plan.
    expect(await insert(lastLine, null)).toBe('23503')
    const [execution] = (
      await dbs.owner.query(
        `select e.id, e.line_id from plan_execution e
         join plan_line l on l.id = e.line_id where l.plan_id = $1`,
        [plan],
      )
    ).rows as { id: string; line_id: string }[]
    const [otherLine] = (
      await dbs.owner.query(
        'select id from plan_line where plan_id = $1 and id <> $2 limit 1',
        [plan, execution?.line_id],
      )
    ).rows as { id: string }[]
    expect(await insert(otherLine?.id ?? '', execution?.id ?? '')).toBe('23503')
    expect(
      await sqlState(
        dbs.owner.query(
          `insert into plan_event (school_id, plan_id, execution_id, kind, actor_member_id, created_at)
           values ($1, $2, $3, 'execution_confirmed', $4, now())`,
          [s.id, plan, execution?.id, leader],
        ),
      ),
    ).toBe('23514')
  })

  it('lets the leader withdraw an execution once, through the guard (AC-8, issue 167)', async () => {
    const [execution] = (
      await dbs.owner.query(
        `select e.id from plan_execution e
         join plan_line l on l.id = e.line_id where l.plan_id = $1`,
        [plan],
      )
    ).rows as { id: string }[]
    const withdraw = sql`update plan_execution set withdrawn_at = ${december}, withdrawn_reason = 'Feil linje' where id = ${execution?.id ?? ''}`
    expect(await leaderState(withdraw)).toBe('ok')
    // The same values again change nothing; another reason is a second withdrawal.
    expect(await leaderState(withdraw)).toBe('ok')
    expect(
      await leaderState(
        sql`update plan_execution set withdrawn_reason = 'Annen grunn' where id = ${execution?.id ?? ''}`,
      ),
    ).toBe('42501')
    expect(
      await leaderState(
        sql`update plan_execution set teacher_confirmed_at = ${december} where id = ${execution?.id ?? ''}`,
      ),
    ).toBe('42501')
  })
})
