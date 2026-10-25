import { randomUUID } from 'node:crypto'
import { nesteCount, splitToday } from '@gront-lys/core/inbox'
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
  myInboxAction,
  myInboxCountAction,
} from '../../../src/features/inbox/actions.ts'
import { todayExtras } from '../../../src/features/inbox/today-rows.ts'
import {
  addPlanLineAction,
  createPlanAction,
  planSummaryAction,
} from '../../../src/features/planning/actions.ts'
import { readinessSummaryAction } from '../../../src/features/readiness/actions.ts'
import { myApprovalTodayAction } from '../../../src/features/teachers/my-approval.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0034, AC-6: the nav count is the length of I dag's Neste, now that Neste holds the board's
// red rows and a missing plan, and Senere gets the plan's months. One school has a plan with lines
// in November and December and a class nobody covers; the other has no plan this year.
describe.skipIf(!testEnv)(
  'I dag with the readiness rows and the plan rows',
  () => {
    let dbs: TestDbs
    let fx: Fixture
    // 10 November 2026; Senere reaches to 8 February 2027.
    const now = new Date('2026-11-10T10:00:00Z')
    const january = new Date('2026-01-10T10:00:00Z')
    const schools: { slug: string; leaderUser: string; teacherUser: string }[] =
      []

    beforeAll(async () => {
      dbs = connectTestDbs()
      fx = createFixture(dbs.owner)
      for (let i = 0; i < 2; i++) {
        const school = await fx.school()
        // Joined long ago, so this year's grace day for a missing plan was 31 January.
        await dbs.owner.query(
          `update school set created_at = '2025-06-01T10:00:00Z' where id = $1`,
          [school.id],
        )
        const leaderUser = await fx.user()
        await fx.member({
          schoolId: school.id,
          userId: leaderUser,
          role: 'faglig_leder',
        })
        const teacherUser = await fx.user()
        await fx.member({ schoolId: school.id, userId: teacherUser })
        schools.push({ slug: school.slug, leaderUser, teacherUser })
      }
      const [withPlan] = schools
      if (!withPlan) throw new Error('no school')
      // B is offered and nobody holds it: a red class row.
      await dbs.owner.query(
        `insert into class_offered (school_id, class_code, offered_from, tea_confirmed_on)
       select id, 'B', '2026-01-01', '2026-01-10' from school where slug = $1`,
        [withPlan.slug],
      )
      const planId = randomUUID()
      const leaderDeps = deps(withPlan.leaderUser)
      expect(
        await runSchoolAction(leaderDeps, {
          action: 'plan.manage',
          hideForbidden: true,
          data: {
            slug: withPlan.slug,
            id: planId,
            year: 2026,
            lockOn: '2026-01-31',
            method: undefined,
          },
          handler: (ctx) => createPlanAction(ctx, january),
        }),
      ).toMatchObject({ ok: true })
      const teacherId: string = (
        await dbs.owner.query(
          `select m.id from member m join school s on s.id = m.school_id
         where s.slug = $1 and m.role = 'teacher'`,
          [withPlan.slug],
        )
      ).rows[0].id
      // Issue 238: the teacher's period ends 31 December with the MC part missing, and they hold A.
      const leaderId: string = (
        await dbs.owner.query(
          `select m.id from member m join school s on s.id = m.school_id
         where s.slug = $1 and m.role = 'faglig_leder'`,
          [withPlan.slug],
        )
      ).rows[0].id
      const schoolId: string = (
        await dbs.owner.query(`select id from school where slug = $1`, [
          withPlan.slug,
        ])
      ).rows[0].id
      await dbs.owner.query(
        `insert into teacher_approval_period (school_id, member_id, period_starts_on, period_ends_on)
       values ($1, $2, '2025-01-01', '2026-12-31')`,
        [schoolId, teacherId],
      )
      await dbs.owner.query(
        `insert into teacher_continuing_education (school_id, member_id, part, completed_on)
       values ($1, $2, 'general', '2025-03-01')`,
        [schoolId, teacherId],
      )
      const { rows } = await dbs.owner.query(
        `insert into class_authorisation (school_id, member_id, class_code)
       values ($1, $2, 'A') returning id`,
        [schoolId, teacherId],
      )
      await dbs.owner.query(
        `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', '2026-01-10', '2026-12-31', $3, now())`,
        [schoolId, rows[0].id, leaderId],
      )
      for (const month of [11, 12, 12]) {
        expect(
          await runSchoolAction(leaderDeps, {
            action: 'plan.manage',
            hideForbidden: true,
            data: {
              slug: withPlan.slug,
              id: randomUUID(),
              planId,
              memberId: teacherId,
              kind: 'both' as const,
              classCode: undefined,
              topic: `Tema ${month}`,
              when: 'month' as const,
              fromMonth: month,
              toMonth: undefined,
              purpose: 'routine' as const,
              comment: undefined,
              reason: undefined,
            },
            handler: (ctx) => addPlanLineAction(ctx, january),
          }),
        ).toMatchObject({ ok: true })
      }
    })

    afterAll(async () => {
      await fx?.cleanup()
      await dbs?.end()
    })

    function deps(userId: string): SchoolDeps {
      return {
        db: dbs.app.db,
        resolveSession: async () => signedInAs(userId),
        logger: { warn: () => {} },
      }
    }

    // What I dag loads and lays out, and the nav count, for one viewer.
    async function today(slug: string, userId: string) {
      const data = { slug }
      const inbox = await runSchoolAction(deps(userId), {
        action: 'case.list',
        data,
        handler: (ctx) => myInboxAction(ctx, now),
      })
      const plan = await runSchoolAction(deps(userId), {
        action: 'plan.read',
        hideForbidden: true,
        data,
        handler: (ctx) => planSummaryAction(ctx, now),
      })
      const readiness = await runSchoolAction(deps(userId), {
        action: 'readiness.view',
        hideForbidden: true,
        data,
        handler: (ctx) => readinessSummaryAction(ctx, now),
      })
      const own = await runSchoolAction(deps(userId), {
        action: 'school.open',
        hideForbidden: true,
        data,
        handler: (ctx) => myApprovalTodayAction(ctx, now),
      })
      const count = await runSchoolAction(deps(userId), {
        action: 'case.list',
        data,
        handler: (ctx) => myInboxCountAction(ctx, now),
      })
      if (!inbox.ok || !count.ok || !own.ok) throw new Error('inbox refused')
      const extras = todayExtras(
        plan.ok ? plan.value : undefined,
        readiness.ok ? readiness.value : undefined,
        own.value,
      )
      const split = splitToday(inbox.value.items, extras, now)
      return {
        split,
        count: count.value.count,
        items: inbox.value.items,
        extras,
      }
    }

    it('lists the red class in Neste and the plan months in Senere, and counts Neste (AC-1, AC-5, AC-6)', async () => {
      const [school] = schools
      if (!school) throw new Error('no school')
      const { split, count } = await today(school.slug, school.leaderUser)
      expect(split.neste[0]).toMatchObject({
        kind: 'gap',
        gap: { key: 'class:B', title: 'Klasse B', target: { kind: 'classes' } },
      })
      expect(split.neste.some((r) => r.kind === 'missing_plan')).toBe(false)
      expect(
        split.senere.flatMap((r) =>
          r.kind === 'dated' && r.row.kind === 'plan_month'
            ? [[r.row.dueOn, r.row.count, r.row.mine]]
            : [],
        ),
      ).toEqual([
        ['2026-11-30', 1, false],
        ['2026-12-31', 2, false],
      ])
      expect(count).toBe(split.neste.length)
    })

    it('gives the teacher their own months, linking to their plan', async () => {
      const [school] = schools
      if (!school) throw new Error('no school')
      const { split, count } = await today(school.slug, school.teacherUser)
      expect(
        split.senere.flatMap((r) =>
          r.kind === 'dated' && r.row.kind === 'plan_month'
            ? [[r.row.dueOn, r.row.mine]]
            : [],
        ),
      ).toEqual([
        ['2026-11-30', true],
        ['2026-12-31', true],
      ])
      expect(count).toBe(split.neste.length)
    })

    it('tells the teacher what is missing and by when: the MC part in Neste, the health certificate in Senere (issue 238)', async () => {
      const [school] = schools
      if (!school) throw new Error('no school')
      const { split, count } = await today(school.slug, school.teacherUser)
      expect(
        split.neste.flatMap((r) =>
          r.kind === 'gap' && r.gap.subject === 'own'
            ? [[r.gap.gapKind, r.gap.part, r.gap.dueOn, r.gap.classCodes]]
            : [],
        ),
      ).toEqual([['continuing_education_due', 'mc', '2026-12-31', ['A']]])
      expect(
        split.neste.some((r) => r.kind === 'gap' && r.gap.subject !== 'own'),
      ).toBe(false)
      expect(
        split.senere.flatMap((r) =>
          r.kind === 'dated' && r.row.kind === 'own'
            ? [[r.row.gapKind, r.row.dueOn]]
            : [],
        ),
      ).toEqual([['health_due', '2026-12-31']])
      expect(count).toBe(split.neste.length)
    })

    it('gives the faglig leder no own rows: the board has them', async () => {
      const [school] = schools
      if (!school) throw new Error('no school')
      const { split } = await today(school.slug, school.leaderUser)
      expect(
        split.neste.some((r) => r.kind === 'gap' && r.gap.subject === 'own'),
      ).toBe(false)
    })

    it('puts a missing plan past its grace day in Neste and counts it (AC-3, AC-6)', async () => {
      const school = schools[1]
      if (!school) throw new Error('no school')
      const { split, count, items, extras } = await today(
        school.slug,
        school.leaderUser,
      )
      expect(split.neste).toContainEqual({
        kind: 'missing_plan',
        missing: { year: 2026, graceOn: '2026-01-31' },
      })
      expect(count).toBe(split.neste.length)
      expect(count).toBe(nesteCount(items, extras, now))
    })
  },
)
