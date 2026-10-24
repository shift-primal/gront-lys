import { randomUUID } from 'node:crypto'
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
  addPlanExecutionAction,
  addPlanLineAction,
  confirmPlanExecutionAction,
  createPlanAction,
  getMyPlanAction,
  getPlanAction,
  planSummaryAction,
  withdrawPlanExecutionAction,
} from '../../../src/features/planning/actions.ts'
import { getReadinessAction } from '../../../src/features/readiness/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0025, milestone 3, through the school handler: "Min plan" and "Der du var med" (AC-11),
// the teacher's confirm and what the faglig leder sees of it (AC-10), withdraw (AC-8), the
// Innboks lines (AC-15) and the readiness gap with its fix (AC-14); office reads none of it.
describe.skipIf(!testEnv)('the annual plan for teachers', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let teacher: string
  let deputyUser: string
  let deputy: string
  let officeUser: string
  // 2 April 2026: a March line ending 31 March is two days late.
  const now = new Date('2026-04-02T10:00:00Z')
  // The plan and its lines are made in January, before their months, so a passed one is overdue
  // (spec 0033, AC-4).
  const january = new Date('2026-01-10T10:00:00Z')
  const planId = randomUUID()
  const lineId = randomUUID()
  const lateLine = randomUUID()
  const executionId = randomUUID()

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    deputyUser = await fx.user()
    deputy = await fx.member({
      schoolId: school.id,
      userId: deputyUser,
      role: 'deputy_lead',
    })
    officeUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: officeUser,
      role: 'office',
    })
    for (const [id, family] of [
      [teacher, 'Berg'],
      [deputy, 'Andersen'],
    ] as const) {
      await dbs.owner.query(
        'update member set family_name = $2 where id = $1',
        [id, family],
      )
    }
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'A', '2020-01-01')`,
      [school.id],
    )
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2025-01-01')`,
      [school.id, deputy],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const deps = (userId: string): SchoolDeps => ({
    db: dbs.app.db,
    resolveSession: async () => signedInAs(userId),
    logger: { warn: () => {} },
  })

  const myPlan = (userId: string, year?: number) =>
    runSchoolAction(deps(userId), {
      action: 'plan.read',
      hideForbidden: true,
      data: { slug: school.slug, year },
      handler: (ctx) => getMyPlanAction(ctx, now),
    })

  const summary = (userId: string) =>
    runSchoolAction(deps(userId), {
      action: 'plan.read',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => planSummaryAction(ctx, now),
    })

  const line = (id: string, topic: string, month: number) => ({
    id,
    planId,
    memberId: teacher,
    kind: 'both' as const,
    classCode: 'A',
    topic,
    when: 'month' as const,
    fromMonth: month,
    toMonth: undefined,
    purpose: 'routine' as const,
    comment: undefined,
    reason: undefined,
  })

  it('makes a plan with a February and a March line for the teacher, the first guided with the deputy present', async () => {
    const manage = { action: 'plan.manage', hideForbidden: true } as const
    expect(
      await runSchoolAction(deps(leaderUser), {
        ...manage,
        data: {
          slug: school.slug,
          id: planId,
          year: 2026,
          lockOn: '2026-05-02',
          method: 'Samtaler',
        },
        handler: (ctx) => createPlanAction(ctx, january),
      }),
    ).toMatchObject({ ok: true })
    for (const [id, topic, month] of [
      [lineId, 'Kjøring i by', 2],
      [lateLine, 'Trinn 4', 3],
    ] as const) {
      expect(
        await runSchoolAction(deps(leaderUser), {
          ...manage,
          data: { slug: school.slug, ...line(id, topic, month) },
          handler: (ctx) => addPlanLineAction(ctx, january),
        }),
      ).toMatchObject({ ok: true })
    }
    expect(
      await runSchoolAction(deps(leaderUser), {
        ...manage,
        data: {
          slug: school.slug,
          id: executionId,
          lineId,
          doneOn: '2026-03-20',
          method: 'lesson_observation' as const,
          note: 'Fulgte en time i bykjøring.',
          coPresentMemberId: deputy,
        },
        handler: (ctx) => addPlanExecutionAction(ctx, now),
      }),
    ).toMatchObject({ ok: true })
  })

  it('shows the teacher "Min plan" with the confirm, and the deputy "Der du var med" (AC-11)', async () => {
    const answer = await myPlan(teacherUser)
    if (!answer.ok) throw new Error(answer.error)
    const view = answer.value
    expect(view).toMatchObject({
      year: 2026,
      years: [2026],
      today: '2026-04-02',
      readOnly: false,
      plan: { lockOn: '2026-05-02', locked: false, method: 'Samtaler' },
      present: [],
    })
    expect(
      view.lines.map((l) => [l.topic, l.status, l.daysLate ?? null]),
    ).toEqual([
      ['Kjøring i by', 'done', null],
      ['Trinn 4', 'overdue', 2],
    ])
    expect(view.lines[0]?.executions).toEqual([
      expect.objectContaining({
        id: executionId,
        performedBy: 'Test Testesen',
        coPresent: 'Test Andersen',
        confirmable: true,
        confirmedAt: undefined,
      }),
    ])
    expect(view.lines[0]?.history.map((e) => [e.kind, e.redactable])).toEqual([
      ['line_added', false],
      ['execution_added', false],
    ])

    const deputyAnswer = await myPlan(deputyUser)
    if (!deputyAnswer.ok) throw new Error(deputyAnswer.error)
    expect(deputyAnswer.value.lines).toEqual([])
    expect(deputyAnswer.value.present).toEqual([
      expect.objectContaining({
        id: executionId,
        teacher: 'Test Berg',
        topic: 'Kjøring i by',
        note: 'Fulgte en time i bykjøring.',
      }),
    ])
  })

  it('counts the teacher’s executions to confirm and the leader’s overdue lines (AC-15)', async () => {
    expect(await summary(teacherUser)).toMatchObject({
      ok: true,
      value: { kind: 'confirm', count: 1, year: 2026 },
    })
    expect(await summary(deputyUser)).toMatchObject({
      ok: true,
      value: { kind: 'confirm', count: 0, year: undefined },
    })
    expect(await summary(leaderUser)).toMatchObject({
      ok: true,
      value: { kind: 'overdue', count: 1, year: 2026 },
    })
  })

  // Spec 0034, AC-3 to AC-5: I dag's Senere rows. The leader gets the months over the whole plan
  // and the plan's dates; a member only their own months.
  it('gives I dag the months with planned lines within 90 days, and the leader the plan dates', async () => {
    const mayLine = randomUUID()
    expect(
      await runSchoolAction(deps(leaderUser), {
        action: 'plan.manage',
        hideForbidden: true,
        data: { slug: school.slug, ...line(mayLine, 'Trinn 2', 5) },
        handler: (ctx) => addPlanLineAction(ctx, january),
      }),
    ).toMatchObject({ ok: true })
    const may = [{ endOn: '2026-05-31', year: 2026, count: 1 }]
    expect(await summary(leaderUser)).toMatchObject({
      ok: true,
      value: {
        upcoming: may,
        calendar: {
          locks: [{ year: 2026, lockOn: '2026-05-02' }],
          missing: undefined,
          next: { kind: 'from', year: 2027, on: '2026-12-01' },
        },
      },
    })
    expect(await summary(teacherUser)).toMatchObject({
      ok: true,
      value: { upcoming: may, calendar: undefined },
    })
    expect(await summary(deputyUser)).toMatchObject({
      ok: true,
      value: { upcoming: [], calendar: undefined },
    })
  })

  const confirm = (userId: string, expectedVersion = 1) =>
    runSchoolAction(deps(userId), {
      action: 'plan.confirm',
      hideForbidden: true,
      data: { slug: school.slug, executionId, expectedVersion },
      handler: (ctx) => confirmPlanExecutionAction(ctx, now),
    })

  it('lets the line’s teacher confirm, and the leader sees when (AC-10)', async () => {
    expect(await confirm(deputyUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await confirm(leaderUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await confirm(officeUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await confirm(teacherUser)).toEqual({
      ok: true,
      value: { id: executionId },
    })
    const mine = await myPlan(teacherUser)
    if (!mine.ok) throw new Error(mine.error)
    expect(mine.value.lines[0]?.executions[0]).toMatchObject({
      confirmable: false,
      confirmedAt: now,
      version: 2,
    })
    const page = await runSchoolAction(deps(leaderUser), {
      action: 'plan.view',
      hideForbidden: true,
      data: { slug: school.slug, year: undefined },
      handler: (ctx) => getPlanAction(ctx, now),
    })
    if (!page.ok) throw new Error(page.error)
    expect(page.value.teachers[0]?.lines[0]?.executions[0]).toMatchObject({
      confirmedAt: now,
    })
    expect(await summary(teacherUser)).toMatchObject({
      value: { count: 0 },
    })
  })

  it('withdraws the execution with a reason, and the line is overdue again (AC-8)', async () => {
    const withdraw = (userId: string) =>
      runSchoolAction(deps(userId), {
        action: 'plan.manage',
        hideForbidden: true,
        data: {
          slug: school.slug,
          executionId,
          expectedVersion: 2,
          reason: 'Registrert på feil linje',
        },
        handler: (ctx) => withdrawPlanExecutionAction(ctx, now),
      })
    expect(await withdraw(teacherUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await withdraw(leaderUser)).toEqual({
      ok: true,
      value: { id: executionId },
    })
    const mine = await myPlan(teacherUser)
    if (!mine.ok) throw new Error(mine.error)
    expect(mine.value.lines[0]).toMatchObject({ status: 'overdue' })
    expect(mine.value.lines[0]?.executions[0]).toMatchObject({
      withdrawn: true,
      withdrawnReason: 'Registrert på feil linje',
      confirmable: false,
    })
    expect(await summary(leaderUser)).toMatchObject({
      value: { kind: 'overdue', count: 2, year: 2026 },
    })
  })

  it('warns about the deputy with no line and links the fix to "Legg til linje" (AC-14)', async () => {
    const board = await runSchoolAction(deps(leaderUser), {
      action: 'readiness.view',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => getReadinessAction(ctx, now),
    })
    if (!board.ok) throw new Error(board.error)
    const gaps = board.value.people.flatMap((p) =>
      p.gaps
        .filter((g) => g.kind === 'plan_line_missing')
        .map((g) => [p.memberId, g.fix, g.year]),
    )
    expect(gaps).toEqual([
      [deputy, { kind: 'plan', memberId: deputy, name: 'Test Andersen' }, 2026],
    ])
  })

  it('shows "Min plan" and the Innboks line to nobody in office, and the year with no plan as empty', async () => {
    expect(await myPlan(officeUser)).toEqual({ ok: false, error: 'not_found' })
    expect(await summary(officeUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
    const empty = await myPlan(teacherUser, 2025)
    if (!empty.ok) throw new Error(empty.error)
    expect(empty.value).toMatchObject({
      year: 2025,
      plan: undefined,
      lines: [],
      present: [],
    })
  })
})
