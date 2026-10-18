import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { changeMemberRole } from '../src/people-admin.ts'
import {
  addContinuingEducation,
  addTeacherCompetence,
  competenceMemberId,
  listTeachers,
  readTeacherCard,
  removeContinuingEducation,
  removeTeacherCompetence,
  saveApprovalPeriod,
  saveTeacherCompetence,
  saveTeacherContact,
  saveTeacherEmployment,
  saveTeacherHealth,
  saveTeacherTeaching,
} from '../src/teachers.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0013: the teacher card's writes, their member events, leaving, and the database guard on
// the app role (AC-9, AC-12 to AC-15).
describe.skipIf(!testEnv)('teacher list and card (spec 0013)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  let teacher: string
  let otherAccount: string
  let other: string
  let officeAccount: string
  let office: string
  const now = new Date('2026-10-14T10:00:00Z')
  const today = '2026-10-14'

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    s = await fx.school()
    leaderAccount = await fx.user()
    leader = await fx.member({
      schoolId: s.id,
      userId: leaderAccount,
      role: 'faglig_leder',
    })
    teacherAccount = await fx.user()
    teacher = await fx.member({ schoolId: s.id, userId: teacherAccount })
    otherAccount = await fx.user()
    other = await fx.member({ schoolId: s.id, userId: otherAccount })
    officeAccount = await fx.user()
    office = await fx.member({
      schoolId: s.id,
      userId: officeAccount,
      role: 'office',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function as<T>(account: string, fn: (tx: Tx) => Promise<T>) {
    return withSchool(dbs.app.db, { userId: account, slug: s.slug }, fn)
  }

  async function run<T>(account: string, fn: (tx: Tx) => Promise<T>) {
    const result = await as(account, fn)
    if (!result.ok) throw new Error(result.error)
    return result.value
  }

  const asLeader = <T>(fn: (tx: Tx) => Promise<T>) => run(leaderAccount, fn)

  async function stateAs(account: string, statement: ReturnType<typeof sql>) {
    try {
      await as(account, (tx) => tx.execute(statement))
      return 'ok'
    } catch (error) {
      return sqlState(Promise.reject(error))
    }
  }

  const byLeader = (memberId: string) => ({
    schoolId: s.id,
    actorMemberId: leader,
    actorRole: 'faglig_leder' as const,
    memberId,
    now,
  })

  // One transaction shares one created_at, so its events sort by kind.
  async function events(memberId: string) {
    const { rows } = await dbs.owner.query(
      'select kind, actor_member_id from member_event where member_id = $1 order by created_at, kind',
      [memberId],
    )
    return rows.map((r) => r.kind as string)
  }

  async function profile(memberId: string) {
    const { rows } = await dbs.owner.query(
      'select * from teacher_profile where member_id = $1',
      [memberId],
    )
    return rows[0] as Record<string, unknown> | undefined
  }

  async function newTeacher(status?: string) {
    const account = status === 'no_login' ? undefined : await fx.user()
    return fx.member({ schoolId: s.id, userId: account, status })
  }

  describe('profile sections (AC-5, AC-12, AC-13)', () => {
    it('writes no row and no event for a first save of default values', async () => {
      const saved = await asLeader((tx) =>
        saveTeacherTeaching(tx, {
          ...byLeader(teacher),
          version: undefined,
          tgk: false,
          tim: false,
          firstAid: false,
        }),
      )
      expect(saved).toEqual({ ok: true, value: { version: undefined } })
      expect(await profile(teacher)).toBeUndefined()
      expect(await events(teacher)).toEqual([])
    })

    it('creates the row on the first save and records each changed group once', async () => {
      const saved = await asLeader((tx) =>
        saveTeacherContact(tx, {
          ...byLeader(teacher),
          version: undefined,
          mobile: '91234567',
          canEditContact: true,
        }),
      )
      expect(saved).toEqual({ ok: true, value: { version: 1 } })
      expect(await events(teacher)).toEqual([
        'contact_changed',
        'contact_permission_changed',
      ])
    })

    it('answers stale for a first save when the row exists, and for an old version', async () => {
      const first = await asLeader((tx) =>
        saveTeacherTeaching(tx, {
          ...byLeader(teacher),
          version: undefined,
          tgk: true,
          tim: false,
          firstAid: false,
        }),
      )
      expect(first).toEqual({ ok: false, error: 'stale' })
      const saved = await asLeader((tx) =>
        saveTeacherTeaching(tx, {
          ...byLeader(teacher),
          version: 1,
          tgk: true,
          tim: true,
          firstAid: true,
        }),
      )
      expect(saved).toEqual({ ok: true, value: { version: 2 } })
      const old = await asLeader((tx) =>
        saveTeacherContact(tx, {
          ...byLeader(teacher),
          version: 1,
          mobile: '99999999',
          canEditContact: true,
        }),
      )
      expect(old).toEqual({ ok: false, error: 'stale' })
      expect((await events(teacher)).at(-1)).toBe('teaching_changed')
    })

    it('leaves one row when two first saves race', async () => {
      const fresh = await newTeacher()
      const save = (mobile: string) =>
        asLeader((tx) =>
          saveTeacherContact(tx, {
            ...byLeader(fresh),
            version: undefined,
            mobile,
            canEditContact: undefined,
          }),
        )
      const results = await Promise.all([save('91111111'), save('92222222')])
      expect(results.filter((r) => r.ok)).toHaveLength(1)
      expect(results.filter((r) => !r.ok)).toEqual([
        { ok: false, error: 'stale' },
      ])
      const { rows } = await dbs.owner.query(
        'select count(*)::int as n from teacher_profile where member_id = $1',
        [fresh],
      )
      expect(rows[0].n).toBe(1)
    })

    it('answers not_found for an office member and writes nothing (AC-14)', async () => {
      const saved = await asLeader((tx) =>
        saveTeacherContact(tx, {
          ...byLeader(office),
          version: undefined,
          mobile: '91234567',
          canEditContact: undefined,
        }),
      )
      expect(saved).toEqual({ ok: false, error: 'not_found' })
    })
  })

  describe('own contact (AC-6, AC-15)', () => {
    const bySelf = (version: number | undefined, mobile: string) => ({
      schoolId: s.id,
      actorMemberId: teacher,
      actorRole: 'teacher' as const,
      memberId: teacher,
      now,
      version,
      mobile,
      canEditContact: undefined,
    })

    it('lets the teacher change their own mobile while the switch is on, and logs it', async () => {
      const v = (await profile(teacher))?.version as number
      const saved = await run(teacherAccount, (tx) =>
        saveTeacherContact(tx, bySelf(v, '+4790000000')),
      )
      expect(saved).toEqual({ ok: true, value: { version: v + 1 } })
      expect((await profile(teacher))?.mobile).toBe('+4790000000')
      expect((await events(teacher)).at(-1)).toBe('contact_changed')
    })

    it('refuses with not_allowed when the switch is off, or the switch is sent', async () => {
      const v = (await profile(teacher))?.version as number
      expect(
        await run(teacherAccount, (tx) =>
          saveTeacherContact(tx, {
            ...bySelf(v, '90000001'),
            canEditContact: false,
          }),
        ),
      ).toEqual({ ok: false, error: 'not_allowed' })
      await asLeader((tx) =>
        saveTeacherContact(tx, {
          ...byLeader(teacher),
          version: v,
          mobile: '+4790000000',
          canEditContact: false,
        }),
      )
      expect(
        await run(teacherAccount, (tx) =>
          saveTeacherContact(tx, bySelf(v + 1, '90000001')),
        ),
      ).toEqual({ ok: false, error: 'not_allowed' })
    })

    it('refuses a teacher every other column in the database, and the mobile once the switch is off', async () => {
      expect(
        await stateAs(
          teacherAccount,
          sql`update teacher_profile set mobile = '90000002' where member_id = ${teacher}`,
        ),
      ).toBe('42501')
      await dbs.owner.query(
        'update teacher_profile set teacher_can_edit_contact = true where member_id = $1',
        [teacher],
      )
      expect(
        await stateAs(
          teacherAccount,
          sql`update teacher_profile set mobile = '90000002' where member_id = ${teacher}`,
        ),
      ).toBe('ok')
      for (const statement of [
        sql`update teacher_profile set teaches_tgk = false where member_id = ${teacher}`,
        sql`update teacher_profile set teacher_can_edit_contact = false where member_id = ${teacher}`,
        sql`update teacher_profile set member_id = ${other} where member_id = ${teacher}`,
        sql`insert into teacher_profile (school_id, member_id) values (${s.id}, ${teacher})`,
        sql`insert into teacher_health (school_id, member_id, delivered_on) values (${s.id}, ${teacher}, ${today})`,
        sql`insert into teacher_approval_period (school_id, member_id, period_ends_on) values (${s.id}, ${teacher}, '2026-12-31')`,
        sql`insert into teacher_continuing_education (school_id, member_id, part, completed_on) values (${s.id}, ${teacher}, 'general', ${today})`,
        sql`insert into teacher_competence (school_id, member_id, kind, valid_from) values (${s.id}, ${teacher}, 'other', ${today})`,
      ]) {
        expect(await stateAs(teacherAccount, statement)).toBe('42501')
      }
      // A DELETE the policy hides finds no row.
      await stateAs(
        teacherAccount,
        sql`delete from teacher_profile where member_id = ${teacher}`,
      )
      expect(await profile(teacher)).toBeDefined()
    })

    it('lets a teacher record their own contact_changed, and nothing else', async () => {
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into member_event (school_id, actor_member_id, member_id, kind) values (${s.id}, ${teacher}, ${teacher}, 'contact_changed')`,
        ),
      ).toBe('ok')
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into member_event (school_id, actor_member_id, member_id, kind) values (${s.id}, ${teacher}, ${teacher}, 'health_changed')`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into member_event (school_id, actor_member_id, member_id, kind) values (${s.id}, ${teacher}, ${other}, 'contact_changed')`,
        ),
      ).toBe('42501')
    })

    it('shows a teacher only their own rows, and office or the platform none (AC-15)', async () => {
      await asLeader((tx) =>
        saveTeacherHealth(tx, {
          ...byLeader(other),
          version: undefined,
          deliveredOn: '2026-08-01',
          today,
        }),
      )
      const seen = await run(teacherAccount, (tx) =>
        tx.execute(sql`select member_id from teacher_health`),
      )
      expect(seen.rows).toEqual([])
      const own = await run(teacherAccount, (tx) =>
        tx.execute(sql`select member_id from teacher_profile`),
      )
      expect(own.rows).toEqual([{ member_id: teacher }])
      const asOffice = await run(officeAccount, (tx) =>
        tx.execute(
          sql`select 1 from teacher_profile union all select 1 from teacher_health`,
        ),
      )
      expect(asOffice.rows).toEqual([])
      expect(
        await sqlState(
          dbs.platform.db.execute(sql`select 1 from teacher_profile`),
        ),
      ).toBe('42501')
    })

    it('refuses an office member’s record even for the leader (AC-14)', async () => {
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into teacher_competence (school_id, member_id, kind, valid_from) values (${s.id}, ${office}, 'other', ${today})`,
        ),
      ).toBe('23514')
    })
  })

  describe('health (AC-7, spec 0023 AC-3)', () => {
    it('sets, changes, keeps and removes the date, one event each', async () => {
      const fresh = await newTeacher()
      const save = (version: number | undefined, deliveredOn?: string) =>
        asLeader((tx) =>
          saveTeacherHealth(tx, {
            ...byLeader(fresh),
            version,
            deliveredOn,
            today,
          }),
        )
      expect(await save(undefined, '2026-08-01')).toEqual({
        ok: true,
        value: { version: 1 },
      })
      expect(await save(1, '2026-09-01')).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await save(2, '2026-09-01')).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await save(1, '2026-09-15')).toEqual({ ok: false, error: 'stale' })
      expect(await save(2, '2047-01-01')).toEqual({
        ok: false,
        error: 'invalid_date',
      })
      // Spec 0023, AC-3: a delivery is never after today.
      expect(await save(2, '2026-10-15')).toEqual({
        ok: false,
        error: 'in_future',
      })
      expect(await save(2)).toEqual({ ok: true, value: { version: undefined } })
      expect(await events(fresh)).toEqual([
        'health_changed',
        'health_changed',
        'health_removed',
      ])
    })
  })

  describe('approval period and etterutdanning (spec 0023)', () => {
    it('sets, changes, keeps and removes the period end, one event each (AC-1, AC-16)', async () => {
      const fresh = await newTeacher()
      const save = (version: number | undefined, periodEndsOn?: string) =>
        asLeader((tx) =>
          saveApprovalPeriod(tx, {
            ...byLeader(fresh),
            version,
            periodEndsOn,
            today,
          }),
        )
      expect(await save(undefined, '2026-12-31')).toEqual({
        ok: true,
        value: { version: 1 },
      })
      expect(await save(1, '2031-12-31')).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await save(2, '2031-12-31')).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await save(1, '2030-12-31')).toEqual({ ok: false, error: 'stale' })
      expect(await save(2, '2047-12-31')).toEqual({
        ok: false,
        error: 'invalid_date',
      })
      expect(await save(2)).toEqual({ ok: true, value: { version: undefined } })
      expect(await save(undefined)).toEqual({
        ok: true,
        value: { version: undefined },
      })
      expect(await events(fresh)).toEqual([
        'approval_period_changed',
        'approval_period_changed',
        'approval_period_removed',
      ])
    })

    it('adds and removes a part, refusing a duplicate and a future day (AC-5, AC-16)', async () => {
      const fresh = await newTeacher()
      const add = (part: 'general' | 'mc', completedOn: string) =>
        asLeader((tx) =>
          addContinuingEducation(tx, {
            ...byLeader(fresh),
            part,
            completedOn,
            today,
          }),
        )
      const first = await add('general', '2025-03-01')
      if (!first.ok) throw new Error(first.error)
      expect(await add('general', '2025-03-01')).toEqual({
        ok: false,
        error: 'duplicate',
      })
      expect((await add('general', '2026-02-01')).ok).toBe(true)
      expect(await add('mc', '2026-10-15')).toEqual({
        ok: false,
        error: 'in_future',
      })
      const remove = (id: string) =>
        asLeader((tx) =>
          removeContinuingEducation(tx, { ...byLeader(fresh), id }),
        )
      expect(await remove(first.value.id)).toEqual({
        ok: true,
        value: undefined,
      })
      expect(await remove(first.value.id)).toEqual({
        ok: false,
        error: 'stale',
      })
      // A row of another member is never removed through this card.
      const elsewhere = await newTeacher()
      const theirs = await asLeader((tx) =>
        addContinuingEducation(tx, {
          ...byLeader(elsewhere),
          part: 'general',
          completedOn: '2025-03-01',
          today,
        }),
      )
      if (!theirs.ok) throw new Error(theirs.error)
      expect(await remove(theirs.value.id)).toEqual({
        ok: false,
        error: 'stale',
      })
      expect(await events(fresh)).toEqual([
        'continuing_education_added',
        'continuing_education_added',
        'continuing_education_removed',
      ])
      const card = await asLeader((tx) =>
        readTeacherCard(tx, { memberId: fresh, withHealth: true }),
      )
      expect(card?.continuingEducation.map((r) => r.completedOn)).toEqual([
        '2026-02-01',
      ])
    })

    it('reads the period, health and parts on the card, and only with the health rule (AC-14)', async () => {
      const fresh = await newTeacher()
      await asLeader(async (tx) => {
        await saveApprovalPeriod(tx, {
          ...byLeader(fresh),
          version: undefined,
          periodEndsOn: '2026-12-31',
          today,
        })
        await saveTeacherHealth(tx, {
          ...byLeader(fresh),
          version: undefined,
          deliveredOn: '2026-08-01',
          today,
        })
        await addContinuingEducation(tx, {
          ...byLeader(fresh),
          part: 'general',
          completedOn: '2025-05-01',
          today,
        })
      })
      const card = await asLeader((tx) =>
        readTeacherCard(tx, { memberId: fresh, withHealth: true }),
      )
      expect(card?.approvalPeriod).toEqual({ endsOn: '2026-12-31', version: 1 })
      expect(card?.health).toEqual({ deliveredOn: '2026-08-01', version: 1 })
      expect(
        card?.continuingEducation.map((r) => [r.part, r.completedOn]),
      ).toEqual([['general', '2025-05-01']])
      const hidden = await asLeader((tx) =>
        readTeacherCard(tx, { memberId: fresh, withHealth: false }),
      )
      expect(hidden?.approvalPeriod).toBeUndefined()
      expect(hidden?.continuingEducation).toEqual([])
      const listed = await asLeader((tx) =>
        listTeachers(tx, { q: undefined, status: 'current', page: 1 }),
      )
      expect(listed.rows.find((r) => r.id === fresh)).toMatchObject({
        healthDeliveredOn: '2026-08-01',
        approvalPeriodEndsOn: '2026-12-31',
      })
    })

    it('shows the person their own rows and hides another person’s (AC-14)', async () => {
      await asLeader(async (tx) => {
        for (const memberId of [teacher, other]) {
          await saveApprovalPeriod(tx, {
            ...byLeader(memberId),
            version: undefined,
            periodEndsOn: '2027-12-31',
            today,
          })
          await addContinuingEducation(tx, {
            ...byLeader(memberId),
            part: 't',
            completedOn: '2026-03-03',
            today,
          })
        }
      })
      for (const table of [
        'teacher_approval_period',
        'teacher_continuing_education',
      ]) {
        const seen = await run(teacherAccount, (tx) =>
          tx.execute(sql.raw(`select member_id from ${table}`)),
        )
        expect(seen.rows, table).toEqual([{ member_id: teacher }])
        const asOffice = await run(officeAccount, (tx) =>
          tx.execute(sql.raw(`select 1 from ${table}`)),
        )
        expect(asOffice.rows, table).toEqual([])
        expect(
          await stateAs(
            teacherAccount,
            sql.raw(`update ${table} set member_id = member_id`),
          ),
        ).toBe('ok')
        expect(
          await sqlState(
            dbs.platform.db.execute(sql.raw(`select 1 from ${table}`)),
          ),
        ).toBe('42501')
      }
      // The self update above touched nothing: no UPDATE policy lets the person through.
      const { rows } = await dbs.owner.query(
        'select version from teacher_approval_period where member_id = $1',
        [teacher],
      )
      expect(rows[0]).toEqual({ version: 1 })
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into teacher_approval_period (school_id, member_id, period_ends_on) values (${s.id}, ${office}, '2026-12-31')`,
        ),
      ).toBe('23514')
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into teacher_continuing_education (school_id, member_id, part, completed_on) values (${s.id}, ${teacher}, 'unknown', ${today})`,
        ),
      ).toBe('23514')
    })
  })

  describe('leaving (AC-8, AC-9)', () => {
    const leave = (memberId: string, version: number | undefined) =>
      asLeader((tx) =>
        saveTeacherEmployment(tx, {
          ...byLeader(memberId),
          version,
          status: 'left',
          employedFrom: '2020-01-01',
          employedTo: today,
          today,
        }),
      )

    it('sets left, deletes the health date and deactivates the member, all logged', async () => {
      const fresh = await newTeacher()
      await asLeader((tx) =>
        saveTeacherHealth(tx, {
          ...byLeader(fresh),
          version: undefined,
          deliveredOn: '2026-08-01',
          today,
        }),
      )
      // Spec 0023, AC-15: the period end and the part rows stay.
      await dbs.owner.query(
        `insert into teacher_approval_period (school_id, member_id, period_ends_on)
         values ($1, $2, '2026-12-31')`,
        [s.id, fresh],
      )
      await dbs.owner.query(
        `insert into teacher_continuing_education (school_id, member_id, part, completed_on)
         values ($1, $2, 'general', '2025-05-01')`,
        [s.id, fresh],
      )
      expect(await leave(fresh, undefined)).toEqual({
        ok: true,
        value: { version: 1 },
      })
      expect((await profile(fresh))?.employment_status).toBe('left')
      const { rows } = await dbs.owner.query(
        `select m.status, (select count(*)::int from teacher_health h where h.member_id = m.id) as health
           from member m where m.id = $1`,
        [fresh],
      )
      expect(rows[0]).toEqual({ status: 'deactivated', health: 0 })
      const { rows: kept } = await dbs.owner.query(
        `select (select count(*)::int from teacher_approval_period where member_id = $1) as period,
           (select count(*)::int from teacher_continuing_education where member_id = $1) as parts`,
        [fresh],
      )
      expect(kept[0]).toEqual({ period: 1, parts: 1 })
      expect(await events(fresh)).toEqual([
        'health_changed',
        'employment_changed',
        'health_removed',
        'member_deactivated',
      ])
    })

    it('withdraws an invited member first, and deactivates a no_login one', async () => {
      const invited = await newTeacher('invited')
      await dbs.owner.query(
        `insert into member_invite (school_id, member_id, email, created_by_user_id)
         values ($1, $2, $3, $4)`,
        [s.id, invited, `inv-${invited}@example.no`, leaderAccount],
      )
      expect((await leave(invited, undefined)).ok).toBe(true)
      expect(await events(invited)).toEqual([
        'employment_changed',
        'invite_withdrawn',
        'member_deactivated',
      ])
      const noLogin = await newTeacher('no_login')
      expect((await leave(noLogin, undefined)).ok).toBe(true)
      const { rows } = await dbs.owner.query(
        'select status from member where id = any ($1) order by status',
        [[invited, noLogin]],
      )
      expect(rows.map((r) => r.status)).toEqual(['deactivated', 'deactivated'])
    })

    it('refuses the faglig leder, a current deputy area, and any change once deactivated', async () => {
      expect(await leave(leader, undefined)).toEqual({
        ok: false,
        error: 'not_allowed',
      })
      const deputy = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'deputy_lead',
      })
      await dbs.owner.query(
        `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
         values ($1, 'mc', $2, '2026-01-01')`,
        [s.id, deputy],
      )
      expect(await leave(deputy, undefined)).toEqual({
        ok: false,
        error: 'deputy_areas_open',
      })
      expect(await profile(deputy)).toBeUndefined()
      const gone = await newTeacher('deactivated')
      expect(
        await asLeader((tx) =>
          saveTeacherEmployment(tx, {
            ...byLeader(gone),
            version: undefined,
            status: 'active',
            employedFrom: '2020-01-01',
            employedTo: undefined,
            today,
          }),
        ),
      ).toEqual({ ok: false, error: 'member_deactivated' })
    })
  })

  describe('role change to office (AC-14)', () => {
    it('is refused while a profile that is not left exists', async () => {
      const fresh = await newTeacher()
      await asLeader((tx) =>
        saveTeacherTeaching(tx, {
          ...byLeader(fresh),
          version: undefined,
          tgk: true,
          tim: false,
          firstAid: false,
        }),
      )
      const change = () =>
        asLeader((tx) =>
          changeMemberRole(tx, {
            schoolId: s.id,
            actorMemberId: leader,
            memberId: fresh,
            to: 'office',
            now,
          }),
        )
      expect(await change()).toEqual({ ok: false, error: 'teacher_card_open' })
      await dbs.owner.query(
        `update teacher_profile set employment_status = 'left', employed_to = $2 where member_id = $1`,
        [fresh, today],
      )
      expect(await change()).toEqual({ ok: true, value: undefined })
    })

    it('is refused while a health date exists with no profile row', async () => {
      const fresh = await newTeacher()
      await asLeader((tx) =>
        saveTeacherHealth(tx, {
          ...byLeader(fresh),
          version: undefined,
          deliveredOn: '2026-07-01',
          today,
        }),
      )
      expect(
        await asLeader((tx) =>
          changeMemberRole(tx, {
            schoolId: s.id,
            actorMemberId: leader,
            memberId: fresh,
            to: 'office',
            now,
          }),
        ),
      ).toEqual({ ok: false, error: 'teacher_card_open' })
    })

    it('is refused while a period or a part exists with no profile row (spec 0023)', async () => {
      const toOffice = (memberId: string) =>
        asLeader((tx) =>
          changeMemberRole(tx, {
            schoolId: s.id,
            actorMemberId: leader,
            memberId,
            to: 'office',
            now,
          }),
        )
      const withPeriod = await newTeacher()
      await asLeader((tx) =>
        saveApprovalPeriod(tx, {
          ...byLeader(withPeriod),
          version: undefined,
          periodEndsOn: '2026-12-31',
          today,
        }),
      )
      expect(await toOffice(withPeriod)).toEqual({
        ok: false,
        error: 'teacher_card_open',
      })
      const withPart = await newTeacher()
      await asLeader((tx) =>
        addContinuingEducation(tx, {
          ...byLeader(withPart),
          part: 'general',
          completedOn: '2025-03-01',
          today,
        }),
      )
      expect(await toOffice(withPart)).toEqual({
        ok: false,
        error: 'teacher_card_open',
      })
    })
  })

  describe('competences (AC-11)', () => {
    it('adds, edits, keeps and removes a row, one event each', async () => {
      const fresh = await newTeacher()
      const fields = {
        kind: 'first_aid_instructor' as const,
        description: 'Instruktørkurs',
        issuer: undefined,
        validFrom: '2025-01-01',
        validTo: undefined,
        note: undefined,
      }
      const added = await asLeader((tx) =>
        addTeacherCompetence(tx, { ...byLeader(fresh), ...fields, today }),
      )
      if (!added.ok) throw new Error(added.error)
      const id = added.value.id
      expect(await run(leaderAccount, (tx) => competenceMemberId(tx, id))).toBe(
        fresh,
      )
      const save = (version: number, over: Record<string, unknown> = {}) =>
        asLeader((tx) =>
          saveTeacherCompetence(tx, {
            ...byLeader(fresh),
            ...fields,
            id,
            version,
            today,
            ...over,
          }),
        )
      expect(await save(1)).toEqual({ ok: true, value: { version: 1 } })
      expect(await save(1, { issuer: 'Norsk Førstehjelpsråd' })).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await save(1, { note: 'x' })).toEqual({
        ok: false,
        error: 'stale',
      })
      expect(await save(2, { validFrom: '2026-10-15' })).toEqual({
        ok: false,
        error: 'in_future',
      })
      const card = await run(leaderAccount, (tx) =>
        readTeacherCard(tx, { memberId: fresh, withHealth: false }),
      )
      expect(card?.competences.map((c) => c.issuer)).toEqual([
        'Norsk Førstehjelpsråd',
      ])
      expect(
        await asLeader((tx) =>
          removeTeacherCompetence(tx, { ...byLeader(fresh), id, version: 2 }),
        ),
      ).toEqual({ ok: true, value: undefined })
      expect(await events(fresh)).toEqual([
        'competence_added',
        'competence_changed',
        'competence_removed',
      ])
    })
  })

  describe('the list (AC-2, AC-3)', () => {
    it('lists teachers, deputies and the leader, never office, and filters by status and search', async () => {
      const all = await run(leaderAccount, (tx) =>
        listTeachers(tx, { q: undefined, status: 'current', page: 1 }),
      )
      const ids = all.rows.map((r) => r.id)
      expect(ids).toContain(leader)
      expect(ids).toContain(teacher)
      expect(ids).not.toContain(office)
      expect(all.rows.every((r) => r.status !== 'deactivated')).toBe(true)
      const left = await run(leaderAccount, (tx) =>
        listTeachers(tx, { q: undefined, status: 'left', page: 9 }),
      )
      expect(left.page).toBe(left.pageCount)
      expect(left.rows.length).toBeGreaterThan(0)
      expect(
        left.rows.every(
          (r) =>
            r.status === 'deactivated' || r.profile.employmentStatus === 'left',
        ),
      ).toBe(true)
      const { rows } = await dbs.owner.query(
        'select email from "user" where id = $1',
        [teacherAccount],
      )
      const found = await run(leaderAccount, (tx) =>
        listTeachers(tx, {
          q: (rows[0].email as string).toUpperCase(),
          status: 'current',
          page: 1,
        }),
      )
      expect(found.rows.map((r) => r.id)).toEqual([teacher])
      const none = await run(leaderAccount, (tx) =>
        listTeachers(tx, { q: '%', status: 'current', page: 1 }),
      )
      expect(none.rows).toEqual([])
    })
  })
})
