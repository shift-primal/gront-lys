import { randomUUID } from 'node:crypto'
import type { AuditFilter } from '@gront-lys/core/audit'
import { addDays, addYears, osloDay, osloMidnight } from '@gront-lys/core/oslo'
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
import { listAuditLogAction } from '../../../src/features/audit/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0016 through the school handler: only the active faglig leder reads the log (AC-1), and each
// entry carries its actor with the role at the time, and its object (AC-1, AC-3).
describe.skipIf(!testEnv)('the school log action', () => {
  // Days counted from a month ago, so every entry stays inside the year reads are kept (AC-2).
  const start = addDays(osloDay(new Date()), -30)
  const day = (n: number) => addDays(start, n)
  const at = (n: number) => `${day(n)}T08:00:00Z`
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let deputyUser: string
  let deputy: string
  let gone: string
  let caseId: string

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
    deputyUser = await fx.user()
    deputy = await fx.member({
      schoolId: school.id,
      userId: deputyUser,
      role: 'deputy_lead',
    })
    gone = await fx.member({ schoolId: school.id, anonymised: true })
    const q = (text: string, values: unknown[]) => dbs.owner.query(text, values)
    // The deputy opened the school as a teacher, was made deputy, then opened it again.
    await q(
      `insert into audit_event (school_id, actor_member_id, kind, session_id, created_at)
       values ($1, $2, 'school_opened', $3, '${at(1)}'),
              ($1, $2, 'school_opened', $4, '${at(3)}')`,
      [school.id, deputy, randomUUID(), randomUUID()],
    )
    await q(
      `insert into member_event (school_id, actor_member_id, member_id, kind, from_role, to_role, created_at)
       values ($1, $2, $3, 'role_changed', 'teacher', 'deputy_lead', '${at(2)}'),
              ($1, $2, $4, 'member_deactivated', null, null, '${at(4)}')`,
      [school.id, leader, deputy, gone],
    )
    const { rows } = await q(
      `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience)
       values ($1, 'deviation', 7001, 'Sak', 'new', 'reported', $2, 'standard') returning id`,
      [school.id, leader],
    )
    caseId = (rows[0] as { id: string }).id
    await q(
      `insert into case_person (school_id, case_id, member_id, role) values ($1, $2, $3, 'reporter')`,
      [school.id, caseId, leader],
    )
    await q(
      `insert into case_event (school_id, case_id, kind, actor_kind, created_at)
       values ($1, $2, 'due_set', 'system', '${at(5)}')`,
      [school.id, caseId],
    )
    await q(
      `insert into platform_event (actor_user_id, kind, school_id, created_at)
       values ($1, 'dpa_recorded', $2, '${at(6)}')`,
      [randomUUID(), school.id],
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

  // The whole log, the reads ("Vis innsyn") included, unless a test says otherwise.
  const list = (userId: string, filter: AuditFilter = { reads: true }) =>
    runSchoolAction(deps(userId), {
      action: 'auditLog.read',
      hideForbidden: true,
      data: { slug: school.slug, ...filter },
      handler: listAuditLogAction,
    })

  const kinds = async (filter: AuditFilter) => {
    const answer = await list(leaderUser, { reads: true, ...filter })
    if (!answer.ok) throw new Error(answer.error)
    return answer.value.entries.map((e) => `${e.source} ${e.kind}`)
  }

  it('leaves the reads out until "Vis innsyn" is on', async () => {
    const changes = await kinds({ reads: undefined })
    expect(changes.length).toBeGreaterThan(0)
    expect(changes.some((k) => k.startsWith('a '))).toBe(false)
    expect((await kinds({ reads: true })).some((k) => k.startsWith('a '))).toBe(
      true,
    )
  })

  it('answers not found to anyone but the faglig leder', async () => {
    expect(await list(deputyUser)).toEqual({ ok: false, error: 'not_found' })
  })

  it('lists newest first with the actor, their role at the time, and the object', async () => {
    const answer = await list(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    const lines = answer.value.entries.map((e) => ({
      at: e.at,
      kind: e.kind,
      actor: e.actor,
      object: e.object,
    }))
    expect(lines).toEqual([
      {
        at: `${day(6)}T08:00:00.000000Z`,
        kind: 'dpa_recorded',
        actor: { kind: 'support' },
        object: { kind: 'school' },
      },
      {
        at: `${day(5)}T08:00:00.000000Z`,
        kind: 'due_set',
        actor: { kind: 'system' },
        object: {
          kind: 'case',
          type: 'deviation',
          number: 7001,
          reference: 'AVV-7001',
        },
      },
      {
        at: `${day(4)}T08:00:00.000000Z`,
        kind: 'member_deactivated',
        actor: { kind: 'member', name: 'Test Testesen', role: 'faglig_leder' },
        object: {
          kind: 'person',
          memberId: gone,
          name: undefined,
          hasCard: false,
        },
      },
      {
        at: `${day(3)}T08:00:00.000000Z`,
        kind: 'school_opened',
        actor: { kind: 'member', name: 'Test Testesen', role: 'deputy_lead' },
        object: { kind: 'school' },
      },
      {
        at: `${day(2)}T08:00:00.000000Z`,
        kind: 'role_changed',
        actor: { kind: 'member', name: 'Test Testesen', role: 'faglig_leder' },
        object: {
          kind: 'person',
          memberId: deputy,
          name: 'Test Testesen',
          hasCard: true,
        },
      },
      {
        at: `${day(1)}T08:00:00.000000Z`,
        kind: 'school_opened',
        actor: { kind: 'member', name: 'Test Testesen', role: 'teacher' },
        object: { kind: 'school' },
      },
    ])
    expect(answer.value.entries[4]).toMatchObject({
      fromRole: 'teacher',
      toRole: 'deputy_lead',
    })
    // AC-10: the oldest change is the role change (case events follow their case), and the
    // oldest read the first school_opened.
    expect(answer.value.retention).toEqual({
      changes: {
        oldestDay: day(2),
        deletesBy: addDays(addYears(day(2), 5), 1),
      },
      reads: { oldestDay: day(1), deletesBy: addDays(addYears(day(1), 1), 1) },
    })
    expect(answer.value.newerCursor).toBeUndefined()
    expect(answer.value.olderCursor).toBeUndefined()
  })

  it('reads a malformed cursor as the first page', async () => {
    const answer = await list(leaderUser, {
      cursor: 'o|nonsense',
      reads: true,
    })
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.entries).toHaveLength(6)
  })

  // AC-4.
  it('offers the members with a name as people, the anonymised one left out', async () => {
    const answer = await list(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.people.map((p) => p.id).sort()).toEqual(
      [leader, deputy].sort(),
    )
  })

  it('filters by area', async () => {
    expect(await kinds({ area: 'support' })).toEqual(['p dpa_recorded'])
    expect(await kinds({ area: 'access' })).toEqual([
      'a school_opened',
      'a school_opened',
    ])
  })

  it('filters by a person as the actor or the person acted on', async () => {
    expect(await kinds({ person: deputy })).toEqual([
      'a school_opened',
      'm role_changed',
      'a school_opened',
    ])
  })

  it('drops a person who is not one of the people', async () => {
    const answer = await list(leaderUser, { person: gone, reads: true })
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.filter.person).toBeUndefined()
    expect(answer.value.entries).toHaveLength(6)
  })

  it('filters by Oslo days, both included', async () => {
    expect(await kinds({ from: day(3), to: day(4) })).toEqual([
      'm member_deactivated',
      'a school_opened',
    ])
    expect(await kinds({ from: day(6) })).toEqual(['p dpa_recorded'])
  })

  it('answers "Til" before "Fra" with nothing listed', async () => {
    const answer = await list(leaderUser, {
      from: day(4),
      to: day(3),
      reads: true,
    })
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.rangeReversed).toBe(true)
    expect(answer.value.entries).toEqual([])
  })

  // Last, since it adds an entry: 23:30 in Oslo belongs to that Oslo day, not the UTC one.
  it('counts an entry late in the evening to its Oslo day', async () => {
    await dbs.owner.query(
      `insert into audit_event (school_id, actor_member_id, kind, session_id, created_at)
       values ($1, $2, 'school_opened', $3, $4)`,
      [
        school.id,
        leader,
        randomUUID(),
        new Date(osloMidnight(day(8)).getTime() - 30 * 60_000).toISOString(),
      ],
    )
    expect(await kinds({ from: day(7), to: day(7) })).toEqual([
      'a school_opened',
    ])
    expect(await kinds({ from: day(8) })).toEqual([])
  })

  // AC-6: the first open records itself before the body reads, so the log lists its own opening.
  it('lists its own opening first', async () => {
    const data: AuditFilter & { readonly slug: string } = {
      slug: school.slug,
      reads: true,
    }
    const answer = await runSchoolAction(deps(leaderUser), {
      action: 'auditLog.read',
      hideForbidden: true,
      audit: 'audit_log_viewed',
      data,
      handler: listAuditLogAction,
    })
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.entries[0]).toMatchObject({
      kind: 'audit_log_viewed',
      actor: { kind: 'member', role: 'faglig_leder' },
    })
  })

  // Spec 0036, AC-16: a printout under "Innsyn og tilgang", with the plan's year, the case and
  // its notes flag, or the approvals; spec 0038, AC-20: the change notice, and a sent one again
  // with its send day.
  it('lists a printout with what it printed', async () => {
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into annual_plan (school_id, year, lock_on) values ($1, 2026, '2026-02-01')
       returning id`,
      [school.id],
    )
    const notice = await dbs.owner.query<{ id: string }>(
      `insert into change_notice (school_id, actor_member_id, kind, state, lines, created_at)
       values ($1, $2, 'sent',
         '{"v":1,"orgNumber":"910000004","classes":[],"areaHolders":{},"staff":[]}',
         '{"v":1,"lines":[]}', '2026-10-20T10:00:00Z')
       returning id`,
      [school.id, leader],
    )
    await dbs.owner.query(
      `insert into audit_event (school_id, actor_member_id, kind, session_id, subject_plan_id,
         subject_case_id, with_notes, subject_change_notice_id)
       values ($1, $2, 'plan_printed', gen_random_uuid(), $3, null, null, null),
              ($1, $2, 'case_printed', gen_random_uuid(), null, $4, true, null),
              ($1, $2, 'approvals_printed', gen_random_uuid(), null, null, null, null),
              ($1, $2, 'change_notice_printed', gen_random_uuid(), null, null, null, null),
              ($1, $2, 'change_notice_printed', gen_random_uuid(), null, null, null, $5)`,
      [school.id, leader, rows[0]?.id, caseId, notice.rows[0]?.id],
    )
    const answer = await list(leaderUser, { reads: true, area: 'access' })
    if (!answer.ok) throw new Error(answer.error)
    const printed = answer.value.entries
      .filter((e) => e.kind.endsWith('_printed'))
      .map((e) => ({ kind: e.kind, object: e.object, withNotes: e.withNotes }))
    expect(printed).toEqual(
      expect.arrayContaining([
        {
          kind: 'plan_printed',
          object: { kind: 'plan', year: 2026 },
          withNotes: undefined,
        },
        {
          kind: 'case_printed',
          object: {
            kind: 'case',
            type: 'deviation',
            number: 7001,
            reference: 'AVV-7001',
          },
          withNotes: true,
        },
        {
          kind: 'approvals_printed',
          object: { kind: 'approvals' },
          withNotes: undefined,
        },
        {
          kind: 'change_notice_printed',
          object: { kind: 'notice' },
          withNotes: undefined,
        },
        {
          kind: 'change_notice_printed',
          object: { kind: 'notice', sentOn: '2026-10-20' },
          withNotes: undefined,
        },
      ]),
    )
    expect(printed).toHaveLength(5)
  })
})
