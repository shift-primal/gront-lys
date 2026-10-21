import {
  addAuthorisationsForm,
  confirmAuthorisationForm,
  endAuthorisationForm,
  removeAuthorisationForm,
  specialEducationForm,
} from '@gront-lys/core/people'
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
  getTeacherCardAction,
  listTeachersAction,
} from '../../../src/features/teachers/actions.ts'
import {
  addAuthorisationsAction,
  confirmAuthorisationAction,
  endAuthorisationAction,
  removeAuthorisationAction,
  saveSpecialEducationAction,
} from '../../../src/features/teachers/authorisation-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0015 through the school handler: only the leader writes (AC-1), the card shows the rows
// with their state to the leader and the person (AC-2, AC-6), and a closed school answers
// `read_only`.
describe.skipIf(!testEnv)('the class authorisation actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let closed: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let teacher: string
  let otherUser: string
  let officeUser: string
  let closedTeacher: string
  // 23:30 UTC on 15 October is 01:30 on 16 October in Oslo.
  const now = new Date('2026-10-15T23:30:00Z')
  const today = '2026-10-16'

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
    closedTeacher = await fx.member({ schoolId: closed.id })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    otherUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: otherUser })
    officeUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: officeUser,
      role: 'office',
    })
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

  const add = (
    userId: string,
    memberId: string,
    input: Omit<Parameters<typeof addAuthorisationsForm.parse>[0], 'memberId'>,
    slug = school.slug,
  ) =>
    runSchoolAction(deps(userId), {
      action: 'authorisation.confirm',
      hideForbidden: true,
      targetId: memberId,
      data: {
        slug,
        ...addAuthorisationsForm.parse({ memberId, ...(input as object) }),
      },
      handler: (ctx) => addAuthorisationsAction(ctx, now),
    })

  const confirm = (userId: string, id: string, version: number) =>
    runSchoolAction(deps(userId), {
      action: 'authorisation.confirm',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...confirmAuthorisationForm.parse({
          id,
          version,
          shown: 'teacher_document',
          checkedOn: today,
          validUntil: '2026-12-31',
          attested: true,
        }),
      },
      handler: (ctx) => confirmAuthorisationAction(ctx, now),
    })

  const end = (userId: string, id: string, version: number, endedOn = today) =>
    runSchoolAction(deps(userId), {
      action: 'authorisation.confirm',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...endAuthorisationForm.parse({ id, version, endedOn }),
      },
      handler: (ctx) => endAuthorisationAction(ctx, now),
    })

  const remove = (userId: string, id: string, version: number) =>
    runSchoolAction(deps(userId), {
      action: 'authorisation.confirm',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...removeAuthorisationForm.parse({ id, version }),
      },
      handler: (ctx) => removeAuthorisationAction(ctx, now),
    })

  const special = (
    userId: string,
    id: string,
    version: number,
    specialEducationOn: string,
  ) =>
    runSchoolAction(deps(userId), {
      action: 'authorisation.confirm',
      hideForbidden: true,
      data: {
        slug: school.slug,
        // As the dialog sends it: an empty day clears it.
        ...specialEducationForm.parse({
          id,
          version,
          specialEducationOn: specialEducationOn || undefined,
        }),
      },
      handler: (ctx) => saveSpecialEducationAction(ctx, now),
    })

  const open = (userId: string, memberId: string) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.viewCard',
      hideForbidden: true,
      targetId: memberId,
      data: { slug: school.slug, memberId },
      handler: (ctx) => getTeacherCardAction(ctx, now),
    })

  it('lets only the leader add, and answers not found to everyone else', async () => {
    const later = { classes: [{ code: 'BE' }] }
    for (const user of [teacherUser, otherUser, officeUser]) {
      expect(await add(user, teacher, later)).toEqual({
        ok: false,
        error: 'not_found',
      })
    }
    expect((await add(leaderUser, teacher, later)).ok).toBe(true)
  })

  it('shows the states on the card to the leader and the person, the Oslo day deciding', async () => {
    const added = await add(leaderUser, teacher, {
      classes: [{ code: 'B', validUntil: today }],
      check: { shown: 'svv', checkedOn: today, attested: true },
    })
    expect(added.ok).toBe(true)
    for (const user of [leaderUser, teacherUser]) {
      const card = await open(user, teacher)
      if (!card.ok) throw new Error(card.error)
      const { current, history, addable } = card.value.authorisations
      expect(current.map((r) => [r.classCode, r.state])).toEqual([
        ['BE', 'waiting'],
        ['B', 'expiring'],
      ])
      expect(history).toEqual([])
      expect(current[1]?.latest).toMatchObject({
        validUntil: today,
        shown: 'svv',
        confirmedBy: 'Test Testesen',
      })
      expect(addable.map((c) => c.code)).not.toContain('B')
      expect(addable.map((c) => c.code)).not.toContain('B78')
      expect(card.value.editable.authorisations).toBe(user === leaderUser)
    }
    expect(await open(otherUser, teacher)).toEqual({
      ok: false,
      error: 'not_found',
    })
  })

  it('confirms a waiting row for the leader only, and answers stale on the old version', async () => {
    const card = await open(leaderUser, teacher)
    if (!card.ok) throw new Error(card.error)
    const waiting = card.value.authorisations.current.find(
      (r) => r.state === 'waiting',
    )
    if (!waiting) throw new Error('no waiting row')
    expect(await confirm(teacherUser, waiting.id, waiting.version)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect((await confirm(leaderUser, waiting.id, waiting.version)).ok).toBe(
      true,
    )
    expect(await confirm(leaderUser, waiting.id, waiting.version)).toEqual({
      ok: false,
      error: 'stale',
    })
  })

  // Spec 0023, AC-21: the leader records and clears a class's special education day, never one
  // after today, and the card shows it.
  it('records the special education day for the leader only', async () => {
    const card = await open(leaderUser, teacher)
    if (!card.ok) throw new Error(card.error)
    const row = card.value.authorisations.current.find(
      (r) => r.classCode === 'B',
    )
    if (!row) throw new Error('no B row')
    expect(await special(teacherUser, row.id, row.version, today)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(
      await special(leaderUser, row.id, row.version, '2026-10-17'),
    ).toEqual({ ok: false, error: 'in_future' })
    const saved = await special(leaderUser, row.id, row.version, '2025-05-02')
    if (!saved.ok) throw new Error(saved.error)
    expect(await special(leaderUser, row.id, row.version, today)).toEqual({
      ok: false,
      error: 'stale',
    })
    const after = await open(teacherUser, teacher)
    if (!after.ok) throw new Error(after.error)
    expect(
      after.value.authorisations.current.find((r) => r.id === row.id),
    ).toMatchObject({ specialEducationOn: '2025-05-02' })
    expect(
      (await special(leaderUser, row.id, saved.value.version, '')).ok,
    ).toBe(true)
  })

  it('ends and removes for the leader only, and lists every check newest first (AC-5, AC-7)', async () => {
    const deputy = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
    })
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'A', '2026-01-01')`,
      [school.id],
    )
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
      [school.id, deputy],
    )
    expect(
      (
        await add(leaderUser, deputy, {
          classes: [{ code: 'A', validUntil: '2027-12-31' }],
          check: { shown: 'svv', checkedOn: '2026-10-01', attested: true },
        })
      ).ok,
    ).toBe(true)
    expect(
      (await add(leaderUser, deputy, { classes: [{ code: 'C1' }] })).ok,
    ).toBe(true)
    const rows = async () => {
      const card = await open(leaderUser, deputy)
      if (!card.ok) throw new Error(card.error)
      return card.value.authorisations
    }
    // Made in September, so a day before the latest check is the only thing wrong with it.
    await dbs.owner.query(
      `update class_authorisation set created_at = '2026-09-01T10:00:00Z'
       where member_id = $1 and class_code = 'A'`,
      [deputy],
    )
    const before = await rows()
    const a = before.current.find((r) => r.classCode === 'A')
    const c1 = before.current.find((r) => r.classCode === 'C1')
    if (!a || !c1) throw new Error('rows missing')
    expect(a.endWarnings).toEqual(['mc'])
    expect(c1.endWarnings).toEqual([])
    expect((await confirm(leaderUser, a.id, a.version)).ok).toBe(true)
    const confirmed = (await rows()).current.find((r) => r.id === a.id)
    if (!confirmed) throw new Error('row missing')
    expect(confirmed.checks.map((c) => [c.checkedOn, c.validUntil])).toEqual([
      [today, '2026-12-31'],
      ['2026-10-01', '2027-12-31'],
    ])
    expect(confirmed.checks[0]).toMatchObject({
      shown: 'teacher_document',
      confirmedBy: 'Test Testesen',
      confirmedOn: today,
    })

    expect(await end(teacherUser, a.id, confirmed.version)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(
      await end(leaderUser, a.id, confirmed.version, '2026-10-10'),
    ).toEqual({ ok: false, error: 'before_check' })
    expect(await end(leaderUser, a.id, a.version)).toEqual({
      ok: false,
      error: 'stale',
    })
    expect((await end(leaderUser, a.id, confirmed.version)).ok).toBe(true)
    expect(await remove(leaderUser, a.id, confirmed.version + 1)).toEqual({
      ok: false,
      error: 'has_checks',
    })
    expect(await remove(teacherUser, c1.id, c1.version)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect((await remove(leaderUser, c1.id, c1.version)).ok).toBe(true)

    const after = await rows()
    expect(after.current).toEqual([])
    expect(after.history.map((r) => [r.classCode, r.state, r.endedOn])).toEqual(
      [['A', 'ended', today]],
    )
    expect(after.history[0]?.endWarnings).toEqual([])
    expect(after.addable.map((c) => c.code)).toContain('A')
  })

  it('lists the active classes and filters by class on the teacher list (AC-12)', async () => {
    const list = (classCode?: string) =>
      runSchoolAction(deps(leaderUser), {
        action: 'teacher.list',
        hideForbidden: true,
        data: {
          slug: school.slug,
          status: 'current' as const,
          page: 1,
          classCode,
        },
        handler: (ctx) => listTeachersAction(ctx, now),
      })
    const all = await list()
    if (!all.ok) throw new Error(all.error)
    const row = all.value.rows.find((r) => r.id === teacher)
    expect(row?.classes).toEqual(['B', 'BE'])
    expect(all.value.classChoices.map((c) => c.code)).not.toContain('B78')
    const be = await list('BE')
    if (!be.ok) throw new Error(be.error)
    expect(be.value.rows.map((r) => r.id)).toEqual([teacher])
    const s = await list('S')
    if (!s.ok) throw new Error(s.error)
    expect(s.value.rows).toEqual([])
  })

  it('answers read_only in a closed school', async () => {
    expect(
      await add(
        leaderUser,
        closedTeacher,
        { classes: [{ code: 'B' }] },
        closed.slug,
      ),
    ).toEqual({ ok: false, error: 'read_only' })
  })
})
