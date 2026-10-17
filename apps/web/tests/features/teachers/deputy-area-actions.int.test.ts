import { assignDeputyAreaForm, endDeputyAreaForm } from '@gront-lys/core/people'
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
import { deactivateMemberAction } from '../../../src/features/people/actions.ts'
import { getTeacherCardAction } from '../../../src/features/teachers/actions.ts'
import {
  assignDeputyAreaAction,
  endDeputyAreaAction,
} from '../../../src/features/teachers/deputy-area-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0015 through the school handler: the card's "Faglig medansvarlig" section (AC-8, AC-9),
// and only the leader assigns and ends an area (AC-10, AC-11).
describe.skipIf(!testEnv)('the deputy area actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let teacherUser: string
  let teacher: string
  const now = new Date('2026-10-16T10:00:00Z')

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    leader = await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'T', '2026-01-01')`,
      [school.id],
    )
    // The teacher holds a valid T authorisation, the leader none.
    const { rows } = await dbs.owner.query(
      `insert into class_authorisation (school_id, member_id, class_code)
       values ($1, $2, 'T') returning id`,
      [school.id, teacher],
    )
    await dbs.owner.query(
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', '2026-10-01', '2029-12-31', $3, now())`,
      [school.id, rows[0].id, leader],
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

  const open = (userId: string, memberId = teacher) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.viewCard',
      hideForbidden: true,
      targetId: memberId,
      data: { slug: school.slug, memberId },
      handler: (ctx) => getTeacherCardAction(ctx, now),
    })

  const deputyOf = async (userId: string, memberId: string) => {
    const card = await open(userId, memberId)
    if (!card.ok) throw new Error(card.error)
    return card.value.deputy
  }

  const assign = (userId: string) =>
    runSchoolAction(deps(userId), {
      action: 'deputyArea.assign',
      hideForbidden: true,
      targetId: teacher,
      data: {
        slug: school.slug,
        ...assignDeputyAreaForm.parse({
          memberId: teacher,
          area: 'tractor',
          practiceConfirmed: true,
        }),
      },
      handler: (ctx) => assignDeputyAreaAction(ctx, now),
    })

  it('shows the areas, why Tildel is off, and Tildel to the leader only (AC-8, AC-9)', async () => {
    // The person reads only their own areas, here none (AC-1).
    const own = await open(teacherUser)
    if (!own.ok) throw new Error(own.error)
    expect(own.value.deputy).toMatchObject({
      shown: true,
      canAssign: false,
      areas: [],
    })
    for (const user of [leaderUser]) {
      const card = await open(user)
      if (!card.ok) throw new Error(card.error)
      const { deputy } = card.value
      expect(deputy.shown).toBe(true)
      expect(deputy.canAssign).toBe(true)
      expect(
        deputy.areas.map((a) => [a.area, a.eligibility, a.held, a.holder]),
      ).toEqual([
        [
          'mc',
          { ok: false, reason: 'no_offered_classes' },
          undefined,
          undefined,
        ],
        [
          'am146',
          { ok: false, reason: 'no_offered_classes' },
          undefined,
          undefined,
        ],
        ['tractor', { ok: true }, undefined, undefined],
      ])
      expect(deputy.areas[2]?.leaderCovers).toBe(false)
    }
  })

  it('lets the leader assign and end, and answers not found to the teacher (AC-10, AC-11)', async () => {
    expect(await assign(teacherUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await assign(leaderUser)).toEqual({ ok: true, value: undefined })
    const card = await open(leaderUser)
    if (!card.ok) throw new Error(card.error)
    expect(card.value.role).toBe('deputy_lead')
    const tractor = card.value.deputy.areas[2]
    expect(tractor?.held?.since).toBe('2026-10-16')
    const assignmentId = tractor?.held?.assignmentId ?? ''
    const end = (userId: string) =>
      runSchoolAction(deps(userId), {
        action: 'deputyArea.assign',
        hideForbidden: true,
        data: {
          slug: school.slug,
          ...endDeputyAreaForm.parse({ assignmentId }),
        },
        handler: (ctx) => endDeputyAreaAction(ctx, now),
      })
    expect(await end(teacherUser)).toEqual({ ok: false, error: 'not_found' })
    expect(await end(leaderUser)).toEqual({ ok: true, value: undefined })
    const after = await open(leaderUser)
    if (!after.ok) throw new Error(after.error)
    expect(after.value.role).toBe('teacher')
    expect(after.value.deputy.history.map((h) => h.area)).toEqual(['tractor'])
    expect(after.value.deputy.noArea).toBe(false)
  })

  it('shows a person only their own areas, never another holder, and no section on a leader card (AC-1, AC-8)', async () => {
    expect(await assign(leaderUser)).toEqual({ ok: true, value: undefined })
    const ownHeld = await deputyOf(teacherUser, teacher)
    expect(ownHeld.areas.map((a) => [a.area, a.held?.since])).toEqual([
      ['tractor', '2026-10-16'],
    ])
    const otherUser = await fx.user()
    const other = await fx.member({ schoolId: school.id, userId: otherUser })
    const otherOwn = await deputyOf(otherUser, other)
    expect(otherOwn).toMatchObject({ shown: true, areas: [], noArea: false })
    const leaderSees = await deputyOf(leaderUser, other)
    expect(leaderSees.areas[2]?.holder?.id).toBe(teacher)
    expect((await deputyOf(leaderUser, leader)).shown).toBe(false)
  })

  it('tells only the leader about a deputy with no area (AC-8)', async () => {
    const loneUser = await fx.user()
    const lone = await fx.member({
      schoolId: school.id,
      userId: loneUser,
      role: 'deputy_lead',
    })
    expect((await deputyOf(leaderUser, lone)).noArea).toBe(true)
    expect((await deputyOf(loneUser, lone)).noArea).toBe(false)
  })

  it('refuses "Deaktiver" on the people page while the member holds an area (AC-11)', async () => {
    const deactivate = await runSchoolAction(deps(leaderUser), {
      action: 'member.deactivate',
      hideForbidden: true,
      targetId: teacher,
      data: { slug: school.slug, memberId: teacher },
      handler: (ctx) => deactivateMemberAction(ctx, now),
    })
    expect(deactivate).toEqual({ ok: false, error: 'deputy_areas_open' })
    const { rows } = await dbs.owner.query(
      'select status from member where id = $1',
      [teacher],
    )
    expect(rows[0]?.status).toBe('active')
  })

  it('answers read_only in a closed school and shows no buttons (AC-1)', async () => {
    await dbs.owner.query(
      "update school set status = 'closed', closed_at = now() where id = $1",
      [school.id],
    )
    expect(await assign(leaderUser)).toEqual({
      ok: false,
      error: 'read_only',
    })
    const deputy = await deputyOf(leaderUser, teacher)
    expect(deputy.shown).toBe(true)
    expect(deputy.canAssign).toBe(false)
  })
})
