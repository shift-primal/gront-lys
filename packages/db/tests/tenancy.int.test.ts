import { landingTarget } from '@gront-lys/core/tenancy'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { member, school, user } from '../src/schema/index.ts'
import {
  listMySchools,
  rememberLastSchool,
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
      value: { schoolId: a.id, memberId: memberA, role: 'teacher' },
    })
    expect(inB).toEqual({
      ok: true,
      value: { schoolId: b.id, memberId: memberB, role: 'faglig_leder' },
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
        'a closed school',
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

  it('bumps version and updated_at on every update, even when the code sets neither (AC-11)', async () => {
    const before = await dbs.owner.query(
      'select version, updated_at from member where id = $1',
      [memberA],
    )
    await withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
      tx
        .update(member)
        .set({ givenName: 'Oppdatert' })
        .where(eq(member.id, memberA)),
    )
    const after = await dbs.owner.query(
      'select version, updated_at from member where id = $1',
      [memberA],
    )

    expect(after.rows[0].version).toBe(before.rows[0].version + 1)
    expect(after.rows[0].updated_at.getTime()).toBeGreaterThan(
      before.rows[0].updated_at.getTime(),
    )
  })

  it('bumps version on school as the app role, which has no grant on those columns (AC-11)', async () => {
    const before = await dbs.owner.query(
      'select version from school where id = $1',
      [a.id],
    )
    await withSchool(dbs.app.db, { userId: account, slug: a.slug }, (tx) =>
      tx
        .update(school)
        .set({ displayName: 'Nytt navn' })
        .where(eq(school.id, a.id)),
    )
    const after = await dbs.owner.query(
      'select version from school where id = $1',
      [a.id],
    )

    expect(after.rows[0].version).toBe(before.rows[0].version + 1)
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
  })
})
