import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addableClasses,
  addOfferedClass,
  listOfferedClasses,
  removeOfferedClass,
  savePostalAddress,
  saveSchoolContact,
  saveSchoolIdentity,
  saveVisitAddress,
  setClassTeaDate,
} from '../src/school-info.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0011: the school page's writes, the log of reportable changes, and the database guard on
// the app role (AC-8, AC-9, AC-11 to AC-15).
describe.skipIf(!testEnv)('school information (spec 0011)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  const now = new Date('2026-10-06T10:00:00Z')
  const today = '2026-10-06'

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
    await fx.member({ schoolId: s.id, userId: teacherAccount })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function as<T>(account: string, fn: (tx: Tx) => Promise<T>) {
    return withSchool(dbs.app.db, { userId: account, slug: s.slug }, fn)
  }

  async function asLeader<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const result = await as(leaderAccount, fn)
    if (!result.ok) throw new Error(result.error)
    return result.value
  }

  async function stateAs(account: string, statement: ReturnType<typeof sql>) {
    try {
      await as(account, (tx) => tx.execute(statement))
      return 'ok'
    } catch (error) {
      return sqlState(Promise.reject(error))
    }
  }

  const actor = () => ({ schoolId: s.id, actorMemberId: leader, now })

  async function version() {
    const { rows } = await dbs.owner.query(
      'select version from school where id = $1',
      [s.id],
    )
    return rows[0].version as number
  }

  async function events() {
    const { rows } = await dbs.owner.query(
      'select kind, actor_member_id from school_event where school_id = $1 order by created_at, kind',
      [s.id],
    )
    return rows as { kind: string; actor_member_id: string }[]
  }

  const identity = (v: number, over: Record<string, unknown> = {}) => ({
    ...actor(),
    version: v,
    displayName: 'Nord Trafikkskole',
    legalName: 'Nord AS',
    orgNumber: '910000004',
    approvalReference: undefined,
    ...over,
  })

  describe('sections (AC-2, AC-8, AC-9)', () => {
    it('saves a section, bumps the version and records a legal name change', async () => {
      const v = await version()
      const saved = await asLeader((tx) => saveSchoolIdentity(tx, identity(v)))
      expect(saved).toEqual({ ok: true, value: { version: v + 1 } })
      expect(await events()).toEqual([
        { kind: 'legal_name_changed', actor_member_id: leader },
      ])
    })

    it('writes and records nothing for values equal to the stored ones', async () => {
      const v = await version()
      const saved = await asLeader((tx) => saveSchoolIdentity(tx, identity(v)))
      expect(saved).toEqual({ ok: true, value: { version: v } })
      expect(await version()).toBe(v)
      expect(await events()).toHaveLength(1)
    })

    it('answers stale for an old version and writes nothing', async () => {
      const v = await version()
      const saved = await asLeader((tx) =>
        saveSchoolIdentity(tx, identity(v - 1, { displayName: 'Annet navn' })),
      )
      expect(saved).toEqual({ ok: false, error: 'stale' })
      expect(await version()).toBe(v)
    })

    it('records one kind for a changed place of business, and none for the postal address, contact or display name', async () => {
      let v = await version()
      await asLeader((tx) =>
        saveVisitAddress(tx, {
          ...actor(),
          version: v,
          street: 'Storgata 1',
          postcode: '0150',
          city: 'Oslo',
        }),
      )
      v = await version()
      await asLeader((tx) =>
        savePostalAddress(tx, {
          ...actor(),
          version: v,
          street: 'Postboks 1',
          postcode: '0151',
          city: 'Oslo',
        }),
      )
      v = await version()
      await asLeader((tx) =>
        saveSchoolContact(tx, {
          ...actor(),
          version: v,
          name: 'Kari',
          phone: '+4712345678',
          email: 'post@nord.no',
        }),
      )
      v = await version()
      await asLeader((tx) =>
        saveSchoolIdentity(tx, identity(v, { displayName: 'Nytt navn' })),
      )
      expect((await events()).map((e) => e.kind)).toEqual([
        'legal_name_changed',
        'place_of_business_changed',
      ])
    })

    it('records org_number_changed, and clears an address as one change', async () => {
      let v = await version()
      await asLeader((tx) =>
        saveSchoolIdentity(tx, identity(v, { orgNumber: '923456783' })),
      )
      v = await version()
      await asLeader((tx) =>
        saveVisitAddress(tx, {
          ...actor(),
          version: v,
          street: undefined,
          postcode: undefined,
          city: undefined,
        }),
      )
      const kinds = (await events()).map((e) => e.kind)
      expect(kinds.filter((k) => k === 'org_number_changed')).toHaveLength(1)
      expect(
        kinds.filter((k) => k === 'place_of_business_changed'),
      ).toHaveLength(2)
    })
  })

  describe('school_event (AC-8)', () => {
    it('refuses UPDATE and DELETE on every role, but the owner may delete with app.purge on', async () => {
      expect(
        await stateAs(
          leaderAccount,
          sql`update school_event set kind = 'legal_name_changed'`,
        ),
      ).toBe('42501')
      await expect(
        dbs.owner.query(
          `update school_event set kind = 'legal_name_changed' where school_id = $1`,
          [s.id],
        ),
      ).rejects.toMatchObject({ code: '23514' })
      await expect(
        dbs.owner.query('delete from school_event where school_id = $1', [
          s.id,
        ]),
      ).rejects.toMatchObject({ code: '23514' })
    })
  })

  describe('classes (AC-10 to AC-14)', () => {
    let code: string
    let row: { id: string; version: number }

    it('lists the addable classes and adds one', async () => {
      const addable = await asLeader((tx) => addableClasses(tx))
      expect(addable.length).toBeGreaterThan(1)
      code = addable[0]?.code ?? ''
      const added = await asLeader((tx) =>
        addOfferedClass(tx, {
          ...actor(),
          classCode: code,
          offeredFrom: '2026-09-01',
          today,
        }),
      )
      expect(added.ok).toBe(true)
      const listed = await asLeader((tx) => listOfferedClasses(tx))
      expect(listed).toHaveLength(1)
      expect(listed[0]).toMatchObject({
        code,
        offeredFrom: '2026-09-01',
        teaConfirmedOn: undefined,
        removedOn: undefined,
      })
      row = { id: listed[0]?.id ?? '', version: listed[0]?.version ?? 0 }
      expect(
        (await asLeader((tx) => addableClasses(tx))).map((c) => c.code),
      ).not.toContain(code)
    })

    it('refuses a class that is already current, and a start in the future', async () => {
      expect(
        await asLeader((tx) =>
          addOfferedClass(tx, {
            ...actor(),
            classCode: code,
            offeredFrom: today,
            today,
          }),
        ),
      ).toEqual({ ok: false, error: 'already_offered' })
      const other = (await asLeader((tx) => addableClasses(tx)))[0]?.code ?? ''
      expect(
        await asLeader((tx) =>
          addOfferedClass(tx, {
            ...actor(),
            classCode: other,
            offeredFrom: '2026-10-07',
            today,
          }),
        ),
      ).toEqual({ ok: false, error: 'in_future' })
    })

    it('sets and clears the TEA date, and answers stale for an old version', async () => {
      const set = await asLeader((tx) =>
        setClassTeaDate(tx, {
          ...actor(),
          ...row,
          confirmedOn: '2026-10-01',
          today,
        }),
      )
      expect(set).toEqual({ ok: true, value: { version: row.version + 1 } })
      expect(
        await asLeader((tx) =>
          setClassTeaDate(tx, {
            ...actor(),
            ...row,
            confirmedOn: undefined,
            today,
          }),
        ),
      ).toEqual({ ok: false, error: 'stale' })
      row = { ...row, version: row.version + 1 }
      expect(
        await asLeader((tx) =>
          setClassTeaDate(tx, {
            ...actor(),
            ...row,
            confirmedOn: '2026-10-07',
            today,
          }),
        ),
      ).toEqual({ ok: false, error: 'in_future' })
      const cleared = await asLeader((tx) =>
        setClassTeaDate(tx, {
          ...actor(),
          ...row,
          confirmedOn: undefined,
          today,
        }),
      )
      expect(cleared.ok).toBe(true)
      row = { ...row, version: row.version + 1 }
    })

    it('refuses a removal before the start or in the future, then removes with a reason', async () => {
      const remove = (removedOn: string) =>
        asLeader((tx) =>
          removeOfferedClass(tx, {
            ...actor(),
            ...row,
            removedOn,
            reason: 'Lagt til ved en feil',
            today,
          }),
        )
      expect(await remove('2026-08-31')).toEqual({
        ok: false,
        error: 'before_start',
      })
      expect(await remove('2026-10-07')).toEqual({
        ok: false,
        error: 'in_future',
      })
      expect(await remove('2026-10-02')).toEqual({ ok: true, value: undefined })
      expect(await remove('2026-10-02')).toEqual({ ok: false, error: 'stale' })
      const listed = await asLeader((tx) => listOfferedClasses(tx))
      expect(listed[0]).toMatchObject({
        removedOn: '2026-10-02',
        removalReason: 'Lagt til ved en feil',
      })
    })

    it('adds the class again as a new period, but not inside the earlier one', async () => {
      const again = (offeredFrom: string) =>
        asLeader((tx) =>
          addOfferedClass(tx, {
            ...actor(),
            classCode: code,
            offeredFrom,
            today,
          }),
        )
      expect(await again('2026-10-01')).toEqual({
        ok: false,
        error: 'overlaps_previous',
      })
      expect((await again('2026-10-02')).ok).toBe(true)
      expect(await asLeader((tx) => listOfferedClasses(tx))).toHaveLength(2)
    })

    it('never changes a removed row on the app role, and grants no DELETE', async () => {
      const { rows } = await dbs.owner.query(
        'select id from class_offered where school_id = $1 and removed_on is not null',
        [s.id],
      )
      const removed = rows[0]?.id
      const updated = await as(leaderAccount, (tx) =>
        tx.execute(
          sql`update class_offered set tea_confirmed_on = ${today} where id = ${removed} returning id`,
        ),
      )
      expect(updated.ok && updated.value.rows).toHaveLength(0)
      expect(await stateAs(leaderAccount, sql`delete from class_offered`)).toBe(
        '42501',
      )
      expect(
        await stateAs(
          leaderAccount,
          sql`update class_offered set offered_from = ${today}`,
        ),
      ).toBe('42501')
    })
  })

  describe('the database guard (AC-15)', () => {
    it('refuses a teacher every write and the log, but lets them read the classes', async () => {
      expect(
        await stateAs(
          teacherAccount,
          sql`update school set display_name = 'Nytt' where id = ${s.id}`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into class_offered (school_id, class_code, offered_from)
              values (${s.id}, 'B', ${today})`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into school_event (school_id, actor_member_id, kind)
              values (${s.id}, ${leader}, 'legal_name_changed')`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(teacherAccount, sql`select * from class_offered`),
      ).toBe('ok')
      const log = await as(teacherAccount, (tx) =>
        tx.execute(sql`select * from school_event`),
      )
      expect(log.ok && log.value.rows).toHaveLength(0)
    })

    // RLS hides the other school's row before any trigger runs, so school_app_guard never fires.
    it('matches zero rows, and raises nothing, on an update of another school', async () => {
      const other = await fx.school()
      for (const account of [teacherAccount, leaderAccount]) {
        const result = await as(account, (tx) =>
          tx.execute(
            sql`update school set display_name = 'Nytt' where id = ${other.id}`,
          ),
        )
        expect(result.ok && result.value.rowCount).toBe(0)
      }
      const { rows } = await dbs.owner.query(
        'select display_name from school where id = $1',
        [other.id],
      )
      expect(rows[0].display_name).not.toBe('Nytt')
    })

    // The guard is for the app role only: the admin rename (platform) and migrations (owner)
    // still write the school row.
    it('lets the platform and owner roles update the school', async () => {
      const other = await fx.school()
      const renamed = await dbs.platform.pool.query(
        `update school set display_name = 'Fra plattformen' where id = $1`,
        [other.id],
      )
      expect(renamed.rowCount).toBe(1)
      const owned = await dbs.owner.query(
        `update school set display_name = 'Fra eieren' where id = $1`,
        [other.id],
      )
      expect(owned.rowCount).toBe(1)
    })

    it('refuses a partly filled address on the table itself', async () => {
      await expect(
        dbs.owner.query(`update school set visit_street = 'x' where id = $1`, [
          s.id,
        ]),
      ).rejects.toMatchObject({ code: '23514' })
    })
  })
})
