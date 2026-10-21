import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  closePlanRecord,
  confirmPlanExecutionRecord,
  createPlanRecord,
  overdueLineCount,
  redactPlanEventRecord,
  removePlanLineRecord,
  reopenPlanRecord,
} from '../src/plans.ts'
import { accessActor, type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0025, milestone 4 (AC-16): closing the year with a reason per line never carried out,
// checked against the lines under the plan's row lock, the frozen plan, and reopening.
describe.skipIf(!testEnv)('closing the annual plan (spec 0025)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  let teacher: string
  const planId = randomUUID()
  const march = new Date('2027-03-10T11:00:00Z')
  const november = new Date('2027-11-30T11:00:00Z')
  const december = new Date('2027-12-05T11:00:00Z')
  const later = new Date('2027-12-10T11:00:00Z')
  const open = randomUUID()
  const done = randomUUID()
  const removed = randomUUID()
  const raced = randomUUID()
  const execution = randomUUID()
  const racedExecution = randomUUID()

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

  const addLine = (id: string, topic: string, now = march) =>
    as(leaderAccount, (tx, actor) =>
      addPlanLineRecord(tx, {
        schoolId: s.id,
        actor,
        now,
        form: {
          id,
          planId,
          memberId: teacher,
          kind: 'guidance',
          classCode: undefined,
          topic,
          when: 'month',
          fromMonth: 3,
          toMonth: undefined,
          purpose: 'routine',
          comment: undefined,
          reason: now > march ? 'Lagt til sent' : undefined,
        },
      }),
    )

  const record = (id: string, lineId: string, now: Date) =>
    as(leaderAccount, (tx, actor) =>
      addPlanExecutionRecord(tx, {
        schoolId: s.id,
        actor,
        now,
        form: {
          id,
          lineId,
          doneOn: now.toISOString().slice(0, 10),
          method: 'conversation',
          note: 'Gikk gjennom trinn 3',
          coPresentMemberId: undefined,
        },
      }),
    )

  const close = (
    now: Date,
    expectedVersion: number,
    gapReasons: { lineId: string; reason: string }[],
  ) =>
    as(leaderAccount, (tx, actor) =>
      closePlanRecord(tx, {
        schoolId: s.id,
        actor,
        now,
        form: { planId, expectedVersion, gapReasons },
      }),
    )

  const reopen = (now: Date, expectedVersion: number, reason: string) =>
    as(leaderAccount, (tx, actor) =>
      reopenPlanRecord(tx, {
        schoolId: s.id,
        actor,
        now,
        form: { planId, expectedVersion, reason },
      }),
    )

  const planState = async () =>
    (
      await dbs.owner.query(
        `select closed_at, closed_by_member_id, version from annual_plan where id = $1`,
        [planId],
      )
    ).rows[0]

  const gapReasons = async () =>
    Object.fromEntries(
      (
        await dbs.owner.query<{ id: string; gap_reason: string | null }>(
          'select id, gap_reason from plan_line where plan_id = $1',
          [planId],
        )
      ).rows.map((r) => [r.id, r.gap_reason]),
    )

  const eventKinds = async () =>
    (
      await dbs.owner.query<{ kind: string }>(
        'select kind from plan_event where plan_id = $1 order by id',
        [planId],
      )
    ).rows.map((r) => r.kind)

  it('builds a plan with a line planned, one done and one removed', async () => {
    const created = await as(leaderAccount, (tx, actor) =>
      createPlanRecord(tx, {
        schoolId: s.id,
        actor,
        now: march,
        form: { id: planId, year: 2027, lockOn: '2027-04-01' },
      }),
    )
    expect(created.ok).toBe(true)
    for (const [id, topic] of [
      [open, 'Trinn 3'],
      [done, 'Kjøring i by'],
      [removed, 'Fjernet'],
    ] as const) {
      expect((await addLine(id, topic)).ok).toBe(true)
    }
    expect((await record(execution, done, march)).ok).toBe(true)
    const gone = await as(leaderAccount, (tx, actor) =>
      removePlanLineRecord(tx, {
        schoolId: s.id,
        actor,
        now: march,
        form: { lineId: removed, expectedVersion: 1, reason: undefined },
      }),
    )
    expect(gone.ok).toBe(true)
  })

  it('refuses before 1 December, and with a stale version', async () => {
    expect(
      await close(november, 1, [{ lineId: open, reason: 'Sykmeldt' }]),
    ).toEqual({ ok: false, error: 'too_early' })
    expect(
      await close(december, 9, [{ lineId: open, reason: 'Sykmeldt' }]),
    ).toEqual({ ok: false, error: 'stale' })
    expect((await planState())?.closed_at).toBeNull()
  })

  it('checks the reasons against the lines under the lock, writing nothing on a refusal', async () => {
    // While the dialog is open, a line is added and a record lands on the open line.
    expect((await addLine(raced, 'Lagt til', december)).ok).toBe(true)
    expect((await record(racedExecution, open, december)).ok).toBe(true)
    const before = await eventKinds()
    expect(
      await close(later, 1, [{ lineId: open, reason: 'Sykmeldt' }]),
    ).toEqual({ ok: false, error: 'gap_reason_required', lineIds: [raced] })
    expect(await eventKinds()).toEqual(before)
    expect((await planState())?.closed_at).toBeNull()
  })

  it('closes with the reasons, ignoring one for a line done by now (AC-16)', async () => {
    expect(
      await close(later, 1, [
        { lineId: open, reason: 'Sykmeldt' },
        { lineId: raced, reason: 'Kom for sent i året' },
      ]),
    ).toEqual({ ok: true, value: { id: planId } })
    expect(await planState()).toEqual({
      closed_at: later,
      closed_by_member_id: leader,
      version: 2,
    })
    expect(await gapReasons()).toEqual({
      [open]: null,
      [done]: null,
      [removed]: null,
      [raced]: 'Kom for sent i året',
    })
    expect((await eventKinds()).slice(-2)).toEqual([
      'gap_reason_set',
      'plan_closed',
    ])
    // A closed plan counts no overdue line.
    expect(
      await as(leaderAccount, (tx) => overdueLineCount(tx, later)),
    ).toEqual({ count: 0, year: undefined })
  })

  it('freezes the plan, but the teacher still confirms and history can be redacted', async () => {
    expect(await addLine(randomUUID(), 'Ny', later)).toEqual({
      ok: false,
      error: 'plan_closed',
    })
    expect(await record(randomUUID(), raced, later)).toEqual({
      ok: false,
      error: 'plan_closed',
    })
    expect(await close(later, 2, [{ lineId: raced, reason: 'Igjen' }])).toEqual(
      { ok: false, error: 'plan_closed' },
    )
    const confirmed = await as(teacherAccount, (tx, actor) =>
      confirmPlanExecutionRecord(tx, {
        schoolId: s.id,
        actor,
        now: later,
        form: { executionId: execution, expectedVersion: 1 },
      }),
    )
    expect(confirmed.ok).toBe(true)
    const { rows } = await dbs.owner.query<{ id: string }>(
      `select id from plan_event where line_id = $1 and kind = 'gap_reason_set'`,
      [raced],
    )
    const redacted = await as(leaderAccount, (tx, actor) =>
      redactPlanEventRecord(tx, {
        schoolId: s.id,
        actor,
        now: later,
        form: { eventId: rows[0]?.id ?? '', reason: 'Navn på en elev' },
      }),
    )
    expect(redacted.ok).toBe(true)
    expect((await gapReasons())[raced]).toBe('[Fjernet]')
  })

  it('reopens with a reason, keeping the gap reasons, and closes again (AC-16)', async () => {
    expect(await reopen(later, 1, 'Igjen')).toEqual({
      ok: false,
      error: 'stale',
    })
    expect(await reopen(later, 2, 'Glemte en gjennomføring')).toEqual({
      ok: true,
      value: { id: planId },
    })
    expect(await planState()).toEqual({
      closed_at: null,
      closed_by_member_id: null,
      version: 3,
    })
    const { rows } = await dbs.owner.query(
      `select kind, reason from plan_event where plan_id = $1 order by id desc limit 1`,
      [planId],
    )
    expect(rows[0]).toEqual({
      kind: 'plan_reopened',
      reason: 'Glemte en gjennomføring',
    })
    expect((await gapReasons())[raced]).toBe('[Fjernet]')
    // A second reopen is an empty change.
    const before = await eventKinds()
    expect((await reopen(later, 3, 'Igjen')).ok).toBe(true)
    expect(await eventKinds()).toEqual(before)
    // The kept reason is enough to close again; a changed one is recorded.
    expect(await close(later, 3, [])).toEqual({
      ok: true,
      value: { id: planId },
    })
    expect((await eventKinds()).slice(-1)).toEqual(['plan_closed'])
  })
})
