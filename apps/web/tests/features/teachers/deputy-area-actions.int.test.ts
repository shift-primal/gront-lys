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

  const open = (userId: string) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.viewCard',
      hideForbidden: true,
      targetId: teacher,
      data: { slug: school.slug, memberId: teacher },
      handler: (ctx) => getTeacherCardAction(ctx, now),
    })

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
})
