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
import { getApprovalsMatrixAction } from '../../../src/features/teachers/matrix-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0030 through the school handler: the leader alone sees the matrix (AC-1), its columns and
// rows (AC-3, AC-4), each cell with the row the confirm dialog needs (AC-5, AC-8), the period end
// (AC-6), the board's "Klasser" count (AC-11), and a closed school read only.
describe.skipIf(!testEnv)('the approvals matrix action', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let closed: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let teacherUser: string
  let teacher: string
  let deputyUser: string
  let officeUser: string
  let gone: string
  let expiredId: string
  const now = new Date('2026-10-16T10:00:00Z')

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
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    deputyUser = await fx.user()
    const deputy = await fx.member({
      schoolId: school.id,
      userId: deputyUser,
      role: 'deputy_lead',
    })
    // Family names in bokmål order: Andersen, Berg, Øye (Ø last, not with O).
    await dbs.owner.query(
      `update member set family_name = case id when $1 then 'Øye' when $2 then 'Andersen'
         else 'Berg' end where id in ($1, $2, $3)`,
      [teacher, deputy, leader],
    )
    officeUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: officeUser,
      role: 'office',
    })
    gone = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
      status: 'deactivated',
    })
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from, tea_confirmed_on)
       values ($1, 'B', '2026-01-01', '2026-01-10'), ($1, 'B78', '2026-01-01', '2026-01-10')`,
      [school.id],
    )
    // The teacher's B ran out in June; they also hold C, which the school does not offer, and a
    // waiting BE. The deactivated member's B never shows.
    const { rows } = await dbs.owner.query(
      `insert into class_authorisation (school_id, member_id, class_code)
       values ($1, $2, 'B'), ($1, $2, 'C'), ($1, $2, 'BE'), ($1, $3, 'B')
       returning id, class_code, member_id`,
      [school.id, teacher, gone],
    )
    const idOf = (code: string) =>
      rows.find((r) => r.class_code === code && r.member_id === teacher).id
    expiredId = idOf('B')
    await dbs.owner.query(
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', '2025-06-01', '2026-06-30', $4, now()),
              ($1, $3, 'svv', '2026-01-01', '2029-12-31', $4, now())`,
      [school.id, expiredId, idOf('C'), leader],
    )
    await dbs.owner.query(
      `insert into teacher_approval_period (school_id, member_id, period_starts_on, period_ends_on)
       values ($1, $2, '2027-01-01', '2031-12-31')`,
      [school.id, teacher],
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

  const matrix = (userId: string, slug = school.slug) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.list',
      hideForbidden: true,
      data: { slug },
      handler: (ctx) => getApprovalsMatrixAction(ctx, now),
    })

  it('shows the leader every teacher against the offered and held classes', async () => {
    const answer = await matrix(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    const view = answer.value
    expect(view.readOnly).toBe(false)
    expect(view.today).toBe('2026-10-16')
    // B78 has no column; C is held but not offered.
    expect(view.columns).toEqual([
      { code: 'B', label: 'Klasse B', offered: true },
      { code: 'BE', label: 'Klasse BE', offered: false },
      { code: 'C', label: 'Klasse C', offered: false },
    ])
    // The deputy, the leader and the teacher by family name in bokmål order (AC-3); never
    // office or the deactivated member.
    expect(view.rows.map((r) => [r.role, r.name])).toEqual([
      ['deputy_lead', 'Test Andersen'],
      ['faglig_leder', 'Test Berg'],
      ['teacher', 'Test Øye'],
    ])
    expect(view.rows.map((r) => r.memberId)).not.toContain(gone)
    const mine = view.rows.find((r) => r.memberId === teacher)
    expect(mine?.periodEndsOn).toBe('2031-12-31')
    expect(
      mine?.cells.map((c) => [c.classCode, c.state, c.validUntil, c.noRight]),
    ).toEqual([
      ['B', 'expired', '2026-06-30', undefined],
      ['BE', 'waiting', undefined, undefined],
      ['C', 'valid', '2029-12-31', undefined],
    ])
    // The row the card's confirm dialog saves against.
    expect(mine?.cells[0]?.row).toMatchObject({
      id: expiredId,
      version: 1,
      classLabel: 'Klasse B',
      state: 'expired',
    })
    // The board's own count: B is not covered by the leader.
    expect(view.red).toBeGreaterThan(0)
  })

  it('is not found for everyone but the leader', async () => {
    for (const userId of [teacherUser, deputyUser, officeUser]) {
      expect(await matrix(userId)).toEqual({ ok: false, error: 'not_found' })
    }
  })

  it('shows a closed school read only', async () => {
    const answer = await matrix(leaderUser, closed.slug)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.readOnly).toBe(true)
  })
})
