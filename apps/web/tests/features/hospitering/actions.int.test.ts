import { randomUUID } from 'node:crypto'
import { nesteCount } from '@gront-lys/core/inbox'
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
  saveCaseSectionAction,
  updateCaseFieldsAction,
} from '../../../src/features/cases/actions.ts'
import { addCaseEntryAction } from '../../../src/features/cases/entry-actions.ts'
import {
  changeHospiteringPeopleAction,
  createHospiteringAction,
  hospiteringOptionsAction,
  moveHospiteringAction,
} from '../../../src/features/hospitering/actions.ts'
import {
  myInboxAction,
  myInboxCountAction,
} from '../../../src/features/inbox/actions.ts'
import { todayExtras } from '../../../src/features/inbox/today-rows.ts'
import { planSummaryAction } from '../../../src/features/planning/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0026, AC-2, AC-3, AC-5 and AC-10 on the app role, under RLS: "Ny hospitering" and its
// options, then each voice writing only its own section at its step, the date rule, and closing
// with a reason in place of the joint closing. Dates come from today in Europe/Oslo by the app's
// clock, never the database's.
describe.skipIf(!testEnv)('hospitering through the server functions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const today = osloDay(new Date())

  function who(record: Record<string, string>, name: string): string {
    const value = record[name]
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
      office: 'office',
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
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function create(
    name: string,
    input: {
      readonly id?: string
      readonly category?: 'leader' | 'collegial'
      readonly observed?: string
      readonly observer?: string
      readonly dueOn?: string
      readonly audience?: 'standard' | 'restricted'
      readonly origin?: 'planned' | 'spot_check' | 'teacher_asked'
      readonly spotCheckReason?: string
    } = {},
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: input.id ?? randomUUID(),
        title: 'Faglig leders hospitering',
        category: input.category ?? 'leader',
        observedMemberId: who(members, input.observed ?? 'teacher'),
        observerMemberId: input.observer
          ? who(members, input.observer)
          : undefined,
        dueOn: input.dueOn ?? addDays(today, -1),
        startsAt: '09:00',
        classCode: undefined,
        arena: 'driving',
        arenaDetail: undefined,
        place: undefined,
        purpose: 'Se oppfølgingen av trafikalt grunnkurs.',
        origin: input.origin ?? 'planned',
        spotCheckReason: input.spotCheckReason,
        audience: input.audience ?? 'standard',
      },
      handler: createHospiteringAction,
    })
  }

  async function reference(name: string, input: Parameters<typeof create>[1]) {
    const created = await create(name, input)
    if (!created.ok) throw new Error(`${name} cannot create: ${created.error}`)
    return created.value.reference
  }

  function read(name: string, ref: string) {
    return runSchoolAction(deps(name), {
      action: 'case.read',
      data: { slug: school.slug, reference: ref },
      handler: caseByReferenceAction,
    })
  }

  async function page(name: string, ref: string): Promise<CasePageData> {
    const answer = await read(name, ref)
    if (!answer.ok) throw new Error(`${name} cannot read ${ref}`)
    return answer.value
  }

  async function move(name: string, ref: string, to: string, reason?: string) {
    const p = await page(name, ref)
    return runSchoolAction(deps(name), {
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
  }

  async function saveDoc(
    name: string,
    ref: string,
    key: string,
    content: Record<string, unknown>,
  ) {
    const p = await page('leader', ref)
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: { slug: school.slug, caseId: p.caseId, key, content },
      handler: saveCaseSectionAction,
    })
  }

  it('offers a teacher only a collegial one, the leader both, and office nothing (AC-2)', async () => {
    const leader = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: hospiteringOptionsAction,
    })
    if (!leader.ok) throw new Error('refused')
    expect(leader.value.categories).toEqual(['leader', 'collegial'])
    expect(leader.value.leader?.id).toBe(who(members, 'leader'))
    expect(leader.value.observable.map((o) => o.id).sort()).toEqual(
      ['deputy', 'teacher', 'colleague', 'outsider']
        .map((n) => who(members, n))
        .sort(),
    )
    expect(leader.value.deputies.map((o) => o.id)).toEqual([
      who(members, 'deputy'),
    ])
    const teacher = await runSchoolAction(deps('teacher'), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: hospiteringOptionsAction,
    })
    if (!teacher.ok) throw new Error('refused')
    expect(teacher.value.categories).toEqual(['collegial'])
    const office = await runSchoolAction(deps('office'), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: hospiteringOptionsAction,
    })
    expect(office).toEqual({ ok: false, error: 'forbidden' })
  })

  it('refuses what the create rules forbid (AC-2, AC-10, AC-11)', async () => {
    expect(await create('teacher', { category: 'leader' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(
      await create('teacher', {
        category: 'collegial',
        observed: 'colleague',
        observer: 'outsider',
        audience: 'restricted',
      }),
    ).toEqual({ ok: false, error: 'creator_not_involved' })
    expect(
      await create('leader', {
        category: 'collegial',
        observed: 'teacher',
        observer: 'teacher',
        audience: 'restricted',
      }),
    ).toEqual({ ok: false, error: 'same_person' })
    expect(await create('leader', { origin: 'spot_check' })).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(await create('office', {})).toEqual({
      ok: false,
      error: 'forbidden',
    })
  })

  it('lands a repeat on the hospitering it made', async () => {
    const id = randomUUID()
    const first = await create('leader', { id })
    const again = await create('leader', { id })
    if (!first.ok || !again.ok) throw new Error('refused')
    expect(again.value.reference).toBe(first.value.reference)
  })

  it('lets each voice write only its own part, once it has happened, and close with a reason (AC-3, AC-5)', async () => {
    const ref = await reference('leader', {})
    const planned = await page('teacher', ref)
    expect(planned.hospiteringPlan?.canSave).toBe(false)
    expect(planned.observation).toBeUndefined()
    expect(planned.people.map((p) => p.role).sort()).toEqual([
      'observed',
      'observer',
      'reporter',
    ])
    expect(await read('outsider', ref)).toEqual({
      ok: false,
      error: 'not_found',
    })

    expect(await move('leader', ref, 'observed')).toMatchObject({ ok: true })
    const teacher = await page('teacher', ref)
    expect(teacher.observation?.canSave).toBe(false)
    expect(teacher.reflection?.canSave).toBe(true)
    expect(teacher.jointClosing?.canSave).toBe(true)
    expect(teacher.leaderComment?.canSave).toBe(false)
    const leader = await page('leader', ref)
    expect(leader.observation?.canSave).toBe(true)
    expect(leader.reflection?.canSave).toBe(false)
    expect(leader.leaderComment?.canSave).toBe(true)

    expect(
      await saveDoc('teacher', ref, 'observation', { text: 'Min tekst' }),
    ).toEqual({ ok: false, error: 'forbidden' })
    expect(
      await saveDoc('leader', ref, 'observation', { text: 'Tydelig mål.' }),
    ).toMatchObject({ ok: true })
    expect(
      await saveDoc('teacher', ref, 'reflection', { text: 'Det gikk fint.' }),
    ).toMatchObject({ ok: true })
    const corrected = await runSchoolAction(deps('teacher'), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: leader.caseId,
        id: randomUUID(),
        key: 'fact_corrections',
        content: { text: 'Eleven kjørte fire ganger, ikke tre.' },
      },
      handler: addCaseEntryAction,
    })
    expect(corrected).toMatchObject({ ok: true })

    const closing = (await page('leader', ref)).offered.moves.find(
      (m) => m.to === 'closed',
    )
    expect(closing).toMatchObject({
      missingSection: 'joint_closing',
      needsReason: true,
      reasonForSection: true,
    })
    expect(await move('leader', ref, 'closed')).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(
      await move('leader', ref, 'closed', 'Læreren sluttet før samtalen.'),
    ).toMatchObject({ ok: true, value: { step: 'closed' } })
    const closed = await page('teacher', ref)
    expect(closed.leaderComment?.canSave).toBe(false)
    expect(closed.reflection?.content?.text).toBe('Det gikk fint.')
    expect((await page('leader', ref)).leaderComment?.canSave).toBe(true)
  })

  it('never moves to observed before its date (AC-5)', async () => {
    const ref = await reference('leader', { dueOn: '2099-03-02' })
    const p = await page('leader', ref)
    expect(p.offered.moves[0]).toMatchObject({
      to: 'observed',
      blocked: 'hospitering_in_future',
    })
    expect(await move('leader', ref, 'observed')).toEqual({
      ok: false,
      error: 'hospitering_in_future',
    })
  })

  it('keeps a collegial one from the deputy, never counting it, while the faglig leder reads it (AC-2, AC-10)', async () => {
    const ref = await reference('teacher', {
      category: 'collegial',
      observed: 'colleague',
      observer: 'teacher',
      audience: 'restricted',
    })
    expect(await read('deputy', ref)).toEqual({
      ok: false,
      error: 'not_found',
    })
    const leader = await page('leader', ref)
    expect(leader.hospiteringCollegial).toBe(true)
    expect(await page('colleague', ref)).toMatchObject({
      category: 'collegial',
    })
  })

  function moveDate(
    name: string,
    p: CasePageData,
    dueOn: string,
    reason?: string,
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: p.caseId,
        seenEventId: p.seenEventId,
        expectedVersion: p.version,
        dueOn,
        reason,
      },
      handler: moveHospiteringAction,
    })
  }

  function changePeople(
    name: string,
    p: CasePageData,
    observed: string,
    observer?: string,
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: p.caseId,
        seenEventId: p.seenEventId,
        observedMemberId: who(members, observed),
        observerMemberId: observer ? who(members, observer) : undefined,
      },
      handler: changeHospiteringPeopleAction,
    })
  }

  // The viewer's inbox reason on this case, and whether the nav count agrees with the list.
  async function inboxOf(name: string, caseId: string) {
    const list = await runSchoolAction(deps(name), {
      action: 'case.list',
      data: { slug: school.slug },
      handler: myInboxAction,
    })
    const count = await runSchoolAction(deps(name), {
      action: 'case.list',
      data: { slug: school.slug },
      handler: myInboxCountAction,
    })
    // The annual plan's row counts too, as I dag lists it (spec 0032, AC-10).
    const plan = await runSchoolAction(deps(name), {
      action: 'plan.read',
      data: { slug: school.slug },
      hideForbidden: true,
      handler: (ctx) => planSummaryAction(ctx),
    })
    if (!list.ok || !count.ok) throw new Error('inbox refused')
    expect(count.value.count).toBe(
      nesteCount(
        list.value.items,
        todayExtras(plan.ok ? plan.value : undefined, undefined),
        list.value.now,
      ),
    )
    return list.value.items.find((i) => i.caseId === caseId)?.reason.kind
  }

  it('moves the date with a reason, never through the generic field change, never into the future once observed (AC-5)', async () => {
    const ref = await reference('leader', { dueOn: addDays(today, 7) })
    const p = await page('leader', ref)
    expect(p.canMoveHospitering).toBe(true)
    expect((await page('teacher', ref)).canMoveHospitering).toBeUndefined()
    expect(await moveDate('leader', p, addDays(today, 9))).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(
      await moveDate('teacher', p, addDays(today, 9), 'Passer bedre'),
    ).toEqual({ ok: false, error: 'forbidden' })
    expect(
      await runSchoolAction(deps('leader'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: p.caseId,
          expectedVersion: p.version,
          fields: { dueOn: addDays(today, 9), reason: 'Passer bedre' },
        },
        handler: updateCaseFieldsAction,
      }),
    ).toEqual({ ok: false, error: 'field_not_allowed' })
    expect(
      await moveDate('leader', p, addDays(today, -1), 'Den ble gjort i går.'),
    ).toMatchObject({ ok: true })
    const moved = await page('leader', ref)
    expect(moved.dueOn).toBe(addDays(today, -1))
    expect(moved.events[0]).toMatchObject({ kind: 'due_changed' })

    expect(await move('leader', ref, 'observed')).toMatchObject({ ok: true })
    const observed = await page('leader', ref)
    expect(
      await moveDate('leader', observed, addDays(today, 1), 'Feil dato'),
    ).toEqual({ ok: false, error: 'hospitering_in_future' })
    expect(
      await moveDate('leader', observed, addDays(today, -2), 'Feil dato'),
    ).toMatchObject({ ok: true })
  })

  it('keeps the date of one counted on a plan line (AC-5)', async () => {
    const ref = await reference('leader', {})
    const p = await page('leader', ref)
    const year = Number(addDays(today, -1).slice(0, 4))
    const plan = await dbs.owner.query<{ id: string }>(
      `insert into annual_plan (school_id, year, lock_on) values ($1, $2, $3) returning id`,
      [school.id, year, `${year}-01-15`],
    )
    const line = await dbs.owner.query<{ id: string }>(
      `insert into plan_line (school_id, plan_id, member_id, kind, topic, period_start, period_end, purpose, source, added_on)
       values ($1, $2, $3, 'guidance', 'Hospitering', $4, $5, 'routine', 'by_hand', $4) returning id`,
      [
        school.id,
        plan.rows[0]?.id,
        who(members, 'teacher'),
        `${year}-01-01`,
        `${year}-12-31`,
      ],
    )
    await dbs.owner.query(
      `insert into plan_execution (school_id, line_id, done_on, method, note, performed_by_member_id, hospitering_case_id)
       values ($1, $2, $3, 'lesson_observation', 'Hospitering', $4, $5)`,
      [
        school.id,
        line.rows[0]?.id,
        addDays(today, -1),
        who(members, 'leader'),
        p.caseId,
      ],
    )
    expect(await moveDate('leader', p, addDays(today, -3), 'Flyttet')).toEqual({
      ok: false,
      error: 'hospitering_counted',
    })
  })

  it('changes who takes part while planned, for a leader or the owner only (AC-4)', async () => {
    const ref = await reference('leader', { dueOn: addDays(today, 7) })
    const p = await page('leader', ref)
    expect(p.hospiteringPeopleOptions?.leader?.id).toBe(who(members, 'leader'))
    expect(p.hospiteringPeopleOptions?.observers.map((o) => o.id)).toEqual([
      who(members, 'deputy'),
    ])
    expect(
      (await page('teacher', ref)).hospiteringPeopleOptions,
    ).toBeUndefined()
    expect(await changePeople('teacher', p, 'colleague')).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await changePeople('leader', p, 'deputy', 'deputy')).toEqual({
      ok: false,
      error: 'same_person',
    })
    expect(
      await changePeople('leader', p, 'colleague', 'deputy'),
    ).toMatchObject({ ok: true })
    const changed = await page('leader', ref)
    expect(
      changed.people
        .filter((x) => x.role !== 'reporter')
        .map((x) => `${x.role}:${x.memberId}`)
        .sort(),
    ).toEqual(
      [
        `observed:${who(members, 'colleague')}`,
        `observer:${who(members, 'deputy')}`,
        `observer:${who(members, 'leader')}`,
      ].sort(),
    )
    // The teacher no longer on it no longer reads it.
    expect(await read('teacher', ref)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await page('colleague', ref)).toMatchObject({ step: 'planned' })

    expect(await move('leader', ref, 'cancel', 'Avlyst')).toMatchObject({
      ok: true,
    })
    expect(
      await changePeople('leader', await page('leader', ref), 'teacher'),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })

  it('waits in each voice’s inbox for its part, and the count agrees (AC-6)', async () => {
    const ref = await reference('leader', { dueOn: addDays(today, 7) })
    const p = await page('leader', ref)
    expect(await inboxOf('teacher', p.caseId)).toBe('hospitering_planned')
    expect(await inboxOf('leader', p.caseId)).toBe('hospitering_planned')
    expect(await inboxOf('colleague', p.caseId)).toBeUndefined()

    expect(
      await moveDate('leader', p, today, 'Vi tok den i dag.'),
    ).toMatchObject({ ok: true })
    expect(await inboxOf('leader', p.caseId)).toBe('hospitering_due')
    expect(await inboxOf('teacher', p.caseId)).toBe('hospitering_planned')

    expect(await move('leader', ref, 'observed')).toMatchObject({ ok: true })
    expect(await inboxOf('leader', p.caseId)).toBe('write_observation')
    expect(await inboxOf('teacher', p.caseId)).toBeUndefined()
    expect(
      await saveDoc('leader', ref, 'observation', { text: 'Tydelig mål.' }),
    ).toMatchObject({ ok: true })
    expect(await inboxOf('teacher', p.caseId)).toBe('write_reflection')
    expect(await inboxOf('leader', p.caseId)).toBe('handling')
    expect(
      await saveDoc('teacher', ref, 'reflection', { text: 'Det gikk fint.' }),
    ).toMatchObject({ ok: true })
    expect(await inboxOf('teacher', p.caseId)).toBe('joint_closing')
    expect(await inboxOf('leader', p.caseId)).toBe('joint_closing')
    expect(
      await saveDoc('teacher', ref, 'joint_closing', { text: 'Enige.' }),
    ).toMatchObject({ ok: true })
    expect(await inboxOf('teacher', p.caseId)).toBeUndefined()
  })
})
