import { randomUUID } from 'node:crypto'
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
import {
  type CasePageData,
  caseByReferenceAction,
  moveCaseAction,
} from '../../../src/features/cases/actions.ts'
import { followUpOptionsAction } from '../../../src/features/cases/follow-up-actions.ts'
import {
  countHospiteringForPlanAction,
  createHospiteringAction,
  listHospiteringAction,
  moveHospiteringAction,
} from '../../../src/features/hospitering/actions.ts'
import { meetingOptionsAction } from '../../../src/features/meetings/actions.ts'
import { getPlanAction } from '../../../src/features/planning/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0026, AC-7 to AC-9 on the app role, under RLS: "Tell for årsplanen" over the plan's
// `countHospitering`, the "Hospitering" list, and "Opprett tiltak" and "Ta opp i møte" prefilled
// with the observed teacher. Dates come from today in Europe/Oslo by the app's clock.
describe.skipIf(!testEnv)('hospitering: count, list and spawn', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const today = osloDay(new Date())
  // A date in the past within this plan year, so the count's date check holds on 1 January too.
  const done = today.endsWith('-01-01') ? today : addDays(today, -1)
  const year = Number(done.slice(0, 4))

  function who(name: string): string {
    const value = members[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  function deps(name: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(users[name]),
      logger: { warn: () => {} },
    }
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      deputy: 'deputy_lead',
      teacher: 'teacher',
      colleague: 'teacher',
      outsider: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    // Class A is in the motorcycle area, which the deputy holds.
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'A', '2020-01-01'), ($1, 'B', '2020-01-01')`,
      [school.id],
    )
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2020-01-01')`,
      [school.id, who('deputy')],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function create(
    name: string,
    input: {
      readonly category?: 'leader' | 'collegial'
      readonly observed?: string
      readonly observer?: string
      readonly dueOn?: string
      readonly classCode?: string
      readonly audience?: 'standard' | 'restricted'
    } = {},
  ): Promise<string> {
    const created = await runSchoolAction(deps(name), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        title: 'Hospitering',
        category: input.category ?? 'leader',
        observedMemberId: who(input.observed ?? 'teacher'),
        observerMemberId: input.observer ? who(input.observer) : undefined,
        dueOn: input.dueOn ?? done,
        startsAt: undefined,
        classCode: input.classCode,
        arena: 'driving',
        arenaDetail: undefined,
        place: undefined,
        purpose: 'Se på kjøring i by.',
        origin: 'planned',
        spotCheckReason: undefined,
        audience: input.audience ?? 'standard',
      },
      handler: createHospiteringAction,
    })
    if (!created.ok) throw new Error(`${name} cannot create: ${created.error}`)
    return created.value.reference
  }

  async function page(name: string, ref: string): Promise<CasePageData> {
    const answer = await runSchoolAction(deps(name), {
      action: 'case.read',
      data: { slug: school.slug, reference: ref },
      handler: caseByReferenceAction,
    })
    if (!answer.ok) throw new Error(`${name} cannot read ${ref}`)
    return answer.value
  }

  async function move(name: string, ref: string, to: string, reason?: string) {
    const p = await page(name, ref)
    const moved = await runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: p.caseId,
        seenEventId: p.seenEventId,
        expectedVersion: p.version,
        to,
        reason,
      },
      handler: moveCaseAction,
    })
    if (!moved.ok) throw new Error(`cannot move to ${to}: ${moved.error}`)
  }

  async function closed(input: Parameters<typeof create>[1] = {}) {
    const ref = await create('leader', input)
    await move('leader', ref, 'observed')
    await move('leader', ref, 'closed', 'Samtalen ble tatt muntlig.')
    return ref
  }

  // The year's plan, made once, and a line for the teacher.
  let planId: string | undefined
  async function lineFor(name: string, topic: string): Promise<string> {
    if (!planId) {
      const plan = await dbs.owner.query<{ id: string }>(
        `insert into annual_plan (school_id, year, lock_on) values ($1, $2, $3) returning id`,
        [school.id, year, `${year}-01-15`],
      )
      planId = plan.rows[0]?.id
    }
    const line = await dbs.owner.query<{ id: string }>(
      `insert into plan_line (school_id, plan_id, member_id, kind, class_code, topic, period_start, period_end, purpose, source, added_on)
       values ($1, $2, $3, 'guidance', 'A', $4, $5, $6, 'routine', 'by_hand', $5) returning id`,
      [school.id, planId, who(name), topic, `${year}-01-01`, `${year}-12-31`],
    )
    const id = line.rows[0]?.id
    if (!id) throw new Error('no line')
    return id
  }

  function count(name: string, caseId: string, lineId: string) {
    return runSchoolAction(deps(name), {
      action: 'plan.manage',
      hideForbidden: true,
      data: {
        slug: school.slug,
        id: randomUUID(),
        lineId,
        caseId,
        note: 'Observerte kjøring i by.',
      },
      handler: countHospiteringForPlanAction,
    })
  }

  it('offers the count to the faglig leder alone, names the teacher without a line, and counts once (AC-7)', async () => {
    const ref = await closed({ classCode: 'A' })
    const before = await page('leader', ref)
    expect(before.planCount).toMatchObject({
      kind: 'offer',
      year,
      hasPlan: planId !== undefined,
      lines: [],
      teacherId: who('teacher'),
      note: 'Se på kjøring i by.',
    })
    expect((await page('teacher', ref)).planCount).toBeUndefined()

    const lineId = await lineFor('teacher', 'Kjøring i by')
    const offer = (await page('leader', ref)).planCount
    expect(offer).toMatchObject({ kind: 'offer', hasPlan: true })
    expect(offer?.kind === 'offer' ? offer.lines.map((l) => l.id) : []).toEqual(
      [lineId],
    )

    expect(await count('teacher', before.caseId, lineId)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await count('leader', before.caseId, lineId)).toMatchObject({
      ok: true,
    })
    expect(await count('leader', before.caseId, lineId)).toEqual({
      ok: false,
      error: 'hospitering_counted',
    })
    for (const name of ['leader', 'teacher']) {
      expect((await page(name, ref)).planCount).toEqual({
        kind: 'counted',
        topic: 'Kjøring i by',
      })
    }
    const execution = await dbs.owner.query<{
      method: string
      done_on: string
    }>(
      `select method, to_char(done_on, 'YYYY-MM-DD') as done_on from plan_execution where hospitering_case_id = $1`,
      [before.caseId],
    )
    expect(execution.rows).toEqual([
      { method: 'lesson_observation', done_on: done },
    ])
    // The plan links the execution back to the hospitering.
    const plan = await runSchoolAction(deps('leader'), {
      action: 'plan.manage',
      data: { slug: school.slug, year },
      handler: getPlanAction,
    })
    if (!plan.ok) throw new Error('plan refused')
    const executions = plan.value.teachers
      .flatMap((t) => t.lines)
      .find((l) => l.id === lineId)?.executions
    expect(executions?.map((e) => e.hospitering)).toEqual([ref])
  })

  it('keeps the date of a counted one from a deputy who leads it but cannot read the plan (AC-5, AC-7)', async () => {
    const ref = await closed({ classCode: 'A' })
    const p = await page('leader', ref)
    const lineId = await lineFor('teacher', 'Kontroll')
    expect(await count('leader', p.caseId, lineId)).toMatchObject({ ok: true })
    await move('leader', ref, 'reopen', 'Feil i observasjonen.')
    const deputy = await page('deputy', ref)
    expect(deputy.canMoveHospitering).toBe(true)
    expect(
      await runSchoolAction(deps('deputy'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: deputy.caseId,
          seenEventId: deputy.seenEventId,
          expectedVersion: deputy.version,
          dueOn: addDays(done, -1),
          reason: 'Flyttet',
        },
        handler: moveHospiteringAction,
      }),
    ).toEqual({ ok: false, error: 'hospitering_counted' })
  })

  it('never counts a collegial one (AC-7)', async () => {
    const ref = await create('teacher', {
      category: 'collegial',
      observed: 'colleague',
      observer: 'teacher',
      audience: 'restricted',
    })
    await move('teacher', ref, 'observed')
    await move('teacher', ref, 'closed', 'Ferdig.')
    const p = await page('leader', ref)
    expect(p.planCount).toBeUndefined()
    const lineId = await lineFor('colleague', 'Kollega')
    expect(await count('leader', p.caseId, lineId)).toEqual({
      ok: false,
      error: 'invalid_hospitering',
    })
  })

  function list(name: string, filters: Record<string, unknown> = {}) {
    return runSchoolAction(deps(name), {
      action: 'case.list',
      data: { slug: school.slug, tab: 'kommende', ...filters },
      handler: listHospiteringAction,
    })
  }

  it('lists what each viewer may see, earliest first, with "Lærer" for leaders only (AC-8)', async () => {
    const later = await create('leader', { dueOn: addDays(today, 9) })
    const sooner = await create('leader', {
      dueOn: addDays(today, 3),
      observed: 'colleague',
    })
    const leader = await list('leader')
    if (!leader.ok) throw new Error('refused')
    const refs = leader.value.rows.map((r) => r.reference)
    expect(refs.indexOf(sooner)).toBeLessThan(refs.indexOf(later))
    expect(leader.value.teachers?.map((t) => t.id).sort()).toEqual(
      ['deputy', 'teacher', 'colleague', 'outsider'].map(who).sort(),
    )
    const row = leader.value.rows.find((r) => r.reference === later)
    expect(row?.people?.observed).toHaveLength(1)

    const byTeacher = await list('leader', { teacher: who('colleague') })
    if (!byTeacher.ok) throw new Error('refused')
    expect(byTeacher.value.rows.map((r) => r.reference)).toEqual([sooner])

    // A teacher sees their own, and the "Lærer" filter is ignored for them.
    const teacher = await list('teacher', { teacher: who('colleague') })
    if (!teacher.ok) throw new Error('refused')
    expect(teacher.value.teachers).toBeUndefined()
    expect(teacher.value.filters.teacher).toBeUndefined()
    expect(teacher.value.rows.map((r) => r.reference)).toContain(later)
    expect(teacher.value.rows.map((r) => r.reference)).not.toContain(sooner)

    const outsider = await list('outsider')
    if (!outsider.ok) throw new Error('refused')
    expect(outsider.value.rows).toEqual([])
    expect(outsider.value.anyVisible).toBe(false)

    const past = await list('leader', { tab: 'tidligere' })
    if (!past.ok) throw new Error('refused')
    expect(past.value.rows.every((r) => r.stage === 'closed')).toBe(true)
  })

  it('prefills "Opprett tiltak" and "Ta opp i møte" with the observed teacher, restricted stays restricted (AC-9)', async () => {
    const ref = await create('leader', {
      classCode: 'B',
      audience: 'restricted',
    })
    const p = await page('leader', ref)
    expect(p.canSpawn).toBe(true)
    expect(p.canEscalate).toBe(true)
    expect((await page('teacher', ref)).canSpawn).toBe(false)

    const followUp = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: { slug: school.slug, sourceCaseId: p.caseId },
      handler: followUpOptionsAction,
    })
    if (!followUp.ok) throw new Error('refused')
    expect(followUp.value.source).toMatchObject({
      reference: ref,
      classCode: 'B',
      affectedMemberIds: [who('teacher')],
    })

    const meeting = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: { slug: school.slug, sourceCaseId: p.caseId },
      handler: meetingOptionsAction,
    })
    if (!meeting.ok) throw new Error('refused')
    expect(meeting.value.source).toMatchObject({
      type: 'hospitering',
      classCode: 'B',
      participantMemberIds: [who('teacher')],
      restricted: true,
    })
  })
})
