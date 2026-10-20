import { randomUUID } from 'node:crypto'
import type { AuditFilter } from '@gront-lys/core/audit'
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
       values ($1, $2, 'school_opened', $3, '2026-10-01T08:00:00Z'),
              ($1, $2, 'school_opened', $4, '2026-10-03T08:00:00Z')`,
      [school.id, deputy, randomUUID(), randomUUID()],
    )
    await q(
      `insert into member_event (school_id, actor_member_id, member_id, kind, from_role, to_role, created_at)
       values ($1, $2, $3, 'role_changed', 'teacher', 'deputy_lead', '2026-10-02T08:00:00Z'),
              ($1, $2, $4, 'member_deactivated', null, null, '2026-10-04T08:00:00Z')`,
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
       values ($1, $2, 'due_set', 'system', '2026-10-05T08:00:00Z')`,
      [school.id, caseId],
    )
    await q(
      `insert into platform_event (actor_user_id, kind, school_id, created_at)
       values ($1, 'dpa_recorded', $2, '2026-10-06T08:00:00Z')`,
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

  const list = (userId: string, filter: AuditFilter = {}) =>
    runSchoolAction(deps(userId), {
      action: 'auditLog.read',
      hideForbidden: true,
      data: { slug: school.slug, ...filter },
      handler: listAuditLogAction,
    })

  const kinds = async (filter: AuditFilter) => {
    const answer = await list(leaderUser, filter)
    if (!answer.ok) throw new Error(answer.error)
    return answer.value.entries.map((e) => `${e.source} ${e.kind}`)
  }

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
        at: '2026-10-06T08:00:00.000000Z',
        kind: 'dpa_recorded',
        actor: { kind: 'support' },
        object: { kind: 'school' },
      },
      {
        at: '2026-10-05T08:00:00.000000Z',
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
        at: '2026-10-04T08:00:00.000000Z',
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
        at: '2026-10-03T08:00:00.000000Z',
        kind: 'school_opened',
        actor: { kind: 'member', name: 'Test Testesen', role: 'deputy_lead' },
        object: { kind: 'school' },
      },
      {
        at: '2026-10-02T08:00:00.000000Z',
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
        at: '2026-10-01T08:00:00.000000Z',
        kind: 'school_opened',
        actor: { kind: 'member', name: 'Test Testesen', role: 'teacher' },
        object: { kind: 'school' },
      },
    ])
    expect(answer.value.entries[4]).toMatchObject({
      fromRole: 'teacher',
      toRole: 'deputy_lead',
    })
    // AC-10: the oldest of the four pruned logs is the first school_opened (case events follow
    // their case).
    expect(answer.value.retention).toEqual({
      oldestDay: '2026-10-01',
      deletesBy: '2031-10-02',
    })
    expect(answer.value.newerCursor).toBeUndefined()
    expect(answer.value.olderCursor).toBeUndefined()
  })

  it('reads a malformed cursor as the first page', async () => {
    const answer = await list(leaderUser, { cursor: 'o|nonsense' })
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
    const answer = await list(leaderUser, { person: gone })
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.filter.person).toBeUndefined()
    expect(answer.value.entries).toHaveLength(6)
  })

  it('filters by Oslo days, both included', async () => {
    expect(await kinds({ from: '2026-10-03', to: '2026-10-04' })).toEqual([
      'm member_deactivated',
      'a school_opened',
    ])
    expect(await kinds({ from: '2026-10-06' })).toEqual(['p dpa_recorded'])
  })

  it('answers "Til" before "Fra" with nothing listed', async () => {
    const answer = await list(leaderUser, {
      from: '2026-10-04',
      to: '2026-10-03',
    })
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.rangeReversed).toBe(true)
    expect(answer.value.entries).toEqual([])
  })

  // Last, since it adds an entry: 23:30 in Oslo belongs to that Oslo day, not the UTC one.
  it('counts an entry late in the evening to its Oslo day', async () => {
    await dbs.owner.query(
      `insert into audit_event (school_id, actor_member_id, kind, session_id, created_at)
       values ($1, $2, 'school_opened', $3, '2026-10-07T21:30:00Z')`,
      [school.id, leader, randomUUID()],
    )
    expect(await kinds({ from: '2026-10-07', to: '2026-10-07' })).toEqual([
      'a school_opened',
    ])
    expect(await kinds({ from: '2026-10-08' })).toEqual([])
  })

  // AC-6: the first open records itself before the body reads, so the log lists its own opening.
  it('lists its own opening first', async () => {
    const data: AuditFilter & { readonly slug: string } = { slug: school.slug }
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
})
