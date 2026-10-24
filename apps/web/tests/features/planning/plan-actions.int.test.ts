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
  changePlanLineAction,
  closePlanAction,
  createPlanAction,
  getPlanAction,
  planSuggestionsAction,
  redactPlanEventAction,
  removePlanLineAction,
  reopenPlanAction,
} from '../../../src/features/planning/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0025 through the school handler: the faglig leder sees the suggestions, makes the plan, adds
// a line and records a guidance (AC-1, AC-2, AC-3, AC-7); the page groups the lines by teacher
// with status and counts (AC-13); a change and a removal show in "Historikk" and "Fjernede
// linjer", and a redaction there (AC-5, AC-6); the year closes from 1 December and reopens
// (AC-16); only the faglig leder reaches it, and a closed school reads it only (AC-17).
describe.skipIf(!testEnv)('the annual plan actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let closed: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let teacher: string
  let deputyUser: string
  let deputy: string
  let officeUser: string
  let newcomer: string
  const now = new Date('2026-05-10T10:00:00Z')
  const planId = randomUUID()
  const lineId = randomUUID()
  const executionId = randomUUID()

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    closed = await fx.school('closed')
    leaderUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    await fx.member({
      schoolId: closed.id,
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
    // A teacher with no login yet still gets a line.
    newcomer = await fx.member({ schoolId: school.id })
    for (const [id, family] of [
      [teacher, 'Berg'],
      [deputy, 'Andersen'],
      [newcomer, 'Cappelen'],
    ] as const) {
      await dbs.owner.query(
        'update member set family_name = $2 where id = $1',
        [id, family],
      )
    }
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'A', '2020-01-01'), ($1, 'B', '2020-01-01')`,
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

  const page = (userId: string, year?: number, slug = school.slug) =>
    runSchoolAction(deps(userId), {
      action: 'plan.view',
      hideForbidden: true,
      data: { slug, year },
      handler: (ctx) => getPlanAction(ctx, now),
    })

  const create = (userId: string, slug = school.slug) =>
    runSchoolAction(deps(userId), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug,
        id: planId,
        year: 2026,
        lockOn: '2026-06-01',
        method: undefined,
      },
      handler: (ctx) => createPlanAction(ctx, now),
    })

  const addLine = (userId: string) =>
    runSchoolAction(deps(userId), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        id: lineId,
        planId,
        memberId: teacher,
        kind: 'both' as const,
        classCode: 'A',
        topic: 'Kjøring i by',
        when: 'month' as const,
        fromMonth: 3,
        toMonth: undefined,
        purpose: 'routine' as const,
        comment: undefined,
        reason: undefined,
      },
      handler: (ctx) => addPlanLineAction(ctx, now),
    })

  it('offers the leader "Lag årsplan" for this year, from a month on', async () => {
    const answer = await page(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value).toMatchObject({
      year: 2026,
      years: [2026],
      today: '2026-05-10',
      readOnly: false,
      plan: undefined,
      create: { lockOn: '2026-06-09' },
      teachers: [],
      withoutLine: [],
    })
    // Whom "Legg til linje" offers: teachers and deputies by family name, never the leader.
    expect(answer.value.members.map((m) => m.memberId)).toEqual([
      deputy,
      teacher,
      newcomer,
    ])
    expect(answer.value.classes.map((c) => c.code)).toEqual(['A', 'B'])
    // A year nobody may make a plan for yet offers nothing.
    const later = await page(leaderUser, 2028)
    if (!later.ok) throw new Error(later.error)
    expect(later.value.create).toBeUndefined()
  })

  const suggestions = (userId: string) =>
    runSchoolAction(deps(userId), {
      action: 'plan.manage',
      hideForbidden: true,
      data: { slug: school.slug, year: 2026 },
      handler: (ctx) => planSuggestionsAction(ctx, now),
    })

  it('suggests a routine line for each teacher until the plan is made (AC-2)', async () => {
    const answer = await suggestions(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value).toEqual([
      {
        key: `member:${deputy}`,
        name: 'Test Andersen',
        topic: 'Årlig oppfølging',
        period: { kind: 'half', half: 1 },
        fromLastYear: false,
      },
      expect.objectContaining({ key: `member:${teacher}`, name: 'Test Berg' }),
      expect.objectContaining({ key: `member:${newcomer}` }),
    ])
    expect(await suggestions(teacherUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
  })

  it('makes the plan, adds a line and records a guidance on it', async () => {
    expect(await create(leaderUser)).toEqual({
      ok: true,
      value: { id: planId, year: 2026, replayed: false },
    })
    expect(await create(leaderUser)).toMatchObject({
      ok: true,
      value: { replayed: true },
    })
    expect(await addLine(leaderUser)).toEqual({
      ok: true,
      value: { id: lineId, replayed: false },
    })
    const record = await runSchoolAction(deps(leaderUser), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        id: executionId,
        lineId,
        doneOn: '2026-05-04',
        method: 'conversation' as const,
        note: 'Gikk gjennom trinn 3.',
        coPresentMemberId: deputy,
      },
      handler: (ctx) => addPlanExecutionAction(ctx, now),
    })
    expect(record).toEqual({
      ok: true,
      value: { id: executionId, replayed: false },
    })
    expect(await suggestions(leaderUser)).toEqual({
      ok: false,
      error: 'plan_exists',
    })
  })

  it('groups the lines by teacher with status and counts', async () => {
    const answer = await page(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    const view = answer.value
    expect(view.plan).toMatchObject({
      id: planId,
      lockOn: '2026-06-01',
      locked: false,
      closed: false,
    })
    expect(view.create).toBeUndefined()
    expect(view.counts).toEqual({ lines: 1, done: 1, overdue: 0 })
    expect(view.teachers).toHaveLength(1)
    const [line] = view.teachers[0]?.lines ?? []
    expect(line).toMatchObject({
      id: lineId,
      classLabel: expect.any(String),
      period: { kind: 'month', month: 3 },
      status: 'done',
      daysLate: undefined,
      coPresentOption: { memberId: deputy },
    })
    expect(line?.executions).toEqual([
      {
        id: executionId,
        version: 1,
        doneOn: '2026-05-04',
        method: 'conversation',
        note: 'Gikk gjennom trinn 3.',
        performedBy: 'Test Testesen',
        coPresent: 'Test Andersen',
        withdrawn: false,
        withdrawnReason: undefined,
        confirmedAt: undefined,
      },
    ])
    // "Uten linje": everyone the plan names nowhere, by family name.
    expect(view.withoutLine.map((m) => m.memberId)).toEqual([deputy, newcomer])
  })

  it('shows an overdue line with its days late', async () => {
    await dbs.owner.query(
      'update plan_execution set withdrawn_at = $2, withdrawn_reason = $3 where id = $1',
      [executionId, now, 'Feil linje'],
    )
    // Added in May for March, the line is a record of earlier work and never overdue (spec 0033,
    // AC-4) ...
    const record = await page(leaderUser)
    if (!record.ok) throw new Error(record.error)
    expect(record.value.teachers[0]?.lines[0]).toMatchObject({
      status: 'planned',
      addedLate: true,
      daysLate: undefined,
    })
    // ... and one added before its month is overdue once the month has passed.
    await dbs.owner.query(
      `update plan_line set added_on = '2026-02-01' where id = $1`,
      [lineId],
    )
    const answer = await page(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.teachers[0]?.lines[0]).toMatchObject({
      status: 'overdue',
      daysLate: 40,
    })
    expect(answer.value.teachers[0]?.lines[0]?.executions[0]).toMatchObject({
      withdrawn: true,
      withdrawnReason: 'Feil linje',
    })
    expect(answer.value.counts).toEqual({ lines: 1, done: 0, overdue: 1 })
  })

  const lineView = async () => {
    const answer = await page(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    return answer.value
  }

  it('changes a line and shows the change in its history, with who and why (AC-5, AC-6)', async () => {
    const before = (await lineView()).teachers[0]?.lines[0]
    expect(before?.history.map((e) => [e.kind, e.who])).toEqual([
      ['line_added', 'Test Testesen'],
      ['execution_added', 'Test Testesen'],
    ])
    const changed = await runSchoolAction(deps(leaderUser), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        lineId,
        expectedVersion: before?.version ?? 0,
        kind: 'both' as const,
        classCode: 'A',
        topic: 'Kjøring i by',
        when: 'month' as const,
        fromMonth: 3,
        toMonth: undefined,
        purpose: 'routine' as const,
        comment: 'Elevens navn',
        reason: undefined,
      },
      handler: (ctx) => changePlanLineAction(ctx, now),
    })
    expect(changed).toEqual({ ok: true, value: { id: lineId } })
    const after = (await lineView()).teachers[0]?.lines[0]
    expect(after).toMatchObject({
      comment: 'Elevens navn',
      version: (before?.version ?? 0) + 1,
    })
    const event = after?.history.at(-1)
    expect(event).toMatchObject({
      kind: 'line_changed',
      body: { comment: { from: null, to: 'Elevens navn' } },
      redactable: true,
    })
    const redacted = await runSchoolAction(deps(leaderUser), {
      action: 'plan.manage',
      hideForbidden: true,
      data: { slug: school.slug, eventId: event?.id ?? '', reason: 'Navn' },
      handler: (ctx) => redactPlanEventAction(ctx, now),
    })
    expect(redacted).toEqual({ ok: true, value: { id: event?.id } })
    const cleared = (await lineView()).teachers[0]?.lines[0]
    expect(cleared?.comment).toBe('[Fjernet]')
    expect(cleared?.history.at(-1)).toMatchObject({
      body: undefined,
      redaction: { who: 'Test Testesen', reason: 'Navn' },
      redactable: false,
    })
  })

  it('removes a line with nothing counted on it into "Fjernede linjer" (AC-6)', async () => {
    const before = await lineView()
    const line = before.teachers[0]?.lines[0]
    expect(line?.removable).toBe(true)
    const removed = await runSchoolAction(deps(leaderUser), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        lineId,
        expectedVersion: line?.version ?? 0,
        reason: undefined,
      },
      handler: (ctx) => removePlanLineAction(ctx, now),
    })
    expect(removed).toEqual({ ok: true, value: { id: lineId } })
    const after = await lineView()
    expect(after.teachers).toEqual([])
    expect(after.removed[0]?.lines[0]).toMatchObject({
      id: lineId,
      status: 'removed',
      removedAt: now,
    })
    expect(after.counts).toEqual({ lines: 0, done: 0, overdue: 0 })
    expect(after.withoutLine.map((m) => m.memberId)).toEqual([
      deputy,
      teacher,
      newcomer,
    ])
  })

  it('closes the year from 1 December, freezing the page, and reopens it (AC-16)', async () => {
    const may = await page(leaderUser, 2026)
    if (!may.ok) throw new Error(may.error)
    expect(may.value.plan).toMatchObject({
      closable: false,
      reopenable: false,
    })
    const december = new Date('2026-12-02T10:00:00Z')
    const read = () =>
      runSchoolAction(deps(leaderUser), {
        action: 'plan.view',
        hideForbidden: true,
        data: { slug: school.slug, year: 2026 },
        handler: (ctx) => getPlanAction(ctx, december),
      })
    // A line nothing was carried out on, so the close asks why.
    const added = await runSchoolAction(deps(leaderUser), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        id: randomUUID(),
        planId,
        memberId: newcomer,
        kind: 'control' as const,
        classCode: undefined,
        topic: 'Sikkerhetskurs på bane',
        when: 'second_half' as const,
        fromMonth: 7,
        toMonth: undefined,
        purpose: 'routine' as const,
        comment: undefined,
        reason: undefined,
      },
      handler: (ctx) => addPlanLineAction(ctx, now),
    })
    expect(added.ok).toBe(true)
    const before = await read()
    if (!before.ok || !before.value.plan) throw new Error('no plan')
    expect(before.value.plan).toMatchObject({
      closable: true,
      reopenable: false,
    })
    const open = before.value.teachers
      .flatMap((t) => t.lines)
      .filter((l) => l.status === 'planned' || l.status === 'overdue')
    expect(open.length).toBeGreaterThan(0)
    const closed = await runSchoolAction(deps(leaderUser), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        planId,
        expectedVersion: before.value.plan.version,
        gapReasons: open.map((l) => ({ lineId: l.id, reason: 'Ikke rukket' })),
      },
      handler: (ctx) => closePlanAction(ctx, december),
    })
    expect(closed).toEqual({ ok: true, value: { id: planId } })
    const after = await read()
    if (!after.ok || !after.value.plan) throw new Error('no plan')
    expect(after.value.plan).toMatchObject({
      closed: true,
      closable: false,
      reopenable: true,
    })
    expect(after.value.counts.overdue).toBe(0)
    const lines = after.value.teachers.flatMap((t) => t.lines)
    for (const l of open) {
      expect(lines.find((x) => x.id === l.id)?.gapReason).toBe('Ikke rukket')
    }
    const reopened = await runSchoolAction(deps(leaderUser), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        planId,
        expectedVersion: after.value.plan.version,
        reason: 'Glemte en gjennomføring',
      },
      handler: (ctx) => reopenPlanAction(ctx, december),
    })
    expect(reopened).toEqual({ ok: true, value: { id: planId } })
    const again = await read()
    if (!again.ok) throw new Error(again.error)
    expect(again.value.plan).toMatchObject({ closed: false, closable: true })
  })

  it('refuses a close before 1 December, and anyone but the faglig leder (AC-16, AC-17)', async () => {
    const close = (userId: string, at: Date, slug = school.slug) =>
      runSchoolAction(deps(userId), {
        action: 'plan.manage',
        hideForbidden: true,
        data: { slug, planId, expectedVersion: 3, gapReasons: [] },
        handler: (ctx) => closePlanAction(ctx, at),
      })
    expect(await close(leaderUser, new Date('2026-11-30T10:00:00Z'))).toEqual({
      ok: false,
      error: 'too_early',
    })
    for (const userId of [teacherUser, deputyUser, officeUser]) {
      expect(await close(userId, new Date('2026-12-02T10:00:00Z'))).toEqual({
        ok: false,
        error: 'not_found',
      })
    }
    expect(
      await close(leaderUser, new Date('2026-12-02T10:00:00Z'), closed.slug),
    ).toEqual({ ok: false, error: 'read_only' })
  })

  it('is not found for everyone but the faglig leder', async () => {
    for (const userId of [teacherUser, deputyUser, officeUser]) {
      expect(await page(userId)).toEqual({ ok: false, error: 'not_found' })
      expect(await addLine(userId)).toEqual({ ok: false, error: 'not_found' })
    }
  })

  it('lets a closed school’s leader read the plan and write nothing', async () => {
    const answer = await page(leaderUser, undefined, closed.slug)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value).toMatchObject({ readOnly: true, create: undefined })
    expect(await create(leaderUser, closed.slug)).toEqual({
      ok: false,
      error: 'read_only',
    })
  })
})
