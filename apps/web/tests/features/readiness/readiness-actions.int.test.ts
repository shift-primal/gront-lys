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
  getReadinessAction,
  readinessSummaryAction,
} from '../../../src/features/readiness/actions.ts'
import { gapText } from '../../../src/features/readiness/words.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0022 through the school handler: the leader alone sees the board (AC-1), the board and
// the summary give the same counts (AC-2, AC-10), every fix carries the row its dialog needs
// (AC-7), and a closed school shows the board read only.
describe.skipIf(!testEnv)('the readiness board actions', () => {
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
    await fx.member({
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
    // B is offered but not seen in TEA; S is.
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from, tea_confirmed_on)
       values ($1, 'B', '2026-01-01', null), ($1, 'S', '2026-01-01', '2026-01-10')`,
      [school.id],
    )
    // The teacher's B authorisation ran out in June; the leader holds none.
    const { rows } = await dbs.owner.query(
      `insert into class_authorisation (school_id, member_id, class_code)
       values ($1, $2, 'B') returning id`,
      [school.id, teacher],
    )
    expiredId = rows[0].id
    await dbs.owner.query(
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', '2025-06-01', '2026-06-30', $3, now())`,
      [school.id, expiredId, leader],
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

  const board = (userId: string, slug = school.slug) =>
    runSchoolAction(deps(userId), {
      action: 'readiness.view',
      hideForbidden: true,
      data: { slug },
      handler: (ctx) => getReadinessAction(ctx, now),
    })

  const summary = (userId: string) =>
    runSchoolAction(deps(userId), {
      action: 'readiness.view',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => readinessSummaryAction(ctx, now),
    })

  it('shows the leader every offered class with its cover, TEA and gaps', async () => {
    const answer = await board(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    const view = answer.value
    expect(view.readOnly).toBe(false)
    expect(view.today).toBe('2026-10-16')
    expect(view.classes.map((c) => [c.code, c.tone])).toEqual([
      ['B', 'danger'],
      ['S', 'warning'],
    ])
    const b = view.classes[0]
    expect(b?.cover).toEqual({ by: 'none' })
    expect(b?.teacherCount).toBe(0)
    expect(b?.gaps.map((g) => g.kind)).toEqual(['not_covered', 'tea_missing'])
    // Not covered: the leader's own card at "Klassegodkjenninger", named.
    expect(b?.gaps[0]?.fix).toEqual({
      kind: 'card',
      memberId: leader,
      name: 'Test Testesen',
      section: 'klassegodkjenninger',
    })
    // TEA: the offered row the dialog saves against.
    expect(b?.gaps[1]?.fix).toMatchObject({
      kind: 'tea',
      row: { code: 'B', version: 1, teaConfirmedOn: undefined },
    })
    expect(view.classes[1]?.gaps.map((g) => g.kind)).toEqual(['no_teacher'])
  })

  it('lists the people with gaps, red first, with the confirm row', async () => {
    const answer = await board(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    const [first, ...rest] = answer.value.people
    expect(first?.memberId).toBe(teacher)
    expect(first?.gaps[0]).toMatchObject({
      kind: 'authorisation_expired',
      tone: 'danger',
      date: '2026-06-30',
      classLabel: 'Klasse B',
      fix: {
        kind: 'confirm',
        row: { id: expiredId, classCode: 'B', state: 'expired' },
      },
    })
    // No one here has a period end recorded yet (spec 0023, AC-7), and the school has no annual
    // plan, so the teacher and the deputy have no line in it (spec 0025, AC-14).
    expect(rest.flatMap((p) => p.gaps.map((g) => g.kind)).sort()).toEqual([
      'approval_period_missing',
      'approval_period_missing',
      'deputy_without_area',
      'leader_course_missing',
      'plan_line_missing',
    ])
    expect(first?.gaps.map((g) => g.kind)).toContain('approval_period_missing')
    expect(first?.gaps.map((g) => g.kind)).toContain('plan_line_missing')
  })

  it('gives the summary the board’s own counts', async () => {
    const answer = await board(leaderUser)
    const counts = await summary(leaderUser)
    if (!answer.ok || !counts.ok) throw new Error('refused')
    // B and the teacher are red; S, the deputy, the leader and the school yellow: its change
    // notice is not set up (spec 0038, AC-3).
    expect(answer.value.school.gaps.map((g) => g.kind)).toEqual([
      'change_notice_not_started',
    ])
    expect(answer.value.counts).toEqual({ red: 2, yellow: 4 })
    expect(counts.value.counts).toEqual(answer.value.counts)
  })

  // Spec 0034, AC-1: I dag's red rows, one per class or person, worded by the worst gap and
  // leading to where it is fixed.
  it('gives I dag one row per red class and person, named, with the rest counted', async () => {
    const answer = await summary(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    expect(
      answer.value.red.map((r) => ({
        key: r.key,
        title: r.title,
        code: r.code,
        leader: r.leader,
        more: r.more,
        target: r.target,
      })),
    ).toEqual([
      {
        key: 'class:B',
        title: 'Klasse B',
        code: 'B',
        leader: false,
        more: 1,
        target: { kind: 'classes' },
      },
      {
        key: `person:${teacher}`,
        title: 'Test Testesen',
        code: undefined,
        leader: false,
        more: 2,
        target: {
          kind: 'card',
          memberId: teacher,
          section: 'klassegodkjenninger',
        },
      },
    ])
    expect(answer.value.red.map((r) => r.gap.kind)).toEqual([
      'not_covered',
      'authorisation_expired',
    ])
    const first = answer.value.red[0]
    expect(first && gapText(first.gap)).toBe(
      'Ingen faglig leder eller medansvarlig med gyldig godkjenning i Klasse B',
    )
    // I dag opens no dialog, so the rows carry no fix.
    expect(answer.value.red.every((r) => r.gap.fix === undefined)).toBe(true)
  })

  it('is not found for everyone but the leader', async () => {
    for (const userId of [teacherUser, deputyUser, officeUser]) {
      expect(await board(userId)).toEqual({ ok: false, error: 'not_found' })
      expect(await summary(userId)).toEqual({ ok: false, error: 'not_found' })
    }
  })

  // Spec 0023, AC-8, AC-9: with a period ending this year, the leader owes the health
  // certificate, the general part and the leader part, each linking to the card.
  it('lists what the approval period still owes, worded, with the card section', async () => {
    await dbs.owner.query(
      `insert into teacher_approval_period (school_id, member_id, period_starts_on, period_ends_on)
       values ($1, $2, '2025-01-01', '2026-12-31')`,
      [school.id, leader],
    )
    await dbs.owner.query(
      `insert into teacher_continuing_education (school_id, member_id, part, completed_on)
       values ($1, $2, 'general', '2026-03-01')`,
      [school.id, leader],
    )
    const answer = await board(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    const mine = answer.value.people.find((p) => p.memberId === leader)
    expect(
      mine?.gaps.map((g) => [g.kind, g.tone, g.rule, g.part ?? '']),
    ).toEqual([
      ['health_due', 'warning', 'tlf_18_5', ''],
      ['continuing_education_due', 'warning', 'tlf_19_3', 'leader'],
      ['leader_course_missing', 'warning', 'tlf_5_1', ''],
    ])
    const [health, part] = mine?.gaps ?? []
    expect(health?.fix).toMatchObject({ kind: 'card', section: 'godkjenning' })
    expect(part?.fix).toMatchObject({ kind: 'card', section: 'godkjenning' })
    expect(part && gapText(part)).toBe(
      'Faglig leder (3 dager) er ikke registrert som fullført. Fristen er 31. desember 2026',
    )
    // Spec 0034, AC-4: the dated ones come to Senere on I dag, leading to the card's section.
    const rows = await summary(leaderUser)
    if (!rows.ok) throw new Error(rows.error)
    expect(
      rows.value.dated
        .filter((d) => d.target.kind === 'card' && d.target.memberId === leader)
        .map((d) => [d.gap.kind, d.dueOn, d.always, d.title, d.target]),
    ).toEqual(
      ['health_due', 'continuing_education_due'].map((kind) => [
        kind,
        '2026-12-31',
        true,
        'Test Testesen',
        { kind: 'card', memberId: leader, section: 'godkjenning' },
      ]),
    )
  })

  it('shows a closed school read only', async () => {
    const answer = await board(leaderUser, closed.slug)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.readOnly).toBe(true)
    expect(answer.value.classes).toEqual([])
  })
})
