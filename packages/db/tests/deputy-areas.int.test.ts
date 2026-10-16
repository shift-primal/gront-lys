import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  assignDeputyArea,
  endDeputyArea,
  readDeputySection,
} from '../src/deputy-areas.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0015: assigning and ending deputy areas, the takeover, and the role following the areas
// (AC-8 to AC-11, AC-13, AC-14).
describe.skipIf(!testEnv)('deputy areas (spec 0015)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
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
    // MC is A1, A2 and A; the school offers A2 and A.
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'A2', '2026-01-01'), ($1, 'A', '2026-01-01')`,
      [s.id],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function asLeader<T>(fn: (tx: Tx) => Promise<T>) {
    const result = await withSchool(
      dbs.app.db,
      { userId: leaderAccount, slug: s.slug },
      fn,
    )
    if (!result.ok) throw new Error(result.error)
    return result.value
  }

  const by = () => ({
    schoolId: s.id,
    actorMemberId: leader,
    now,
    today,
  })

  // A teacher with a valid authorisation in each class given.
  async function teacher(classes: readonly string[], role = 'teacher') {
    const id = await fx.member({
      schoolId: s.id,
      userId: await fx.user(),
      role,
    })
    for (const code of classes) {
      const { rows } = await dbs.owner.query(
        `insert into class_authorisation (school_id, member_id, class_code)
         values ($1, $2, $3) returning id`,
        [s.id, id, code],
      )
      await dbs.owner.query(
        `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
           valid_until, confirmed_by_member_id, confirmed_at)
         values ($1, $2, 'svv', '2026-10-01', '2029-12-31', $3, now())`,
        [s.id, rows[0].id, leader],
      )
    }
    return id
  }

  async function memberRole(id: string) {
    const { rows } = await dbs.owner.query(
      'select role from member where id = $1',
      [id],
    )
    return rows[0]?.role
  }

  async function events(id: string) {
    const { rows } = await dbs.owner.query(
      `select kind, from_role, to_role from member_event where member_id = $1
       order by created_at, kind`,
      [id],
    )
    return rows.map((r) => [r.kind, r.from_role, r.to_role])
  }

  async function current(area: string) {
    const { rows } = await dbs.owner.query(
      `select id, member_id, practice_confirmed_by_member_id from deputy_area_assignment
       where school_id = $1 and area = $2 and ended_on is null`,
      [s.id, area],
    )
    return rows[0]
  }

  const assign = (
    memberId: string,
    area: 'mc' | 'am146' | 'tractor',
    expectedHolderId?: string,
  ) =>
    asLeader((tx) =>
      assignDeputyArea(tx, { ...by(), memberId, area, expectedHolderId }),
    )

  it('assigns only with an active authorisation in every offered class of the area (AC-9)', async () => {
    const partial = await teacher(['A'])
    expect(await assign(partial, 'mc')).toEqual({
      ok: false,
      error: 'not_eligible',
    })
    expect(await assign(partial, 'tractor')).toEqual({
      ok: false,
      error: 'not_eligible',
    })
    const office = await fx.member({
      schoolId: s.id,
      userId: await fx.user(),
      role: 'office',
    })
    expect(await assign(office, 'mc')).toEqual({
      ok: false,
      error: 'not_found',
    })
    const left = await teacher(['A', 'A2'])
    await dbs.owner.query(
      `insert into teacher_profile (school_id, member_id, employment_status, employed_to)
       values ($1, $2, 'left', '2026-10-01')`,
      [s.id, left],
    )
    expect(await assign(left, 'mc')).toEqual({
      ok: false,
      error: 'not_allowed',
    })
  })

  it('makes a teacher a deputy, with the practice confirmed by the leader (AC-10, AC-13)', async () => {
    const t = await teacher(['A', 'A2'])
    expect(await assign(t, 'mc')).toEqual({ ok: true, value: undefined })
    expect(await current('mc')).toMatchObject({
      member_id: t,
      practice_confirmed_by_member_id: leader,
    })
    expect(await memberRole(t)).toBe('deputy_lead')
    expect(await events(t)).toEqual([
      ['deputy_area_assigned', null, null],
      ['role_changed', 'teacher', 'deputy_lead'],
    ])
    const section = await asLeader((tx) =>
      readDeputySection(tx, {
        memberId: t,
        memberStatus: 'active',
        leaderId: leader,
        today,
      }),
    )
    expect(section.areas.map((a) => [a.area, a.offeredClasses])).toEqual([
      ['mc', ['A2', 'A']],
      ['am146', []],
      ['tractor', []],
    ])
    expect(section.areas[0]?.holder?.memberId).toBe(t)
    expect([...section.memberActiveClasses].sort()).toEqual(['A', 'A2'])
    expect(section.leaderActiveClasses).toEqual([])
  })

  it('takes the area over from its holder, who becomes a teacher again (AC-10, AC-14)', async () => {
    const holder = (await current('mc'))?.member_id as string
    const next = await teacher(['A', 'A2'])
    expect(await assign(next, 'mc')).toEqual({ ok: false, error: 'stale' })
    expect(await assign(next, 'mc', holder)).toEqual({
      ok: true,
      value: undefined,
    })
    expect((await current('mc'))?.member_id).toBe(next)
    expect(await memberRole(holder)).toBe('teacher')
    expect(await memberRole(next)).toBe('deputy_lead')
    expect((await events(holder)).slice(-2)).toEqual([
      ['deputy_area_ended', null, null],
      ['role_changed', 'deputy_lead', 'teacher'],
    ])
    const section = await asLeader((tx) =>
      readDeputySection(tx, {
        memberId: holder,
        memberStatus: 'active',
        leaderId: undefined,
        today,
      }),
    )
    expect(section.history.map((h) => [h.area, h.endedOn])).toEqual([
      ['mc', today],
    ])
  })

  it('lets one of two parallel assigns win, the other answering stale', async () => {
    const holder = (await current('mc'))?.member_id as string
    const a = await teacher(['A', 'A2'])
    const b = await teacher(['A', 'A2'])
    const both = await Promise.all([
      assign(a, 'mc', holder),
      assign(b, 'mc', holder),
    ])
    expect(both.map((r) => r.ok).sort()).toEqual([false, true])
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, error: 'stale' })
  })

  it('ends an area, and the last one makes the member a teacher (AC-11)', async () => {
    const held = await current('mc')
    expect(
      await asLeader((tx) =>
        endDeputyArea(tx, { ...by(), assignmentId: held.id }),
      ),
    ).toEqual({ ok: true, value: undefined })
    expect(await current('mc')).toBeUndefined()
    expect(await memberRole(held.member_id)).toBe('teacher')
    expect(
      await asLeader((tx) =>
        endDeputyArea(tx, { ...by(), assignmentId: held.id }),
      ),
    ).toEqual({ ok: false, error: 'stale' })
  })

  it('refuses a teacher writing an area, as the policy does', async () => {
    const t = await teacher(['A', 'A2'])
    const account = (
      await dbs.owner.query('select user_id from member where id = $1', [t])
    ).rows[0].user_id
    await expect(
      withSchool(dbs.app.db, { userId: account, slug: s.slug }, (tx) =>
        assignDeputyArea(tx, {
          ...by(),
          actorMemberId: t,
          memberId: t,
          area: 'mc',
          expectedHolderId: undefined,
        }),
      ),
    ).rejects.toThrow()
  })
})
