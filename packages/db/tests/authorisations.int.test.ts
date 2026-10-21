import { classesCell, licenceClassCodes } from '@gront-lys/core/people'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAuthorisations,
  authorisationMemberId,
  confirmAuthorisation,
  endAuthorisation,
  readAuthorisations,
  readAuthorisationsOf,
  readHeldAreas,
  removeAuthorisation,
  saveSpecialEducation,
} from '../src/authorisations.ts'
import { listTeachers } from '../src/teachers.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  purgeMemberEvents,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0015: adding and confirming class authorisations, their member events, and the database
// guard on the app role (AC-3, AC-4, AC-13 to AC-15).
describe.skipIf(!testEnv)('class authorisations (spec 0015)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  let teacher: string
  let otherAccount: string
  let office: string
  const now = new Date('2026-10-16T10:00:00Z')
  const today = '2026-10-16'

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
    await fx.member({ schoolId: s.id, userId: otherAccount })
    office = await fx.member({
      schoolId: s.id,
      userId: await fx.user(),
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
    today,
  })

  const svv = {
    shown: 'svv' as const,
    shownNote: undefined,
    checkedOn: '2026-10-01',
  }

  async function events(memberId: string) {
    const { rows } = await dbs.owner.query(
      'select kind from member_event where member_id = $1 order by created_at, kind',
      [memberId],
    )
    return rows.map((r) => r.kind as string)
  }

  async function checks(memberId: string) {
    const { rows } = await dbs.owner.query(
      `select a.class_code, c.valid_until::text, c.checked_on::text, c.shown, c.shown_note,
         c.confirmed_by_member_id
       from class_authorisation_check c join class_authorisation a on a.id = c.authorisation_id
       where a.member_id = $1 order by c.confirmed_at, c.id`,
      [memberId],
    )
    return rows
  }

  async function newTeacher() {
    const account = await fx.user()
    return { account, id: await fx.member({ schoolId: s.id, userId: account }) }
  }

  it('lists the same classes as the licence_class seed', async () => {
    const { rows } = await dbs.owner.query(
      'select code from licence_class order by sort_order',
    )
    expect(rows.map((r) => r.code)).toEqual([...licenceClassCodes])
  })

  describe('add (AC-3, AC-13)', () => {
    it('saves classes to check later as waiting rows, with one event', async () => {
      const t = await newTeacher()
      const added = await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(t.id),
          classes: [
            { code: 'A1', validUntil: undefined },
            { code: 'A2', validUntil: undefined },
          ],
          check: undefined,
        }),
      )
      expect(added.ok).toBe(true)
      expect(await checks(t.id)).toEqual([])
      expect(await events(t.id)).toEqual(['authorisation_added'])
      const rows = await asLeader((tx) => readAuthorisations(tx, t.id))
      expect(
        rows.map((r) => [r.classCode, r.endedOn, r.checks.length]),
      ).toEqual([
        ['A1', undefined, 0],
        ['A2', undefined, 0],
      ])
    })

    it('checks each class now with its own "Gyldig til", recording add and confirm once', async () => {
      const t = await newTeacher()
      await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(t.id),
          classes: [
            { code: 'B', validUntil: '2028-12-31' },
            { code: 'C', validUntil: '2030-12-31' },
          ],
          check: { ...svv, shownNote: 'dropped, not other' },
        }),
      )
      expect(await checks(t.id)).toEqual([
        expect.objectContaining({
          class_code: 'B',
          valid_until: '2028-12-31',
          checked_on: '2026-10-01',
          shown: 'svv',
          shown_note: null,
          confirmed_by_member_id: leader,
        }),
        expect.objectContaining({ class_code: 'C', valid_until: '2030-12-31' }),
      ])
      expect(await events(t.id)).toEqual([
        'authorisation_added',
        'authorisation_confirmed',
      ])
    })

    it('answers stale for a class that already has a current row, and writes nothing', async () => {
      const t = await newTeacher()
      const add = (code: string) =>
        asLeader((tx) =>
          addAuthorisations(tx, {
            ...byLeader(t.id),
            classes: [
              { code: 'BE', validUntil: undefined },
              { code, validUntil: undefined },
            ].filter(
              (c, i, all) => all.findIndex((x) => x.code === c.code) === i,
            ),
            check: undefined,
          }),
        )
      expect((await add('BE')).ok).toBe(true)
      expect(await add('D')).toEqual({ ok: false, error: 'stale' })
      const rows = await asLeader((tx) => readAuthorisations(tx, t.id))
      expect(rows.map((r) => r.classCode)).toEqual(['BE'])
      expect(await events(t.id)).toEqual(['authorisation_added'])
    })

    it('refuses a check day after today before any write', async () => {
      const t = await newTeacher()
      expect(
        await asLeader((tx) =>
          addAuthorisations(tx, {
            ...byLeader(t.id),
            classes: [{ code: 'B', validUntil: '2028-12-31' }],
            check: { ...svv, checkedOn: '2026-10-17' },
          }),
        ),
      ).toEqual({ ok: false, error: 'in_future' })
      expect(await asLeader((tx) => readAuthorisations(tx, t.id))).toEqual([])
    })

    it('gives an office member, a deactivated member and one who left nothing', async () => {
      const add = (memberId: string) =>
        asLeader((tx) =>
          addAuthorisations(tx, {
            ...byLeader(memberId),
            classes: [{ code: 'B', validUntil: undefined }],
            check: undefined,
          }),
        )
      expect(await add(office)).toEqual({ ok: false, error: 'not_found' })
      const gone = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        status: 'deactivated',
      })
      expect(await add(gone)).toEqual({
        ok: false,
        error: 'member_deactivated',
      })
      const left = await newTeacher()
      await dbs.owner.query(
        `insert into teacher_profile (school_id, member_id, employment_status, employed_to)
         values ($1, $2, 'left', '2026-10-01')`,
        [s.id, left.id],
      )
      expect(await add(left.id)).toEqual({ ok: false, error: 'not_allowed' })
    })
  })

  describe('confirm (AC-4, AC-7, AC-14)', () => {
    async function waiting() {
      const t = await newTeacher()
      const added = await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(t.id),
          classes: [{ code: 'B', validUntil: undefined }],
          check: undefined,
        }),
      )
      if (!added.ok) throw new Error(added.error)
      const [id] = added.value.ids
      if (!id) throw new Error('no row')
      return { t, id }
    }

    const confirm = (
      memberId: string,
      id: string,
      version: number,
      validUntil = '2028-12-31',
    ) =>
      asLeader((tx) =>
        confirmAuthorisation(tx, {
          ...byLeader(memberId),
          ...svv,
          id,
          version,
          validUntil,
        }),
      )

    it('appends a check on each confirm and leaves earlier checks as they were', async () => {
      const { t, id } = await waiting()
      expect(await confirm(t.id, id, 1, '2026-12-31')).toEqual({
        ok: true,
        value: { version: 2 },
      })
      const [first] = await checks(t.id)
      expect(await confirm(t.id, id, 2, '2026-12-31')).toEqual({
        ok: true,
        value: { version: 3 },
      })
      const all = await checks(t.id)
      expect(all).toHaveLength(2)
      expect(all[0]).toEqual(first)
      expect(await events(t.id)).toEqual([
        'authorisation_added',
        'authorisation_confirmed',
        'authorisation_confirmed',
      ])
    })

    it('answers stale for an old version and writes no check', async () => {
      const { t, id } = await waiting()
      expect((await confirm(t.id, id, 1)).ok).toBe(true)
      expect(await confirm(t.id, id, 1)).toEqual({ ok: false, error: 'stale' })
      expect(await checks(t.id)).toHaveLength(1)
    })

    it('lets only one of two confirms of the same version through', async () => {
      const { t, id } = await waiting()
      const both = await Promise.all([
        confirm(t.id, id, 1),
        confirm(t.id, id, 1),
      ])
      expect(both.map((r) => r.ok).sort()).toEqual([false, true])
      expect(both.find((r) => !r.ok)).toEqual({ ok: false, error: 'stale' })
      expect(await checks(t.id)).toHaveLength(1)
    })

    it('answers ended on an ended row and keeps "Annen dokumentasjon" with its note', async () => {
      const { t, id } = await waiting()
      expect(
        await asLeader((tx) =>
          confirmAuthorisation(tx, {
            ...byLeader(t.id),
            shown: 'other',
            shownNote: 'Attest fra Sverige',
            checkedOn: today,
            id,
            version: 1,
            validUntil: '2027-12-31',
          }),
        ),
      ).toEqual({ ok: true, value: { version: 2 } })
      expect((await checks(t.id))[0]).toMatchObject({
        shown: 'other',
        shown_note: 'Attest fra Sverige',
      })
      await dbs.owner.query(
        `update class_authorisation set ended_on = '2026-10-16' where id = $1`,
        [id],
      )
      expect(await confirm(t.id, id, 3)).toEqual({ ok: false, error: 'ended' })
    })

    const end = (
      memberId: string,
      id: string,
      version: number,
      endedOn = today,
    ) =>
      asLeader((tx) =>
        endAuthorisation(tx, { ...byLeader(memberId), id, version, endedOn }),
      )
    const remove = (memberId: string, id: string, version: number) =>
      asLeader((tx) =>
        removeAuthorisation(tx, { ...byLeader(memberId), id, version }),
      )

    it('ends a row once, after which the class can be added again (AC-5)', async () => {
      const { t, id } = await waiting()
      expect(await end(t.id, id, 1, '2026-10-17')).toEqual({
        ok: false,
        error: 'in_future',
      })
      expect(await end(t.id, id, 1, '2026-10-15')).toEqual({
        ok: false,
        error: 'invalid_date',
      })
      expect(await end(t.id, id, 1)).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await end(t.id, id, 2)).toEqual({ ok: false, error: 'ended' })
      const again = await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(t.id),
          classes: [{ code: 'B', validUntil: undefined }],
          check: undefined,
        }),
      )
      expect(again.ok).toBe(true)
      expect(await events(t.id)).toEqual([
        'authorisation_added',
        'authorisation_ended',
        'authorisation_added',
      ])
    })

    it('ends no earlier than the latest check, and answers stale on an old version', async () => {
      const { t, id } = await waiting()
      await dbs.owner.query(
        `update class_authorisation set created_at = '2026-09-01T10:00:00Z' where id = $1`,
        [id],
      )
      expect((await confirm(t.id, id, 2)).ok).toBe(true)
      expect(await end(t.id, id, 3, '2026-09-30')).toEqual({
        ok: false,
        error: 'before_check',
      })
      expect(await end(t.id, id, 2)).toEqual({ ok: false, error: 'stale' })
      expect((await end(t.id, id, 3, '2026-10-01')).ok).toBe(true)
    })

    it('removes only a row with no check, leaving no class behind', async () => {
      const { t, id } = await waiting()
      expect(await remove(t.id, id, 2)).toEqual({ ok: false, error: 'stale' })
      expect(await remove(t.id, id, 1)).toEqual({ ok: true, value: undefined })
      const { rows } = await dbs.owner.query(
        'select 1 from class_authorisation where id = $1',
        [id],
      )
      expect(rows).toEqual([])
      expect(await events(t.id)).toEqual([
        'authorisation_added',
        'authorisation_removed',
      ])
      const checked = await waiting()
      expect((await confirm(checked.t.id, checked.id, 1)).ok).toBe(true)
      expect(await remove(checked.t.id, checked.id, 2)).toEqual({
        ok: false,
        error: 'has_checks',
      })
    })

    it('lets a confirm and an end of the same version race with one winner (AC-14)', async () => {
      const { t, id } = await waiting()
      const [confirmed, ended] = await Promise.all([
        confirm(t.id, id, 1),
        end(t.id, id, 1),
      ])
      expect([confirmed.ok, ended.ok].sort()).toEqual([false, true])
      const { rows } = await dbs.owner.query(
        `select count(*)::int as n from class_authorisation_check c
         join class_authorisation a on a.id = c.authorisation_id
         where a.id = $1 and a.ended_on is not null`,
        [id],
      )
      expect(rows[0].n).toBe(0)
    })

    it('finds the card through the row, and the stale row of another card gives nothing', async () => {
      const { t, id } = await waiting()
      expect(await asLeader((tx) => authorisationMemberId(tx, id))).toBe(t.id)
      expect(await confirm(teacher, id, 1)).toEqual({
        ok: false,
        error: 'stale',
      })
    })
  })

  describe('special education (spec 0023, AC-16, AC-21)', () => {
    async function waiting() {
      const t = await newTeacher()
      const added = await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(t.id),
          classes: [{ code: 'B', validUntil: undefined }],
          check: undefined,
        }),
      )
      if (!added.ok) throw new Error(added.error)
      const [id] = added.value.ids
      if (!id) throw new Error('no row')
      return { t, id }
    }
    const save = (
      memberId: string,
      id: string,
      version: number,
      specialEducationOn?: string,
    ) =>
      asLeader((tx) =>
        saveSpecialEducation(tx, {
          ...byLeader(memberId),
          id,
          version,
          specialEducationOn,
        }),
      )
    const dayOf = async (id: string) => {
      const { rows } = await dbs.owner.query(
        'select special_education_on::text as day from class_authorisation where id = $1',
        [id],
      )
      return rows[0]?.day
    }

    it('takes one day for every class added, not after today', async () => {
      const t = await newTeacher()
      const add = (specialEducationOn: string) =>
        asLeader((tx) =>
          addAuthorisations(tx, {
            ...byLeader(t.id),
            classes: [
              { code: 'BE', validUntil: undefined },
              { code: 'B96', validUntil: undefined },
            ],
            check: undefined,
            specialEducationOn,
          }),
        )
      expect(await add('2026-10-17')).toEqual({ ok: false, error: 'in_future' })
      const added = await add('2025-06-01')
      if (!added.ok) throw new Error(added.error)
      for (const id of added.value.ids) {
        expect(await dayOf(id)).toBe('2025-06-01')
      }
      const rows = await asLeader((tx) => readAuthorisations(tx, t.id))
      expect(rows.map((r) => r.specialEducationOn)).toEqual([
        '2025-06-01',
        '2025-06-01',
      ])
    })

    it('sets, keeps and clears the day on the version loaded, one event each', async () => {
      const { t, id } = await waiting()
      expect(await save(t.id, id, 1, '2025-06-01')).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await save(t.id, id, 2, '2025-06-01')).toEqual({
        ok: true,
        value: { version: 2 },
      })
      expect(await save(t.id, id, 1, '2025-07-01')).toEqual({
        ok: false,
        error: 'stale',
      })
      expect(await save(t.id, id, 2, '2026-10-17')).toEqual({
        ok: false,
        error: 'in_future',
      })
      expect(await save(t.id, id, 2)).toEqual({
        ok: true,
        value: { version: 3 },
      })
      expect(await dayOf(id)).toBeNull()
      expect(await events(t.id)).toEqual([
        'authorisation_added',
        'special_education_changed',
        'special_education_changed',
      ])
      await dbs.owner.query(
        `update class_authorisation set ended_on = '2026-10-16' where id = $1`,
        [id],
      )
      expect(await save(t.id, id, 4, '2025-06-01')).toEqual({
        ok: false,
        error: 'ended',
      })
    })

    it('lets no teacher set their own day: the update finds no row', async () => {
      const { t, id } = await waiting()
      expect(
        await stateAs(
          t.account,
          sql`update class_authorisation set special_education_on = '2025-06-01' where id = ${id}`,
        ),
      ).toBe('ok')
      expect(await dayOf(id)).toBeNull()
    })
  })

  describe('reads (AC-1, AC-2, AC-15)', () => {
    it('shows a member their own rows and checks with the confirmer, and nobody else', async () => {
      await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(teacher),
          classes: [{ code: 'B', validUntil: '2028-12-31' }],
          check: svv,
        }),
      )
      const own = await run(teacherAccount, (tx) =>
        readAuthorisations(tx, teacher),
      )
      expect(own).toHaveLength(1)
      expect(own[0]?.checks[0]).toMatchObject({
        validUntil: '2028-12-31',
        confirmedBy: { givenName: 'Test', familyName: 'Testesen' },
      })
      expect(
        await run(otherAccount, (tx) => readAuthorisations(tx, teacher)),
      ).toEqual([])
      const { rows } = await dbs.owner.query(
        'select count(*)::int as n from class_authorisation_check',
      )
      expect(rows[0].n).toBeGreaterThan(0)
      expect(
        await run(otherAccount, async (tx) => {
          const r = await tx.execute(
            sql`select count(*)::int as n from class_authorisation_check`,
          )
          return r.rows[0]?.n
        }),
      ).toBe(0)
    })
  })

  describe('held areas (AC-5)', () => {
    it('lists the member’s current areas with the classes the school offers in each', async () => {
      const t = await newTeacher()
      await dbs.owner.query(
        `insert into class_offered (school_id, class_code, offered_from)
         values ($1, 'A', '2026-01-01'), ($1, 'A2', '2026-01-01'), ($1, 'B', '2026-01-01')`,
        [s.id],
      )
      await dbs.owner.query(
        `insert into deputy_area_assignment (school_id, area, member_id, assigned_on, ended_on)
         values ($1, 'am146', $2, '2026-01-01', '2026-02-01'),
           ($1, 'tractor', $2, '2026-01-01', null)`,
        [s.id, t.id],
      )
      expect(await asLeader((tx) => readHeldAreas(tx, t.id))).toEqual([
        { area: 'tractor', offeredClasses: [] },
      ])
      await dbs.owner.query(
        `update deputy_area_assignment set ended_on = '2026-10-01'
         where member_id = $1 and ended_on is null`,
        [t.id],
      )
      await dbs.owner.query(
        `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
         values ($1, 'mc', $2, '2026-10-01')`,
        [s.id, t.id],
      )
      const held = await asLeader((tx) => readHeldAreas(tx, t.id))
      expect(held.map((h) => [h.area, [...h.offeredClasses].sort()])).toEqual([
        ['mc', ['A', 'A2']],
      ])
      await dbs.owner.query(
        `update deputy_area_assignment set ended_on = '2026-10-16'
         where member_id = $1 and ended_on is null`,
        [t.id],
      )
    })
  })

  describe('the class filter (AC-12)', () => {
    it('keeps exactly the members core counts as active in the class', async () => {
      const code = 'D1E'
      // valid, expired, renewed after expiry, expired after an earlier valid one, ended,
      // waiting, left, deactivated.
      const cases: readonly {
        readonly checks: readonly [string, string][]
        readonly ended?: boolean
        readonly left?: boolean
        readonly deactivated?: boolean
      }[] = [
        { checks: [['2026-10-01T10:00:00Z', '2028-12-31']] },
        { checks: [['2026-10-01T10:00:00Z', '2026-10-15']] },
        {
          checks: [
            ['2026-01-01T10:00:00Z', '2026-06-30'],
            ['2026-10-01T10:00:00Z', '2027-12-31'],
          ],
        },
        {
          checks: [
            ['2026-01-01T10:00:00Z', '2030-12-31'],
            ['2026-10-01T10:00:00Z', '2026-10-01'],
          ],
        },
        { checks: [['2026-10-01T10:00:00Z', '2028-12-31']], ended: true },
        { checks: [] },
        { checks: [['2026-10-01T10:00:00Z', '2028-12-31']], left: true },
        {
          checks: [['2026-10-01T10:00:00Z', '2028-12-31']],
          deactivated: true,
        },
      ]
      const ids: string[] = []
      for (const c of cases) {
        const id = await fx.member({
          schoolId: s.id,
          userId: await fx.user(),
          status: c.deactivated ? 'deactivated' : undefined,
        })
        ids.push(id)
        const { rows } = await dbs.owner.query(
          `insert into class_authorisation (school_id, member_id, class_code, ended_on)
           values ($1, $2, $3, $4) returning id`,
          [s.id, id, code, c.ended ? today : null],
        )
        for (const [at, until] of c.checks) {
          await dbs.owner.query(
            `insert into class_authorisation_check (school_id, authorisation_id, shown,
               checked_on, valid_until, confirmed_by_member_id, confirmed_at)
             values ($1, $2, 'svv', '2025-12-01', $3, $4, $5)`,
            [s.id, rows[0].id, until, leader, at],
          )
        }
        if (c.left) {
          await dbs.owner.query(
            `insert into teacher_profile (school_id, member_id, employment_status, employed_to)
             values ($1, $2, 'left', '2026-10-01')`,
            [s.id, id],
          )
        }
      }
      const listed = await asLeader((tx) =>
        listTeachers(tx, {
          q: undefined,
          status: 'current',
          page: 1,
          classFilter: { code, today },
        }),
      )
      const left = await asLeader((tx) =>
        listTeachers(tx, {
          q: undefined,
          status: 'left',
          page: 1,
          classFilter: { code, today },
        }),
      )
      const filtered = [...listed.rows, ...left.rows].map((r) => r.id)
      const all = await asLeader((tx) => readAuthorisationsOf(tx, ids))
      const byCore = cases.flatMap((c, i) => {
        const id = ids[i] as string
        const cell = classesCell(
          all.get(id) ?? [],
          { status: c.deactivated ? 'deactivated' : 'active' },
          { employmentStatus: c.left ? 'left' : 'active' },
          today,
        )
        return cell.codes.includes(code) ? [id] : []
      })
      expect(byCore).toEqual([ids[0], ids[2]])
      expect(filtered.filter((id) => ids.includes(id)).sort()).toEqual(
        [...byCore].sort(),
      )
    })
  })

  describe('database guard (AC-15)', () => {
    let authorisationId: string

    beforeAll(async () => {
      const t = await newTeacher()
      const added = await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(t.id),
          classes: [{ code: 'T', validUntil: '2028-12-31' }],
          check: svv,
        }),
      )
      if (!added.ok || !added.value.ids[0]) throw new Error('setup failed')
      authorisationId = added.value.ids[0]
    })

    it('lets no teacher write an authorisation, a check or a deputy area', async () => {
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into class_authorisation (school_id, member_id, class_code)
              values (${s.id}, ${teacher}, 'S')`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into class_authorisation_check (school_id, authorisation_id, shown,
                checked_on, valid_until, confirmed_by_member_id, confirmed_at)
              values (${s.id}, ${authorisationId}, 'svv', '2026-10-01', '2028-12-31',
                ${teacher}, now())`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into deputy_area_assignment (school_id, area, member_id, assigned_on,
                practice_confirmed_by_member_id)
              values (${s.id}, 'mc', ${teacher}, '2026-10-16', ${teacher})`,
        ),
      ).toBe('42501')
    })

    it('lets the leader insert a deputy row only with the practice confirmed', async () => {
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
              values (${s.id}, 'tractor', ${teacher}, '2026-10-16')`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into deputy_area_assignment (school_id, area, member_id, assigned_on,
                practice_confirmed_by_member_id)
              values (${s.id}, 'tractor', ${teacher}, '2026-10-16', ${leader})`,
        ),
      ).toBe('ok')
      // Every member still reads the areas, which case visibility needs (spec 0004).
      expect(
        await run(otherAccount, async (tx) => {
          const r = await tx.execute(
            sql`select count(*)::int as n from deputy_area_assignment where member_id = ${teacher}`,
          )
          return r.rows[0]?.n
        }),
      ).toBe(1)
      await dbs.owner.query(
        `update deputy_area_assignment set ended_on = '2026-10-16' where member_id = $1`,
        [teacher],
      )
    })

    it('names only the acting member as the one who confirmed', async () => {
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into class_authorisation_check (school_id, authorisation_id, shown,
                checked_on, valid_until, confirmed_by_member_id, confirmed_at)
              values (${s.id}, ${authorisationId}, 'svv', '2026-10-01', '2028-12-31',
                ${teacher}, now())`,
        ),
      ).toBe('23514')
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into deputy_area_assignment (school_id, area, member_id, assigned_on,
                practice_confirmed_by_member_id)
              values (${s.id}, 'am146', ${teacher}, '2026-10-16', ${teacher})`,
        ),
      ).toBe('23514')
    })

    it('keeps an ended authorisation ended, on every role', async () => {
      const t = await newTeacher()
      const added = await asLeader((tx) =>
        addAuthorisations(tx, {
          ...byLeader(t.id),
          classes: [{ code: 'S', validUntil: undefined }],
          check: undefined,
        }),
      )
      if (!added.ok) throw new Error(added.error)
      const [id] = added.value.ids
      await dbs.owner.query(
        `update class_authorisation set ended_on = '2026-10-10' where id = $1`,
        [id],
      )
      expect(
        await stateAs(
          leaderAccount,
          sql`update class_authorisation set ended_on = null where id = ${id}`,
        ),
      ).toBe('23514')
      expect(
        await sqlState(
          dbs.owner.query(
            `update class_authorisation set ended_on = '2026-10-12' where id = $1`,
            [id],
          ),
        ),
      ).toBe('23514')
    })

    it('refuses to change or delete a check on every role unless the owner purges', async () => {
      expect(
        await stateAs(
          leaderAccount,
          sql`update class_authorisation_check set valid_until = '2029-12-31'
              where authorisation_id = ${authorisationId}`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          leaderAccount,
          sql`delete from class_authorisation_check where authorisation_id = ${authorisationId}`,
        ),
      ).toBe('42501')
      expect(
        await sqlState(
          dbs.owner.query(
            `update class_authorisation_check set valid_until = '2029-12-31'
             where authorisation_id = $1`,
            [authorisationId],
          ),
        ),
      ).toBe('23514')
      expect(
        await sqlState(
          dbs.owner.query(
            'delete from class_authorisation_check where authorisation_id = $1',
            [authorisationId],
          ),
        ),
      ).toBe('23514')
    })

    it('never deletes an authorisation that has a check', async () => {
      expect(
        await stateAs(
          leaderAccount,
          sql`delete from class_authorisation where id = ${authorisationId}`,
        ),
        // ON DELETE RESTRICT answers restrict_violation, not foreign_key_violation.
      ).toBe('23001')
    })

    it('refuses an authorisation for an office member, and B78 on its own', async () => {
      expect(
        await sqlState(
          dbs.owner.query(
            `insert into class_authorisation (school_id, member_id, class_code)
             values ($1, $2, 'B')`,
            [s.id, office],
          ),
        ),
      ).toBe('23514')
      expect(
        await sqlState(
          dbs.owner.query(
            `insert into class_authorisation (school_id, member_id, class_code)
             values ($1, $2, 'B78')`,
            [s.id, teacher],
          ),
        ),
      ).toBe('23514')
    })

    it('gives the platform role nothing on the two tables', async () => {
      for (const table of [
        'class_authorisation',
        'class_authorisation_check',
      ]) {
        expect(
          await sqlState(
            dbs.platform.pool.query(`select count(*) from ${table}`),
          ),
        ).toBe('42501')
      }
    })

    it('lets the owner delete the checks with app.purge on', async () => {
      const other = await fx.school()
      const otherLeader = await fx.member({
        schoolId: other.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })
      const { rows } = await dbs.owner.query(
        `insert into class_authorisation (school_id, member_id, class_code)
         values ($1, $2, 'B') returning id`,
        [other.id, otherLeader],
      )
      await dbs.owner.query(
        `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
           valid_until, confirmed_by_member_id, confirmed_at)
         values ($1, $2, 'svv', '2026-10-01', '2028-12-31', $3, now())`,
        [other.id, rows[0].id, otherLeader],
      )
      await purgeMemberEvents(dbs.owner, [other.id], [])
      const left = await dbs.owner.query(
        'select count(*)::int as n from class_authorisation_check where school_id = $1',
        [other.id],
      )
      expect(left.rows[0].n).toBe(0)
    })
  })
})
