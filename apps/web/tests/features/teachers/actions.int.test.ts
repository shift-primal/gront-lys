import { teacherContactForm } from '@gront-lys/core/people'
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
  addContinuingEducationAction,
  getMyTeacherCardAction,
  getTeacherCardAction,
  listTeachersAction,
  removeContinuingEducationAction,
  saveApprovalPeriodAction,
  saveTeacherContactAction,
  saveTeacherHealthAction,
  saveTeacherTeachingAction,
} from '../../../src/features/teachers/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0013 through the school handler: who may list and open a card (AC-1), what a card shows
// to whom (AC-4, AC-7), the self contact rule (AC-6), and a closed school answering `read_only`.
describe.skipIf(!testEnv)('the teacher list and card actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let closed: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let teacherUser: string
  let teacher: string
  let otherTeacher: string
  let officeUser: string
  let office: string
  let closedTeacher: string
  // 23:30 UTC on 13 October is 01:30 on 14 October in Oslo.
  const now = new Date('2026-10-13T23:30:00Z')

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    closed = await fx.school('closed')
    leaderUser = await fx.user()
    leader = await fx.member({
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
    otherTeacher = await fx.member({ schoolId: school.id })
    officeUser = await fx.user()
    office = await fx.member({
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

  const list = (userId: string) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.list',
      hideForbidden: true,
      data: { slug: school.slug, status: 'current' as const, page: 1 },
      handler: (ctx) => listTeachersAction(ctx, now),
    })

  const open = (userId: string, memberId: string, slug = school.slug) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.viewCard',
      hideForbidden: true,
      targetId: memberId,
      data: { slug, memberId },
      handler: (ctx) => getTeacherCardAction(ctx, now),
    })

  const contact = (
    userId: string,
    memberId: string,
    data: {
      version?: number
      mobile?: string
      canEditContact?: boolean
    },
    slug = school.slug,
  ) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.viewCard',
      hideForbidden: true,
      targetId: memberId,
      // Through the validator, as the server function does: an empty mobile clears it.
      data: { slug, ...teacherContactForm.parse({ memberId, ...data }) },
      handler: (ctx) => saveTeacherContactAction(ctx, now),
    })

  it('lists the school’s teachers for the leader only', async () => {
    const answer = await list(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    const ids = answer.value.rows.map((r) => r.id)
    expect(ids).toEqual(expect.arrayContaining([leader, teacher, otherTeacher]))
    expect(ids).not.toContain(office)
    expect(answer.value.today).toBe('2026-10-14')
    for (const user of [teacherUser, officeUser]) {
      expect(await list(user)).toEqual({ ok: false, error: 'not_found' })
    }
  })

  it('opens any card for the leader, only their own for a teacher, none for office', async () => {
    expect((await open(leaderUser, teacher)).ok).toBe(true)
    expect((await open(teacherUser, teacher)).ok).toBe(true)
    expect(await open(teacherUser, otherTeacher)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await open(leaderUser, office)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await open(officeUser, office)).toEqual({
      ok: false,
      error: 'not_found',
    })
    const mine = await runSchoolAction(deps(officeUser), {
      action: 'school.open',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => getMyTeacherCardAction(ctx, now),
    })
    expect(mine).toEqual({ ok: false, error: 'not_found' })
  })

  it('shows the health date to the leader and the person, and lets only the leader edit beyond the contact', async () => {
    const saved = await runSchoolAction(deps(leaderUser), {
      action: 'teacher.editCard',
      hideForbidden: true,
      targetId: teacher,
      data: { slug: school.slug, memberId: teacher, deliveredOn: '2026-08-31' },
      handler: (ctx) => saveTeacherHealthAction(ctx, now),
    })
    expect(saved).toEqual({ ok: true, value: { version: 1 } })
    const asLeader = await open(leaderUser, teacher)
    if (!asLeader.ok) throw new Error(asLeader.error)
    expect(asLeader.value.health?.deliveredOn).toBe('2026-08-31')
    // No period end yet, so nothing counts and nothing is owed (spec 0023, AC-7).
    expect(asLeader.value.approval?.period).toBeUndefined()
    expect(asLeader.value.approval?.healthCounted).toBe(false)
    expect(asLeader.value.canList).toBe(true)
    const mine = await runSchoolAction(deps(teacherUser), {
      action: 'school.open',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => getMyTeacherCardAction(ctx, now),
    })
    if (!mine.ok) throw new Error(mine.error)
    expect(mine.value.memberId).toBe(teacher)
    expect(mine.value.health?.deliveredOn).toBe('2026-08-31')
    expect(mine.value.approval).toBeDefined()
    expect(mine.value.canList).toBe(false)
    expect(mine.value.editable).toEqual({
      contact: false,
      employment: false,
      health: false,
      teaching: false,
      competences: false,
      authorisations: false,
      approval: false,
    })
    const teaching = await runSchoolAction(deps(teacherUser), {
      action: 'teacher.editCard',
      hideForbidden: true,
      targetId: teacher,
      data: {
        slug: school.slug,
        memberId: teacher,
        tgk: true,
        tim: false,
        firstAid: false,
      },
      handler: (ctx) => saveTeacherTeachingAction(ctx, now),
    })
    expect(teaching).toEqual({ ok: false, error: 'not_found' })
  })

  it('lets the teacher save their own mobile only once the leader allows it (AC-6)', async () => {
    expect(await contact(teacherUser, teacher, { mobile: '91234567' })).toEqual(
      { ok: false, error: 'not_allowed' },
    )
    const allowed = await contact(leaderUser, teacher, {
      mobile: '',
      canEditContact: true,
    })
    expect(allowed).toEqual({ ok: true, value: { version: 1 } })
    expect(
      await contact(teacherUser, teacher, {
        version: 1,
        mobile: '91234567',
        canEditContact: false,
      }),
    ).toEqual({ ok: false, error: 'not_allowed' })
    expect(
      await contact(teacherUser, teacher, { version: 1, mobile: '91234567' }),
    ).toEqual({ ok: true, value: { version: 2 } })
    const card = await open(teacherUser, teacher)
    if (!card.ok) throw new Error(card.error)
    expect(card.value.profile.mobile).toBe('91234567')
    expect(card.value.editable.contact).toBe(true)
  })

  // Spec 0023, AC-1, AC-5, AC-14: the leader records the period and a part; the person reads
  // them on their own card; nobody else writes them.
  it('records the approval period and a part for the leader only, shown to the person', async () => {
    const write = <D extends { memberId: string }, R>(
      userId: string,
      data: D,
      handler: Parameters<
        typeof runSchoolAction<D & { slug: string }, R>
      >[1]['handler'],
    ) =>
      runSchoolAction(deps(userId), {
        action: 'teacher.editCard',
        hideForbidden: true,
        targetId: data.memberId,
        data: { slug: school.slug, ...data },
        handler,
      })
    const period = { memberId: teacher, periodEndsOn: '2026-12-31' }
    expect(
      await write(teacherUser, period, (ctx) =>
        saveApprovalPeriodAction(ctx, now),
      ),
    ).toEqual({ ok: false, error: 'not_found' })
    expect(
      await write(leaderUser, period, (ctx) =>
        saveApprovalPeriodAction(ctx, now),
      ),
    ).toEqual({ ok: true, value: { version: 1 } })
    const part = {
      memberId: teacher,
      part: 'general' as const,
      completedOn: '2025-06-01',
    }
    expect(
      await write(teacherUser, part, (ctx) =>
        addContinuingEducationAction(ctx, now),
      ),
    ).toEqual({ ok: false, error: 'not_found' })
    const added = await write(leaderUser, part, (ctx) =>
      addContinuingEducationAction(ctx, now),
    )
    if (!added.ok) throw new Error(added.error)
    expect(
      await write(leaderUser, part, (ctx) =>
        addContinuingEducationAction(ctx, now),
      ),
    ).toEqual({ ok: false, error: 'duplicate' })

    const mine = await runSchoolAction(deps(teacherUser), {
      action: 'school.open',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => getMyTeacherCardAction(ctx, now),
    })
    if (!mine.ok) throw new Error(mine.error)
    expect(mine.value.approval).toMatchObject({
      version: 1,
      period: { start: '2025-01-01', end: '2026-12-31' },
      healthCounted: true,
      health: 'done',
      parts: [{ part: 'general', state: 'done' }],
      otherRows: [],
    })
    expect(mine.value.editable.approval).toBe(false)
    const asLeader = await open(leaderUser, teacher)
    if (!asLeader.ok) throw new Error(asLeader.error)
    expect(asLeader.value.editable.approval).toBe(true)

    expect(
      await write(
        teacherUser,
        { memberId: teacher, id: added.value.id },
        (ctx) => removeContinuingEducationAction(ctx, now),
      ),
    ).toEqual({ ok: false, error: 'not_found' })
    expect(
      await write(
        leaderUser,
        { memberId: teacher, id: added.value.id },
        (ctx) => removeContinuingEducationAction(ctx, now),
      ),
    ).toEqual({ ok: true, value: undefined })
  })

  // Spec 0023, AC-13: the health column's delivery and its state from the board's own rule.
  it('lists the health delivery with Mangler or Skal leveres', async () => {
    await dbs.owner.query(
      `insert into teacher_approval_period (school_id, member_id, period_ends_on)
       values ($1, $2, '2025-12-31'), ($1, $3, '2026-12-31')`,
      [school.id, otherTeacher, leader],
    )
    const listed = await list(leaderUser)
    if (!listed.ok) throw new Error(listed.error)
    const row = (id: string) => listed.value.rows.find((r) => r.id === id)
    expect(row(teacher)).toMatchObject({
      healthDeliveredOn: '2026-08-31',
      healthState: 'done',
    })
    expect(row(otherTeacher)).toMatchObject({
      healthDeliveredOn: undefined,
      healthState: 'missing',
    })
    expect(row(leader)?.healthState).toBe('due')
    expect(row(office)).toBeUndefined()
  })

  it('answers read_only to a write in a closed school, and still opens the card', async () => {
    expect((await open(leaderUser, closedTeacher, closed.slug)).ok).toBe(true)
    expect(
      await contact(
        leaderUser,
        closedTeacher,
        { mobile: '91234567' },
        closed.slug,
      ),
    ).toEqual({ ok: false, error: 'read_only' })
  })
})
