import { randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import pg from 'pg'
import { loadTestEnv } from '../../../../vitest.integration.ts'
import { createDirectPool, createPooledDb } from '../../src/client.ts'
import { createPlatformDb } from '../../src/platform.ts'

export const testEnv = loadTestEnv()

// Deleted in this order before members: every foreign key is RESTRICT.
const caseTables = [
  // The annual plan (spec 0025): its history goes first in purgeMemberEvents.
  'plan_execution',
  'plan_line',
  'annual_plan',
  // Links before their cases (spec 0019, the purge order).
  'case_link',
  'case_event',
  'case_section',
  'case_person',
  'case_file',
  'case_counter',
  'deputy_area_assignment',
  // Class authorisations (spec 0015): the checks go first in purgeMemberEvents.
  'class_authorisation',
  // The teacher card (spec 0013), and the approval period and etterutdanning (spec 0023).
  'teacher_approval_period',
  'teacher_continuing_education',
  'teacher_competence',
  'teacher_profile',
  'class_offered',
  // Invite links before members (spec 0008's purge order).
  'member_invite',
] as const

export type TestDbs = ReturnType<typeof connectTestDbs>

// Call only inside a describe.skipIf(!testEnv) block.
export function connectTestDbs() {
  if (!testEnv) throw new Error('TEST_DATABASE_URL* is not set')
  const app = createPooledDb(testEnv.TEST_DATABASE_URL)
  const platform = createPlatformDb(testEnv.TEST_DATABASE_URL_PLATFORM)
  const owner = createDirectPool(testEnv.TEST_DATABASE_URL_UNPOOLED, { max: 3 })
  return {
    app,
    platform,
    owner,
    end: () => Promise.all([app.pool.end(), platform.pool.end(), owner.end()]),
  }
}

// Builds rows on the owner connection (RLS bypassed) and removes them again afterwards.
export function createFixture(owner: pg.Pool) {
  const schools: string[] = []
  const users: string[] = []
  const run = randomUUID().slice(0, 8)
  let n = 0

  async function one<T>(text: string, values: unknown[]): Promise<T> {
    const { rows } = await owner.query(text, values)
    return rows[0] as T
  }

  return {
    // Every school has its data processing agreement unless `dpa: false` (spec 0008).
    async school(
      status: 'active' | 'suspended' | 'closed' = 'active',
      options: { dpa?: boolean } = {},
    ): Promise<{ id: string; slug: string }> {
      const slug = `test-${run}-${++n}`
      const dpa = options.dpa ?? true
      const row = await one<{ id: string; slug: string }>(
        `insert into school (slug, display_name, org_number, status, closed_at,
           dpa_signed_on, dpa_version, dpa_signed_by)
         values ($1, $2, '910000004', $3, case when $3 = 'closed' then now() end,
           case when $4 then date '2026-09-01' end, case when $4 then 'test' end,
           case when $4 then 'Test Testesen' end)
         returning id, slug`,
        [slug, `Testskole ${run} ${n}`, status, dpa],
      )
      schools.push(row.id)
      return row
    },

    async user(): Promise<string> {
      const row = await one<{ id: string }>(
        `insert into "user" (name, email) values ('Test', $1) returning id`,
        [`test-${run}-${++n}@example.no`],
      )
      users.push(row.id)
      return row.id
    },

    // A user who can sign in: a `credential` row holding a real scrypt hash of `password`.
    async account(
      password = 'riktig-passord-for-test',
    ): Promise<{ id: string; email: string; password: string }> {
      const email = `test-${run}-${++n}@example.no`
      const row = await one<{ id: string }>(
        `insert into "user" (name, email) values ('Test', $1) returning id`,
        [email],
      )
      users.push(row.id)
      await owner.query(
        `insert into auth_credential (user_id, account_id, provider_id, password)
         values ($1, $2, 'credential', $3)`,
        [row.id, row.id, await hashPassword(password)],
      )
      return { id: row.id, email, password }
    },

    async member(input: {
      schoolId: string
      userId?: string
      role?: string
      status?: string
      anonymised?: boolean
      invitedByMemberId?: string
      deactivatedAt?: Date
      // An active faglig leder's account has two factor on, as spec 0014 AC-4 requires; false
      // leaves it off, for the tests of that rule.
      twoFactor?: boolean
    }): Promise<string> {
      const status = input.anonymised
        ? 'deactivated'
        : (input.status ?? (input.userId ? 'active' : 'no_login'))
      const row = await one<{ id: string }>(
        `insert into member (school_id, user_id, given_name, family_name, role, status,
           invited_by_member_id, deactivated_at, anonymised_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [
          input.schoolId,
          input.anonymised ? null : (input.userId ?? null),
          input.anonymised ? null : 'Test',
          input.anonymised ? null : 'Testesen',
          input.role ?? 'teacher',
          status,
          input.invitedByMemberId ?? null,
          status === 'deactivated' ? (input.deactivatedAt ?? new Date()) : null,
          input.anonymised ? new Date() : null,
        ],
      )
      if (
        input.userId &&
        !input.anonymised &&
        (input.twoFactor ?? input.role === 'faglig_leder')
      ) {
        await owner.query(
          'update "user" set two_factor_enabled = true where id = $1',
          [input.userId],
        )
      }
      return row.id
    },

    // A system admin, with two factor on unless `twoFactor: false` (spec 0014, AC-4).
    async admin(userId: string, options: { twoFactor?: boolean } = {}) {
      await owner.query('insert into system_admin (user_id) values ($1)', [
        userId,
      ])
      await owner.query(
        'update "user" set two_factor_enabled = $2 where id = $1',
        [userId, options.twoFactor ?? true],
      )
    },

    // Removes an account the code under test created, along with the fixture's own.
    adopt(userId: string): void {
      users.push(userId)
    },

    adoptSchool(schoolId: string): void {
      schools.push(schoolId)
    },

    async cleanup(): Promise<void> {
      if (users.length > 0) {
        await owner.query(
          'update "user" set last_school_id = null where id = any ($1)',
          [users],
        )
      }
      // The people log goes first, with app.purge on, as the closed school purge does (spec 0010).
      await purgeMemberEvents(owner, schools, users)
      if (schools.length > 0) {
        // Case tables go first: every foreign key is RESTRICT (spec 0003's purge order).
        for (const table of caseTables) {
          await owner.query(`delete from ${table} where school_id = any ($1)`, [
            schools,
          ])
        }
        await owner.query('delete from member where school_id = any ($1)', [
          schools,
        ])
      }
      if (users.length > 0) {
        await owner.query('delete from member where user_id = any ($1)', [
          users,
        ])
        await owner.query('delete from system_admin where user_id = any ($1)', [
          users,
        ])
        await owner.query('delete from "user" where id = any ($1)', [users])
      }
      if (schools.length > 0) {
        await owner.query('delete from school where id = any ($1)', [schools])
      }
    },
  }
}

export type Fixture = ReturnType<typeof createFixture>

// `member_event` refuses every DELETE but the owner's with app.purge on (spec 0010, AC-15).
export async function purgeMemberEvents(
  owner: pg.Pool,
  schools: readonly string[],
  users: readonly string[],
): Promise<void> {
  if (schools.length === 0 && users.length === 0) return
  const client = await owner.connect()
  try {
    await client.query('begin')
    await client.query("select set_config('app.purge', 'on', true)")
    await client.query(
      `delete from member_event e where e.school_id = any ($1)
         or exists (select 1 from member m where m.user_id = any ($2)
           and m.school_id = e.school_id and m.id in (e.member_id, e.actor_member_id))`,
      [schools, users],
    )
    await client.query(
      `delete from class_authorisation_check c where c.school_id = any ($1)
         or exists (select 1 from member m where m.user_id = any ($2)
           and m.school_id = c.school_id and m.id = c.confirmed_by_member_id)
         or exists (select 1 from class_authorisation a join member m
           on m.school_id = a.school_id and m.id = a.member_id
           where m.user_id = any ($2) and a.school_id = c.school_id and a.id = c.authorisation_id)`,
      [schools, users],
    )
    // The annual plan's history, before its lines and members (spec 0025, AC-19).
    await client.query(
      'delete from plan_event e where e.school_id = any ($1)',
      [schools],
    )
    // The school log's reads, before member (spec 0016).
    await client.query(
      `delete from audit_event e where e.school_id = any ($1)
         or exists (select 1 from member m where m.user_id = any ($2)
           and m.school_id = e.school_id and m.id in (e.actor_member_id, e.subject_member_id))`,
      [schools, users],
    )
    // The change notice (spec 0038): entries before their letters, both after audit_event.
    for (const table of ['change_notice_entry', 'change_notice']) {
      await client.query(
        `delete from ${table} e where e.school_id = any ($1)
           or exists (select 1 from member m where m.user_id = any ($2)
             and m.school_id = e.school_id and m.id = e.actor_member_id)`,
        [schools, users],
      )
    }
    await client.query(
      `delete from school_event e where e.school_id = any ($1)
         or exists (select 1 from member m where m.user_id = any ($2)
           and m.school_id = e.school_id and m.id = e.actor_member_id)`,
      [schools, users],
    )
    await client.query('commit')
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

// The SQLSTATE of a failed query, looking through Drizzle's wrapper.
export async function sqlState(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    for (let e: unknown = error; e; e = (e as { cause?: unknown }).cause) {
      if (e instanceof pg.DatabaseError) return e.code ?? 'unknown'
    }
    throw error
  }
  throw new Error('expected the query to fail')
}
