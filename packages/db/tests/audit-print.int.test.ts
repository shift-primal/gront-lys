import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  auditPageFacts,
  listAuditEntries,
  oldestAuditAt,
  pruneAuditLog,
  recordPrintedAuditEvent,
} from '../src/audit.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0036, milestone 3 (AC-15, AC-16): a printout is a row every time, with the plan or case it
// printed and the notes flag, shown in the Logg and kept five years like a change.
describe.skipIf(!testEnv)('printouts in the audit log (spec 0036)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let planId: string
  let caseId: string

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
    const plan = await dbs.owner.query<{ id: string }>(
      `insert into annual_plan (school_id, year, lock_on) values ($1, 2026, '2026-02-01')
       returning id`,
      [s.id],
    )
    planId = plan.rows[0]?.id ?? ''
    const found = await dbs.owner.query<{ id: string }>(
      `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience)
       values ($1, 'deviation', 12, 'Mobilbruk', 'new', 'reported', $2, 'standard') returning id`,
      [s.id, leader],
    )
    caseId = found.rows[0]?.id ?? ''
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function asLeader<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const result = await withSchool(
      dbs.app.db,
      { userId: leaderAccount, slug: s.slug },
      fn,
    )
    if (!result.ok) throw new Error(result.error)
    return result.value
  }

  const failsWith = async (promise: Promise<unknown>) => {
    try {
      await promise
    } catch (error) {
      return (error as { code?: string }).code
    }
    return 'passed'
  }

  const printRows = async () => {
    const { rows } = await dbs.owner.query<{
      kind: string
      subject_plan_id: string | null
      subject_case_id: string | null
      with_notes: boolean | null
    }>(
      `select kind, subject_plan_id, subject_case_id, with_notes from audit_event
        where school_id = $1 and kind like '%_printed' order by created_at, id`,
      [s.id],
    )
    return rows
  }

  it('records a row for every download, even twice in one session (AC-15)', async () => {
    const sessionId = randomUUID()
    const record = (
      printed: Parameters<typeof recordPrintedAuditEvent>[1]['printed'],
    ) =>
      asLeader((tx) =>
        recordPrintedAuditEvent(tx, {
          schoolId: s.id,
          actorMemberId: leader,
          sessionId,
          printed,
        }),
      )
    await record({ kind: 'plan_printed', planId, withExecutions: false })
    await record({ kind: 'plan_printed', planId, withExecutions: true })
    await record({ kind: 'case_printed', caseId, withNotes: true })
    await record({ kind: 'approvals_printed' })
    expect(await printRows()).toEqual([
      {
        kind: 'plan_printed',
        subject_plan_id: planId,
        subject_case_id: null,
        with_notes: false,
      },
      {
        kind: 'plan_printed',
        subject_plan_id: planId,
        subject_case_id: null,
        with_notes: true,
      },
      {
        kind: 'case_printed',
        subject_plan_id: null,
        subject_case_id: caseId,
        with_notes: true,
      },
      {
        kind: 'approvals_printed',
        subject_plan_id: null,
        subject_case_id: null,
        with_notes: null,
      },
    ])
  })

  it('sets each subject for its kind, and the notes flag on a case and a plan only (issue 236)', async () => {
    const insert = (columns: string, values: string, params: unknown[]) =>
      failsWith(
        dbs.owner.query(
          `insert into audit_event (school_id, actor_member_id, session_id, ${columns})
           values ($1, $2, gen_random_uuid(), ${values})`,
          [s.id, leader, ...params],
        ),
      )
    const codes = [
      await insert('kind', `'plan_printed'`, []),
      await insert('kind, subject_case_id', `'case_printed', $3`, [caseId]),
      await insert('kind, with_notes', `'approvals_printed', false`, []),
      await insert('kind, subject_plan_id', `'school_opened', $3`, [planId]),
      await insert(
        'kind, subject_plan_id, subject_case_id, with_notes',
        `'case_printed', $3, $4, false`,
        [planId, caseId],
      ),
    ]
    expect(codes).toEqual(['23514', '23514', '23514', '23514', '23514'])
  })

  it('shows a printout in the Logg for five years, with its plan’s year and case (AC-16)', async () => {
    await dbs.owner.query(
      `insert into audit_event (school_id, actor_member_id, kind, session_id, subject_plan_id, created_at)
       values ($1, $2, 'plan_printed', gen_random_uuid(), $3, now() - interval '4 years'),
       ($1, $2, 'school_opened', gen_random_uuid(), null, now() - interval '2 years')`,
      [s.id, leader, planId],
    )
    const page = await asLeader((tx) =>
      listAuditEntries(tx, { schoolId: s.id, sources: ['a'], limit: 50 }),
    )
    const kinds = page.entries.map((e) => e.kind)
    expect(kinds.filter((k) => k === 'plan_printed')).toHaveLength(3)
    expect(kinds).not.toContain('school_opened')
    const printedCase = page.entries.find((e) => e.kind === 'case_printed')
    expect(printedCase).toMatchObject({ caseId, withNotes: true })
    const facts = await asLeader((tx) => auditPageFacts(tx, page.entries))
    expect(facts.planYears.get(planId)).toBe(2026)
    expect(facts.cases.get(caseId)).toMatchObject({ number: 12 })
    // The four year old printout is the oldest change; the two year old read is past its year.
    const oldest = await asLeader((tx) => oldestAuditAt(tx, s.id))
    const day = 24 * 60 * 60 * 1000
    expect(Date.now() - (oldest.changes?.getTime() ?? 0)).toBeGreaterThan(
      4 * 365 * day - day,
    )
    expect(Date.now() - (oldest.reads?.getTime() ?? 0)).toBeGreaterThan(
      2 * 365 * day - day,
    )
  })

  it('refuses a retention delete of a printout younger than five years', async () => {
    const client = await dbs.owner.connect()
    try {
      await client.query('begin')
      await client.query("select set_config('app.purge', 'retention', true)")
      const code = await failsWith(
        client.query(
          `delete from audit_event where school_id = $1 and kind = 'plan_printed'
             and created_at < now() - interval '3 years'`,
          [s.id],
        ),
      )
      expect(code).toBe('23514')
    } finally {
      await client.query('rollback')
      client.release()
    }
  })

  it('prunes a printout at five years, not at thirteen months (AC-16)', async () => {
    await dbs.owner.query(
      `insert into audit_event (school_id, actor_member_id, kind, session_id, subject_case_id, with_notes, created_at)
       values ($1, $2, 'case_printed', gen_random_uuid(), $3, false, now() - interval '5 years 1 day'),
       ($1, $2, 'case_printed', gen_random_uuid(), $3, false, now() - interval '13 months')`,
      [s.id, leader, caseId],
    )
    await pruneAuditLog(dbs.platform.db)
    const { rows } = await dbs.owner.query<{ age: string }>(
      `select case when created_at < now() - interval '5 years' then 'over five'
         when created_at < now() - interval '1 year' then 'over one' else 'new' end as age,
         kind
       from audit_event where school_id = $1 order by created_at`,
      [s.id],
    )
    // The read two years old goes; the printouts four years and thirteen months old stay.
    expect(rows).toEqual([
      { age: 'over one', kind: 'plan_printed' },
      { age: 'over one', kind: 'case_printed' },
      { age: 'new', kind: 'plan_printed' },
      { age: 'new', kind: 'plan_printed' },
      { age: 'new', kind: 'case_printed' },
      { age: 'new', kind: 'approvals_printed' },
    ])
  })
})
