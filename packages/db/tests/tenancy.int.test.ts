import { landingTarget } from '@gront-lys/core/tenancy'
import { eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '../src/client.ts'
import * as schema from '../src/schema/index.ts'
import { member, school, user } from '../src/schema/index.ts'
import {
  readMySchools,
  rememberLastSchool,
  type Tx,
  withAccount,
  withSchool,
  withSchoolJob,
} from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// The schools an account can open, as `/velg-skole` reads them (`mySchools` in web).
function listMySchools(db: Db, input: { userId: string }) {
  return withAccount(db, input, (tx) => readMySchools(tx, input))
}

describe.skipIf(!testEnv)('tenancy helpers on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  let b: { id: string; slug: string }
  let account: string
  let memberA: string
  let memberB: string
  let otherA: string
  let otherB: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    b = await fx.school()
    account = await fx.user()
    memberA = await fx.member({
      schoolId: a.id,
      userId: account,
      role: 'teacher',
    })
    memberB = await fx.member({
      schoolId: b.id,
      userId: account,
      role: 'faglig_leder',
    })
    otherA = await fx.member({ schoolId: a.id, userId: await fx.user() })
    otherB = await fx.member({ schoolId: b.id, userId: await fx.user() })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it('opens each school with that school member and role (AC-1)', async () => {
    const inA = await withSchool(
      dbs.app.db,
      { userId: account, slug: a.slug },
      async (_, scope) => scope,
    )
    const inB = await withSchool(
      dbs.app.db,
      { userId: account, slug: b.slug },
      async (_, scope) => scope,
    )

    expect(inA).toEqual({
      ok: true,
      value: {
        schoolId: a.id,
        memberId: memberA,
        role: 'teacher',
        access: 'full',
        deputyAreas: [],
      },
    })
    expect(inB).toEqual({
      ok: true,
      value: {
        schoolId: b.id,
        memberId: memberB,
        role: 'faglig_leder',
        access: 'full',
        deputyAreas: [],
      },
    })
  })

  it('shows only school A rows inside school A, not even your own member in B (AC-2)', async () => {
    const result = await withSchool(
      dbs.app.db,
      { userId: account, slug: a.slug },
      async (tx) => ({
        members: await tx.select({ id: member.id }).from(member),
        schools: await tx.select({ id: school.id }).from(school),
      }),
    )

    expect(result.ok && result.value.members.map((m) => m.id).sort()).toEqual(
      [memberA, otherA].sort(),
    )
    expect(result.ok && result.value.schools).toEqual([{ id: a.id }])
  })

  it('changes nothing in school B from inside school A (AC-2)', async () => {
    const result = await withSchool(
      dbs.app.db,
      { userId: account, slug: a.slug },
      async (tx) => {
        const updated = await tx
          .update(member)
          .set({ givenName: 'Endret' })
          .where(eq(member.id, otherB))
          .returning({ id: member.id })
        const schoolUpdated = await tx
          .update(school)
          .set({ displayName: 'Endret' })
          .where(eq(school.id, b.id))
          .returning({ id: school.id })
        return { updated, schoolUpdated }
      },
    )

    expect(result).toEqual({
      ok: true,
      value: { updated: [], schoolUpdated: [] },
    })
    const { rows } = await dbs.owner.query(
      'select given_name from member where id = $1',
      [otherB],
    )
    expect(rows[0].given_name).toBe('Test')
  })

  it('rejects an insert with school B id from inside school A (AC-2)', async () => {
    const state = await sqlState(
      withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
        tx.insert(member).values({
          schoolId: b.id,
          givenName: 'Snik',
          familyName: 'Snikesen',
          role: 'teacher',
          status: 'no_login',
        }),
      ),
    )

    expect(state).toBe('42501')
  })

  it('refuses to move a member from school A into school B (AC-2)', async () => {
    const state = await sqlState(
      withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
        tx.update(member).set({ schoolId: b.id }).where(eq(member.id, otherA)),
      ),
    )

    expect(state).toBe('42501')
  })

  it('never hard deletes a member or a school, not even inside its own school (spec invariant)', async () => {
    const memberDelete = await sqlState(
      withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
        tx.delete(member).where(eq(member.id, otherA)),
      ),
    )
    const schoolDelete = await sqlState(
      withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
        tx.delete(school).where(eq(school.id, a.id)),
      ),
    )

    expect([memberDelete, schoolDelete]).toEqual(['42501', '42501'])
  })

  it('rolls back the writes of fn and rethrows when fn throws', async () => {
    // In b, where the account is the faglig leder: only the leader changes a member (spec 0010).
    const failing = withSchool(
      dbs.app.db,
      { userId: account, slug: b.slug },
      async (tx) => {
        await tx
          .update(member)
          .set({ givenName: 'Rullet' })
          .where(eq(member.id, otherB))
        throw new Error('boom')
      },
    )

    await expect(failing).rejects.toThrow('boom')
    const { rows } = await dbs.owner.query(
      'select given_name from member where id = $1',
      [otherB],
    )
    expect(rows).toEqual([{ given_name: 'Test' }])
  })

  it('returns nothing from any school table with no context set (AC-3)', async () => {
    const members = await dbs.app.db.select().from(member)
    const schools = await dbs.app.db.select().from(school)

    expect(members).toEqual([])
    expect(schools).toEqual([])
  })

  it('shows only your own members and active schools with just an account context (AC-3)', async () => {
    const own = await fx.user()
    const active = await fx.school()
    const suspended = await fx.school('suspended')
    const invitedTo = await fx.school()
    await fx.member({ schoolId: active.id, userId: own })
    await fx.member({ schoolId: suspended.id, userId: own })
    await fx.member({ schoolId: invitedTo.id, userId: own, status: 'invited' })
    await fx.member({ schoolId: active.id, userId: await fx.user() })

    const seen = await withAccount(dbs.app.db, { userId: own }, async (tx) => ({
      members: await tx
        .select({ schoolId: member.schoolId, userId: member.userId })
        .from(member),
      schools: await tx.select({ id: school.id }).from(school),
    }))

    expect(seen.members.every((m) => m.userId === own)).toBe(true)
    expect(seen.members.map((m) => m.schoolId).sort()).toEqual(
      [active.id, suspended.id, invitedTo.id].sort(),
    )
    expect(seen.schools.map((s) => s.id).sort()).toEqual(
      [active.id, suspended.id].sort(),
    )
  })

  it('changes nothing with just an account context, not even your own member row (AC-3)', async () => {
    const changed = await withAccount(
      dbs.app.db,
      { userId: account },
      async (tx) => ({
        members: await tx
          .update(member)
          .set({ givenName: 'Endret' })
          .where(eq(member.userId, account))
          .returning({ id: member.id }),
        schools: await tx
          .update(school)
          .set({ displayName: 'Endret' })
          .where(eq(school.id, a.id))
          .returning({ id: school.id }),
      }),
    )

    expect(changed).toEqual({ members: [], schools: [] })
  })

  it('refuses an insert with just an account context (AC-3)', async () => {
    const state = await sqlState(
      withAccount(dbs.app.db, { userId: account }, (tx) =>
        tx.insert(member).values({
          schoolId: a.id,
          givenName: 'Snik',
          familyName: 'Snikesen',
          role: 'teacher',
          status: 'no_login',
        }),
      ),
    )

    expect(state).toBe('42501')
  })

  describe('school resolution (AC-5)', () => {
    it.each([
      [
        'an unknown slug',
        async () => ({ slug: 'finnes-ikke-her', userId: account }),
      ],
      [
        'an invalid slug',
        async () => ({ slug: 'Not A Slug', userId: account }),
      ],
      [
        'a school with no member for the account',
        async () => ({ slug: (await fx.school()).slug, userId: account }),
      ],
      [
        'a no_login member',
        async () => {
          const s = await fx.school()
          await fx.member({ schoolId: s.id })
          return { slug: s.slug, userId: account }
        },
      ],
      [
        'an invited member',
        async () => {
          const s = await fx.school()
          await fx.member({
            schoolId: s.id,
            userId: account,
            status: 'invited',
          })
          return { slug: s.slug, userId: account }
        },
      ],
      [
        'a deactivated member',
        async () => {
          const s = await fx.school()
          await fx.member({
            schoolId: s.id,
            userId: account,
            status: 'deactivated',
          })
          return { slug: s.slug, userId: account }
        },
      ],
      [
        'an anonymised member',
        async () => {
          const s = await fx.school()
          await fx.member({ schoolId: s.id, anonymised: true })
          return { slug: s.slug, userId: account }
        },
      ],
      [
        'a closed school, for a teacher',
        async () => {
          const s = await fx.school('closed')
          await fx.member({ schoolId: s.id, userId: account })
          return { slug: s.slug, userId: account }
        },
      ],
    ])('returns not_found for %s', async (_, arrange) => {
      const input = await arrange()
      const result = await withSchool(dbs.app.db, input, async () => 'ran')
      expect(result).toEqual({ ok: false, error: 'not_found' })
    })

    it('returns paused for an active member of a suspended school', async () => {
      const s = await fx.school('suspended')
      await fx.member({ schoolId: s.id, userId: account })

      const result = await withSchool(
        dbs.app.db,
        { userId: account, slug: s.slug },
        async () => 'ran',
      )

      expect(result).toEqual({ ok: false, error: 'paused' })
    })
  })

  it('lists active memberships and lands on the last school used (AC-8)', async () => {
    const solo = await fx.user()
    const x = await fx.school()
    const y = await fx.school()
    await fx.member({ schoolId: x.id, userId: solo })
    await fx.member({ schoolId: y.id, userId: solo, role: 'office' })

    const schools = await listMySchools(dbs.app.db, { userId: solo })
    expect(schools.map((s) => s.slug).sort()).toEqual([x.slug, y.slug].sort())
    expect(landingTarget({ lastSchoolId: undefined, schools })).toEqual({
      kind: 'picker',
    })

    await rememberLastSchool(dbs.app.db, { userId: solo, schoolId: y.id })
    const [row] = await dbs.app.db
      .select({ last: user.lastSchoolId })
      .from(user)
      .where(eq(user.id, solo))
    expect(
      landingTarget({ lastSchoolId: row?.last ?? undefined, schools }),
    ).toEqual({
      kind: 'school',
      slug: y.slug,
    })
  })

  it('lists the schools the account can open, ordered by display name, with role, status and access (AC-1, AC-8)', async () => {
    const solo = await fx.user()
    const north = await fx.school()
    const south = await fx.school('suspended')
    const invitedTo = await fx.school()
    const leftFrom = await fx.school()
    const closedLed = await fx.school('closed')
    const closedTaught = await fx.school('closed')
    await dbs.owner.query('update school set display_name = $2 where id = $1', [
      closedLed.id,
      `Charlie ${closedLed.slug}`,
    ])
    await fx.member({
      schoolId: closedLed.id,
      userId: solo,
      role: 'faglig_leder',
    })
    await fx.member({ schoolId: closedTaught.id, userId: solo })
    await dbs.owner.query('update school set display_name = $2 where id = $1', [
      north.id,
      `Bravo ${north.slug}`,
    ])
    await dbs.owner.query('update school set display_name = $2 where id = $1', [
      south.id,
      `Alfa ${south.slug}`,
    ])
    await fx.member({ schoolId: north.id, userId: solo, role: 'teacher' })
    await fx.member({ schoolId: south.id, userId: solo, role: 'faglig_leder' })
    await fx.member({ schoolId: invitedTo.id, userId: solo, status: 'invited' })
    await fx.member({
      schoolId: leftFrom.id,
      userId: solo,
      status: 'deactivated',
    })

    const schools = await listMySchools(dbs.app.db, { userId: solo })

    expect(schools).toEqual([
      {
        schoolId: south.id,
        slug: south.slug,
        displayName: `Alfa ${south.slug}`,
        role: 'faglig_leder',
        schoolStatus: 'suspended',
        access: 'paused',
      },
      {
        schoolId: north.id,
        slug: north.slug,
        displayName: `Bravo ${north.slug}`,
        role: 'teacher',
        schoolStatus: 'active',
        access: 'full',
      },
      {
        schoolId: closedLed.id,
        slug: closedLed.slug,
        displayName: `Charlie ${closedLed.slug}`,
        role: 'faglig_leder',
        schoolStatus: 'closed',
        access: 'read_only',
      },
    ])
  })

  describe('landing when no school is open in full (AC-8)', () => {
    async function landing(userId: string) {
      const schools = await listMySchools(dbs.app.db, { userId })
      const [row] = await dbs.app.db
        .select({ last: user.lastSchoolId })
        .from(user)
        .where(eq(user.id, userId))
      return landingTarget({ lastSchoolId: row?.last ?? undefined, schools })
    }

    it('lands on the only suspended school, and shows the picker for two', async () => {
      const solo = await fx.user()
      const first = await fx.school('suspended')
      await fx.member({ schoolId: first.id, userId: solo })

      expect(await landing(solo)).toEqual({ kind: 'school', slug: first.slug })

      const second = await fx.school('suspended')
      await fx.member({ schoolId: second.id, userId: solo })
      expect(await landing(solo)).toEqual({ kind: 'picker' })

      await rememberLastSchool(dbs.app.db, {
        userId: solo,
        schoolId: second.id,
      })
      expect(await landing(solo)).toEqual({ kind: 'school', slug: second.slug })
    })

    it('lands a former faglig leder whose only school is closed on it, read only', async () => {
      const solo = await fx.user()
      const closed = await fx.school('closed')
      await fx.member({
        schoolId: closed.id,
        userId: solo,
        role: 'faglig_leder',
      })

      expect(await landing(solo)).toEqual({ kind: 'school', slug: closed.slug })
    })

    it('has no school for a teacher whose only school is closed', async () => {
      const solo = await fx.user()
      const closed = await fx.school('closed')
      await fx.member({ schoolId: closed.id, userId: solo })

      expect(await landing(solo)).toEqual({ kind: 'no_school' })
    })
  })

  describe('a closed school, for its active faglig leder (AC-18)', () => {
    let closed: { id: string; slug: string }
    let leader: string
    let teacherAccount: string
    let colleague: string

    beforeAll(async () => {
      closed = await fx.school('closed')
      leader = await fx.user()
      teacherAccount = await fx.user()
      await fx.member({
        schoolId: closed.id,
        userId: leader,
        role: 'faglig_leder',
      })
      colleague = await fx.member({
        schoolId: closed.id,
        userId: teacherAccount,
      })
    })

    const open = <T>(fn: (tx: Tx) => Promise<T>) =>
      withSchool(dbs.app.db, { userId: leader, slug: closed.slug }, fn)

    it('opens it read only and reads its rows', async () => {
      const result = await withSchool(
        dbs.app.db,
        { userId: leader, slug: closed.slug },
        async (tx, scope) => ({
          access: scope.access,
          members: (await tx.select({ id: member.id }).from(member)).length,
          readOnly: (
            await tx.execute<{ transaction_read_only: string }>(
              sql`show transaction_read_only`,
            )
          ).rows[0]?.transaction_read_only,
        }),
      )

      expect(result).toEqual({
        ok: true,
        value: { access: 'read_only', members: 2, readOnly: 'on' },
      })
    })

    it('fails every write inside fn in the database with 25006', async () => {
      expect(
        await sqlState(
          open((tx) =>
            tx
              .update(member)
              .set({ givenName: 'Endret' })
              .where(eq(member.id, colleague)),
          ),
        ),
      ).toBe('25006')
      expect(
        await sqlState(
          open((tx) =>
            tx.insert(member).values({
              schoolId: closed.id,
              givenName: 'Ny',
              familyName: 'Lærer',
              role: 'teacher',
              status: 'no_login',
            }),
          ),
        ),
      ).toBe('25006')
      expect(
        await sqlState(
          open((tx) =>
            tx
              .update(school)
              .set({ displayName: 'Endret' })
              .where(eq(school.id, closed.id)),
          ),
        ),
      ).toBe('25006')
    })

    it('cannot switch the transaction back to read write', async () => {
      expect(
        await sqlState(
          open((tx) => tx.execute(sql`set transaction read write`)),
        ),
      ).toMatch(/^25/)
      expect(
        await sqlState(
          open((tx) =>
            tx.execute(
              sql`select set_config('transaction_read_only', 'off', true)`,
            ),
          ),
        ),
      ).toMatch(/^25/)
    })

    it('stays not_found for a teacher of the same school', async () => {
      expect(
        await withSchool(
          dbs.app.db,
          { userId: teacherAccount, slug: closed.slug },
          async () => 'ran',
        ),
      ).toEqual({ ok: false, error: 'not_found' })
    })

    it('leaves the next transaction on the same pool read write', async () => {
      await open(async () => undefined)

      const result = await withSchool(
        dbs.app.db,
        { userId: account, slug: a.slug },
        async (tx, scope) => ({
          access: scope.access,
          readOnly: (
            await tx.execute<{ transaction_read_only: string }>(
              sql`show transaction_read_only`,
            )
          ).rows[0]?.transaction_read_only,
        }),
      )

      expect(result).toEqual({
        ok: true,
        value: { access: 'full', readOnly: 'off' },
      })
    })
  })

  it('writes the last school only when it changes (AC-8)', async () => {
    const solo = await fx.user()
    const x = await fx.school()
    await fx.member({ schoolId: x.id, userId: solo })
    const rowVersion = async () =>
      (
        await dbs.owner.query(
          'select xmin::text as xmin, last_school_id from "user" where id = $1',
          [solo],
        )
      ).rows[0]

    await rememberLastSchool(dbs.app.db, { userId: solo, schoolId: x.id })
    const first = await rowVersion()
    await rememberLastSchool(dbs.app.db, { userId: solo, schoolId: x.id })
    const second = await rowVersion()

    expect(first.last_school_id).toBe(x.id)
    expect(second).toEqual(first)
  })

  it('bumps version and updated_at on every update, even when the code sets neither (AC-11)', async () => {
    const before = await dbs.owner.query(
      'select version, updated_at from member where id = $1',
      [memberB],
    )
    await withSchool(dbs.app.db, { userId: account, slug: b.slug }, (tx) =>
      tx
        .update(member)
        .set({ givenName: 'Oppdatert' })
        .where(eq(member.id, memberB)),
    )
    const after = await dbs.owner.query(
      'select version, updated_at from member where id = $1',
      [memberB],
    )

    expect(after.rows[0].version).toBe(before.rows[0].version + 1)
    expect(after.rows[0].updated_at.getTime()).toBeGreaterThan(
      before.rows[0].updated_at.getTime(),
    )
  })

  // The account is the faglig leder in b: only the leader updates the school (spec 0011, AC-15).
  it('bumps version on school as the app role, which has no grant on those columns (AC-11)', async () => {
    const before = await dbs.owner.query(
      'select version from school where id = $1',
      [b.id],
    )
    await withSchool(dbs.app.db, { userId: account, slug: b.slug }, (tx) =>
      tx
        .update(school)
        .set({ displayName: 'Nytt navn' })
        .where(eq(school.id, b.id)),
    )
    const after = await dbs.owner.query(
      'select version from school where id = $1',
      [b.id],
    )

    expect(after.rows[0].version).toBe(before.rows[0].version + 1)
  })

  it('overrides a version or updated_at the code tries to set itself (AC-11)', async () => {
    const before = await dbs.owner.query(
      'select version, updated_at from member where id = $1',
      [otherA],
    )
    await withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
      tx
        .update(member)
        .set({ version: 1, updatedAt: new Date('2000-01-01T00:00:00Z') })
        .where(eq(member.id, otherA)),
    )
    const after = await dbs.owner.query(
      'select version, updated_at from member where id = $1',
      [otherA],
    )

    expect(after.rows[0].version).toBe(before.rows[0].version + 1)
    expect(after.rows[0].updated_at.getTime()).toBeGreaterThan(
      before.rows[0].updated_at.getTime(),
    )
  })

  it('refuses to change a slug on the app role (AC-12)', async () => {
    const state = await sqlState(
      withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
        tx.execute(
          sql`update school set slug = 'nytt-slug' where id = ${a.id}`,
        ),
      ),
    )
    expect(state).toBe('42501')
  })

  describe('worker jobs (AC-14)', () => {
    it('sees only the job school', async () => {
      const result = await withSchoolJob(dbs.app.db, { schoolId: a.id }, (tx) =>
        tx.select({ schoolId: member.schoolId }).from(member),
      )

      expect(result.ok).toBe(true)
      expect(result.ok && result.value.every((m) => m.schoolId === a.id)).toBe(
        true,
      )
      expect(result.ok && result.value.length).toBeGreaterThan(0)
    })

    it('returns not_found for a closed or missing school', async () => {
      const closed = await fx.school('closed')
      const run = async () => 'ran'

      expect(
        await withSchoolJob(dbs.app.db, { schoolId: closed.id }, run),
      ).toEqual({ ok: false, error: 'not_found' })
      expect(
        await withSchoolJob(
          dbs.app.db,
          { schoolId: '00000000-0000-7000-8000-000000000000' },
          run,
        ),
      ).toEqual({ ok: false, error: 'not_found' })
    })

    it('still runs for a suspended school', async () => {
      const suspended = await fx.school('suspended')

      expect(
        await withSchoolJob(
          dbs.app.db,
          { schoolId: suspended.id },
          async () => 'ran',
        ),
      ).toEqual({ ok: true, value: 'ran' })
    })
  })

  // One connection only, so what the helpers leave behind is visible to the next query.
  // The owner is used because it can open a session without PgBouncer in between.
  describe('context lifetime (spec invariant: transaction local only)', () => {
    let single: pg.Pool
    let singleDb: Db

    beforeAll(() => {
      if (!testEnv) throw new Error('TEST_DATABASE_URL* is not set')
      single = new pg.Pool({
        connectionString: testEnv.TEST_DATABASE_URL_UNPOOLED,
        max: 1,
        idleTimeoutMillis: 0,
      })
      singleDb = drizzle({ client: single, schema })
    })

    afterAll(async () => {
      await single?.end()
    })

    async function session() {
      const { rows } = await single.query(
        'select pg_backend_pid() as pid, app_school_id() as school, app_user_id() as "user"',
      )
      return rows[0]
    }

    it('clears the school and user once withSchool ends', async () => {
      const { pid } = await session()

      const inside = await withSchool(
        singleDb,
        { userId: account, slug: a.slug },
        async (tx) =>
          (
            await tx.execute<{ school: string }>(
              sql`select app_school_id() as school`,
            )
          ).rows[0]?.school,
      )

      expect(inside).toEqual({ ok: true, value: a.id })
      expect(await session()).toEqual({ pid, school: null, user: null })
    })

    it('clears the context when fn throws', async () => {
      const { pid } = await session()

      await expect(
        withSchool(singleDb, { userId: account, slug: a.slug }, async () => {
          throw new Error('boom')
        }),
      ).rejects.toThrow('boom')

      expect(await session()).toEqual({ pid, school: null, user: null })
    })

    it('clears the school once a worker job ends', async () => {
      const { pid } = await session()

      await withSchoolJob(singleDb, { schoolId: a.id }, async () => undefined)

      expect(await session()).toEqual({ pid, school: null, user: null })
    })
  })
})
