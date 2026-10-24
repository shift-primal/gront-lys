import { randomUUID } from 'node:crypto'
import { auditSources } from '@gront-lys/core/audit'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  auditPageFacts,
  listAuditEntries,
  oldestAuditAt,
  pruneAuditLog,
  recordAuditEvent,
} from '../src/audit.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0016: recording reads, the five logs side by side, the policies, append only and retention
// (AC-2, AC-3, AC-5 to AC-9, AC-13).
describe.skipIf(!testEnv)('audit log (spec 0016)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let other: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  let teacher: string
  let otherLeader: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    s = await fx.school()
    other = await fx.school()
    leaderAccount = await fx.user()
    leader = await fx.member({
      schoolId: s.id,
      userId: leaderAccount,
      role: 'faglig_leder',
    })
    teacherAccount = await fx.user()
    teacher = await fx.member({ schoolId: s.id, userId: teacherAccount })
    otherLeader = await fx.member({
      schoolId: other.id,
      userId: await fx.user(),
      role: 'faglig_leder',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function as<T>(account: string, fn: (tx: Tx) => Promise<T>) {
    return withSchool(dbs.app.db, { userId: account, slug: s.slug }, fn)
  }

  async function value<T>(
    promise: Promise<{ ok: true; value: T } | { ok: false; error: string }>,
  ): Promise<T> {
    const result = await promise
    if (!result.ok) throw new Error(result.error)
    return result.value
  }

  const countReads = async (sessionId: string) => {
    const { rows } = await dbs.owner.query<{ n: number }>(
      'select count(*)::int as n from audit_event where session_id = $1',
      [sessionId],
    )
    return rows[0]?.n
  }

  describe('recording a read', () => {
    it('records once per session, kind and subject, even when two race', async () => {
      const session = randomUUID()
      const record = () =>
        value(
          as(teacherAccount, (tx) =>
            recordAuditEvent(tx, {
              schoolId: s.id,
              actorMemberId: teacher,
              kind: 'school_opened',
              sessionId: session,
            }),
          ),
        )
      await record()
      await Promise.all([record(), record()])
      expect(await countReads(session)).toBe(1)

      await value(
        as(leaderAccount, (tx) =>
          recordAuditEvent(tx, {
            schoolId: s.id,
            actorMemberId: leader,
            kind: 'teacher_card_viewed',
            subjectMemberId: teacher,
            sessionId: session,
          }),
        ),
      )
      expect(await countReads(session)).toBe(2)

      const another = randomUUID()
      await value(
        as(teacherAccount, (tx) =>
          recordAuditEvent(tx, {
            schoolId: s.id,
            actorMemberId: teacher,
            kind: 'school_opened',
            sessionId: another,
          }),
        ),
      )
      expect(await countReads(another)).toBe(1)
    })

    it('refuses a read recorded as another member', async () => {
      const state = await as(teacherAccount, (tx) =>
        sqlState(
          recordAuditEvent(tx, {
            schoolId: s.id,
            actorMemberId: leader,
            kind: 'school_opened',
            sessionId: randomUUID(),
          }),
        ),
      )
      expect(state).toEqual({ ok: true, value: '42501' })
    })

    // Spec 0036 adds a printout's plan or case and its notes flag (AC-15), spec 0038 the letter.
    it('holds ids, a kind, a session and a time only (AC-13)', async () => {
      const { rows } = await dbs.owner.query<{ column_name: string }>(
        `select column_name from information_schema.columns
         where table_schema = 'public' and table_name = 'audit_event' order by column_name`,
      )
      expect(rows.map((r) => r.column_name)).toEqual([
        'actor_member_id',
        'created_at',
        'id',
        'kind',
        'school_id',
        'session_id',
        'subject_case_id',
        'subject_change_notice_id',
        'subject_member_id',
        'subject_plan_id',
        'updated_at',
        'version',
        'with_notes',
      ])
    })
  })

  describe('who reads the logs (AC-7)', () => {
    it('shows a teacher no audit or platform rows', async () => {
      await dbs.owner.query(
        `insert into platform_event (actor_user_id, kind, school_id) values ($1, 'school_renamed', $2)`,
        [randomUUID(), s.id],
      )
      const seen = await value(
        as(teacherAccount, async (tx) => {
          const audit = await tx.execute<{ n: number }>(
            sql`select count(*)::int as n from audit_event`,
          )
          const platform = await tx.execute<{ n: number }>(
            sql`select count(*)::int as n from platform_event`,
          )
          return [audit.rows[0]?.n, platform.rows[0]?.n]
        }),
      )
      expect(seen).toEqual([0, 0])
    })

    it('never lets the leader read who in support acted', async () => {
      const state = await as(leaderAccount, (tx) =>
        sqlState(tx.execute(sql`select actor_user_id from platform_event`)),
      )
      expect(state).toEqual({ ok: true, value: '42501' })
    })
  })

  describe('the five logs side by side (AC-2, AC-3)', () => {
    let caseId: string

    beforeAll(async () => {
      await dbs.owner.query(
        `insert into member_event (school_id, actor_member_id, member_id, kind, to_role)
         values ($1, $2, $3, 'member_invited', 'teacher')`,
        [s.id, leader, teacher],
      )
      await dbs.owner.query(
        `insert into school_event (school_id, actor_member_id, kind) values ($1, $2, 'legal_name_changed')`,
        [s.id, leader],
      )
      const { rows } = await dbs.owner.query<{ id: string }>(
        `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience)
         values ($1, 'deviation', 9001, 'Sak', 'new', 'reported', $2, 'standard') returning id`,
        [s.id, leader],
      )
      caseId = rows[0]?.id ?? ''
      await dbs.owner.query(
        `insert into case_person (school_id, case_id, member_id, role) values ($1, $2, $3, 'reporter')`,
        [s.id, caseId, teacher],
      )
      await dbs.owner.query(
        `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
         values ($1, $2, 'note_added', 'member', $3, '{"text": "Hemmelig tekst"}')`,
        [s.id, caseId, teacher],
      )
      await dbs.owner.query(
        `insert into case_event (school_id, case_id, kind, actor_kind) values ($1, $2, 'due_set', 'system')`,
        [s.id, caseId],
      )
      await dbs.owner.query(
        `insert into platform_event (actor_user_id, kind, school_id, member_id)
         values ($1, 'two_factor_reset', $2, $3), ($1, 'school_renamed', $4, null)`,
        [randomUUID(), s.id, leader, other.id],
      )
      await dbs.owner.query(
        `insert into school_event (school_id, actor_member_id, kind) values ($1, $2, 'legal_name_changed')`,
        [other.id, otherLeader],
      )
    })

    it('lists every source for the leader, this school only, never a body', async () => {
      const page = await value(
        as(leaderAccount, (tx) =>
          listAuditEntries(tx, {
            schoolId: s.id,
            sources: auditSources,
            limit: 50,
          }),
        ),
      )
      const sources = new Set(page.entries.map((e) => e.source))
      expect([...sources].sort()).toEqual(['a', 'c', 'm', 'p', 's'])
      expect(JSON.stringify(page.entries)).not.toContain('Hemmelig')
      expect(
        page.entries.some((e) => e.source === 'p' && e.actorKind === 'support'),
      ).toBe(true)
      expect(
        page.entries.some((e) => e.source === 'c' && e.actorKind === 'system'),
      ).toBe(true)
      expect(page.entries.every((e) => e.actorMemberId !== otherLeader)).toBe(
        true,
      )
      expect(
        page.entries
          .filter((e) => e.source === 'p')
          .map((e) => e.kind)
          .sort(),
      ).toEqual(['school_renamed', 'two_factor_reset'])
      // Newest first, by (at, source, id).
      const keys = page.entries.map((e) => `${e.at}|${e.source}|${e.id}`)
      expect(keys).toEqual([...keys].sort().reverse())
    })

    // The page itself is leader only (`auditLog.read`); in the database a teacher still reads
    // nothing from the four leader only logs, and only the case events of cases they see.
    it('shows the teacher only case events of their own cases', async () => {
      const page = await value(
        as(teacherAccount, (tx) =>
          listAuditEntries(tx, {
            schoolId: s.id,
            sources: auditSources,
            limit: 50,
          }),
        ),
      )
      expect(new Set(page.entries.map((e) => e.source))).toEqual(new Set(['c']))
      expect(page.entries.every((e) => e.caseId === caseId)).toBe(true)
    })

    it('loads names, case references and later role changes for a page', async () => {
      const facts = await value(
        as(leaderAccount, async (tx) => {
          const page = await listAuditEntries(tx, {
            schoolId: s.id,
            sources: auditSources,
            limit: 50,
          })
          return auditPageFacts(tx, page.entries)
        }),
      )
      expect(facts.members.get(teacher)?.role).toBe('teacher')
      expect(facts.cases.get(caseId)).toEqual({
        id: caseId,
        type: 'deviation',
        number: 9001,
      })
    })

    it('filters by person and by source', async () => {
      const page = await value(
        as(leaderAccount, (tx) =>
          listAuditEntries(tx, {
            schoolId: s.id,
            sources: ['m', 'c'],
            person: teacher,
            limit: 50,
          }),
        ),
      )
      expect(page.entries.map((e) => [e.source, e.kind]).sort()).toEqual([
        ['c', 'note_added'],
        ['m', 'member_invited'],
      ])
    })
  })

  describe('paging (AC-1)', () => {
    let paged: { id: string; slug: string }
    let pagedAccount: string

    beforeAll(async () => {
      paged = await fx.school()
      pagedAccount = await fx.user()
      const lead = await fx.member({
        schoolId: paged.id,
        userId: pagedAccount,
        role: 'faglig_leder',
      })
      // 120 entries across two logs, some on the same instant, a month ago (inside the year
      // reads are shown) and one microsecond past a whole second.
      const base = new Date(
        Math.floor(Date.now() / 1000) * 1000 - 30 * 24 * 60 * 60 * 1000,
      ).toISOString()
      await dbs.owner.query(
        `insert into school_event (school_id, actor_member_id, kind, created_at)
         select $1, $2, 'legal_name_changed', $3::timestamptz + interval '1 microsecond' + (g / 2) * interval '1 second'
         from generate_series(1, 60) g`,
        [paged.id, lead, base],
      )
      await dbs.owner.query(
        `insert into audit_event (school_id, actor_member_id, kind, session_id, created_at)
         select $1, $2, 'school_opened', gen_random_uuid(), $3::timestamptz + interval '1 microsecond' + (g / 2) * interval '1 second'
         from generate_series(1, 60) g`,
        [paged.id, lead, base],
      )
    })

    const list = (cursor?: Parameters<typeof listAuditEntries>[1]['cursor']) =>
      value(
        withSchool(
          dbs.app.db,
          { userId: pagedAccount, slug: paged.slug },
          (tx) =>
            listAuditEntries(tx, {
              schoolId: paged.id,
              sources: auditSources,
              cursor,
              limit: 50,
            }),
        ),
      )

    it('pages 50, 50, 20 and back with stable cursors', async () => {
      const first = await list()
      expect(first.entries).toHaveLength(50)
      expect(first.newer).toBeUndefined()
      const second = await list(first.older)
      expect(second.entries).toHaveLength(50)
      const third = await list(second.older)
      expect(third.entries).toHaveLength(20)
      expect(third.older).toBeUndefined()
      const ids = [...first.entries, ...second.entries, ...third.entries].map(
        (e) => e.id,
      )
      expect(new Set(ids).size).toBe(120)

      const back = await list(third.newer)
      expect(back.entries.map((e) => e.id)).toEqual(
        second.entries.map((e) => e.id),
      )
      const top = await list(back.newer)
      expect(top.entries.map((e) => e.id)).toEqual(
        first.entries.map((e) => e.id),
      )
      expect(top.newer).toBeUndefined()
    })
  })

  describe('append only and retention (AC-8, AC-9)', () => {
    async function asOwner<T>(
      fn: (
        q: (text: string, values?: unknown[]) => Promise<unknown>,
      ) => Promise<T>,
    ): Promise<T> {
      const client = await dbs.owner.connect()
      try {
        await client.query('begin')
        const result = await fn((text, values) => client.query(text, values))
        await client.query('rollback')
        return result
      } catch (error) {
        await client.query('rollback')
        throw error
      } finally {
        client.release()
      }
    }

    const failsWith = async (promise: Promise<unknown>) => {
      try {
        await promise
      } catch (error) {
        return (error as { code?: string }).code
      }
      return 'passed'
    }

    it('refuses to change or delete an audit row, the owner included', async () => {
      const codes = [
        await asOwner((q) =>
          failsWith(q('update audit_event set kind = kind')),
        ),
        await asOwner((q) =>
          failsWith(q('delete from audit_event where school_id = $1', [s.id])),
        ),
      ]
      expect(codes).toEqual(['23514', '23514'])
    })

    it('refuses a retention delete of a read younger than one year', async () => {
      const code = await asOwner(async (q) => {
        await q(
          `insert into audit_event (school_id, actor_member_id, kind, session_id, created_at)
           values ($1, $2, 'school_opened', gen_random_uuid(), now() - interval '11 months')`,
          [s.id, leader],
        )
        await q("select set_config('app.purge', 'retention', true)")
        return failsWith(
          q(
            `delete from audit_event where school_id = $1 and created_at < now() - interval '10 months'`,
            [s.id],
          ),
        )
      })
      expect(code).toBe('23514')
    })

    it('refuses a retention delete of a change younger than five years', async () => {
      const code = await asOwner(async (q) => {
        await q(
          `insert into member_event (school_id, actor_member_id, member_id, kind, created_at)
           values ($1, $2, $3, 'invite_resent', now() - interval '4 years')`,
          [s.id, leader, teacher],
        )
        await q("select set_config('app.purge', 'retention', true)")
        return failsWith(
          q(
            `delete from member_event where school_id = $1 and created_at < now() - interval '3 years'`,
            [s.id],
          ),
        )
      })
      expect(code).toBe('23514')
    })

    it('still refuses the closed school purge on the platform log', async () => {
      const code = await asOwner(async (q) => {
        await q("select set_config('app.purge', 'on', true)")
        return failsWith(
          q('delete from platform_event where school_id = $1', [s.id]),
        )
      })
      expect(code).toBe('23514')
    })

    it('lets only the platform role prune, and prunes only changes over five years and reads over one', async () => {
      const appCode = await failsWith(
        dbs.app.pool.query('select * from prune_audit_log()'),
      )
      expect(appCode).toBe('42501')

      const ages = [
        {
          change: `now() - interval '6 years'`,
          read: `now() - interval '13 months'`,
        },
        {
          change: `now() - interval '4 years'`,
          read: `now() - interval '11 months'`,
        },
      ]
      for (const { change: at, read } of ages) {
        await dbs.owner.query(
          `insert into member_event (school_id, actor_member_id, member_id, kind, created_at)
           values ($1, $2, $3, 'invite_resent', ${at})`,
          [s.id, leader, teacher],
        )
        await dbs.owner.query(
          `insert into school_event (school_id, actor_member_id, kind, created_at)
           values ($1, $2, 'org_number_changed', ${at})`,
          [s.id, leader],
        )
        await dbs.owner.query(
          `insert into audit_event (school_id, actor_member_id, kind, session_id, created_at)
           values ($1, $2, 'audit_log_viewed', gen_random_uuid(), ${read})`,
          [s.id, leader],
        )
        await dbs.owner.query(
          `insert into platform_event (actor_user_id, kind, school_id, created_at)
           values ($1, 'dpa_recorded', $2, ${at})`,
          [randomUUID(), s.id],
        )
      }
      // AC-10: the oldest change and the oldest read, as the leader reads them.
      const oldestIn = async () => {
        const { rows } = await dbs.owner.query<{ changes: Date; reads: Date }>(
          `select least(
             (select min(created_at) from member_event where school_id = $1),
             (select min(created_at) from school_event where school_id = $1),
             (select min(created_at) from platform_event where school_id = $1)) as changes,
             (select min(created_at) from audit_event where school_id = $1) as reads`,
          [s.id],
        )
        return rows[0]
      }
      const before = await oldestIn()
      expect(
        await value(as(leaderAccount, (tx) => oldestAuditAt(tx, s.id))),
      ).toEqual(before)
      // AC-2: the log shows a change for five years and a read for one, before the prune runs.
      const shown = await value(
        as(leaderAccount, (tx) =>
          listAuditEntries(tx, {
            schoolId: s.id,
            sources: ['m', 'a'],
            limit: 500,
          }),
        ),
      )
      const oldestShown = (source: string) =>
        Math.min(
          ...shown.entries
            .filter((e) => e.source === source)
            .map((e) => new Date(e.at).getTime()),
        )
      const day = 24 * 60 * 60 * 1000
      expect(Date.now() - oldestShown('m')).toBeLessThan(5 * 366 * day)
      expect(Date.now() - oldestShown('m')).toBeGreaterThan(4 * 365 * day)
      expect(Date.now() - oldestShown('a')).toBeLessThan(366 * day)
      expect(Date.now() - oldestShown('a')).toBeGreaterThan(300 * day)
      expect(await pruneAuditLog(dbs.platform.db)).toEqual({
        memberEventsDeleted: 1,
        schoolEventsDeleted: 1,
        auditEventsDeleted: 1,
        platformEventsDeleted: 1,
        changeNoticesDeleted: 0,
        changeNoticeEntriesDeleted: 0,
      })
      const after = await oldestIn()
      expect(after?.changes.getTime()).toBeGreaterThan(
        before?.changes.getTime() ?? 0,
      )
      expect(after?.reads.getTime()).toBeGreaterThan(
        before?.reads.getTime() ?? 0,
      )
      expect(
        await value(as(leaderAccount, (tx) => oldestAuditAt(tx, s.id))),
      ).toEqual(after)
      const left = await dbs.owner.query<{ n: number }>(
        `select (select count(*) from member_event where school_id = $1 and created_at < now() - interval '3 years')
          + (select count(*) from school_event where school_id = $1 and created_at < now() - interval '3 years')
          + (select count(*) from audit_event where school_id = $1 and created_at < now() - interval '10 months')
          + (select count(*) from platform_event where school_id = $1 and created_at < now() - interval '3 years') as n`,
        [s.id],
      )
      expect(Number(left.rows[0]?.n)).toBe(4)
    })
  })
})
