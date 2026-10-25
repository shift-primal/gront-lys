import { osloDay } from '@gront-lys/core/oslo'
import {
  isPastRetention,
  type MemberRole,
  type MemberStatus,
  memberTransition,
} from '@gront-lys/core/tenancy'
import type pg from 'pg'

// The nightly retention of spec 0024, on the owner connection (it bypasses RLS and reaches a
// closed school, which no other role may write). Core decides who is due; this only writes.

// Every school owned table, children first, as the closed school purge deletes them (AC-7). Every
// foreign key is RESTRICT, and `tests/retention.int.test.ts` fails when a table with a
// `school_id` is missing here. `email_delivery` goes with the school (ON DELETE CASCADE);
// `platform_event` holds ids only and stays.
export const purgeOrder = [
  // The append only logs, which the owner deletes only with app.purge on.
  'class_authorisation_check',
  'member_event',
  'school_event',
  // The school log's reads (spec 0016).
  'audit_event',
  // The change notice (spec 0038): entries, then the letters a printout may name.
  'change_notice_entry',
  'change_notice',
  // The annual plan (spec 0025, AC-19): its history first, then the record, the lines and the
  // plan, all before the cases (a hospitering) and the members they point to.
  'plan_event',
  'plan_execution',
  'plan_line',
  'annual_plan',
  'case_link',
  'case_person',
  'case_section',
  'case_event',
  'case_file',
  'case_counter',
  'deputy_area_assignment',
  'class_authorisation',
  'teacher_approval_period',
  'teacher_continuing_education',
  'teacher_competence',
  'teacher_profile',
  'class_offered',
  'member_invite',
  'member',
] as const

// A leaver's own teacher card goes with their name (AC-6): contact, competences and the
// approval period are about the person, not the school's record of guidance and control.
// A withdrawn invite keeps its email (spec 0010), so it goes too.
const cardTables = [
  'member_invite',
  'teacher_approval_period',
  'teacher_continuing_education',
  'teacher_competence',
  'teacher_profile',
] as const

type MemberRow = {
  readonly id: string
  readonly role: MemberRole
  readonly status: MemberStatus
  readonly user_id: string | null
  readonly invited_by_member_id: string | null
  readonly deactivated_at: Date | null
  readonly anonymised_at: Date | null
}

// Nothing before 1 January five years before now's Oslo year can be due (Oslo is UTC+1 in
// January), so the queries lock and read only those; core still decides each row.
function retentionCutoff(now: Date): Date {
  const year = Number(osloDay(now).slice(0, 4))
  return new Date(`${year - 5}-01-01T00:00:00+01:00`)
}

async function inTransaction<T>(
  owner: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await owner.connect()
  try {
    await client.query('begin')
    const result = await work(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

// Pseudonymises every deactivated member whose retention is over, in any school, open or closed
// (AC-5, AC-6): names and login go, `anonymised_at` is `now`, and their teacher card rows are
// deleted. Returns how many were due; with `apply` false nothing is written.
export async function anonymiseLeavers(
  owner: pg.Pool,
  input: { readonly now: Date; readonly apply: boolean },
): Promise<number> {
  return inTransaction(owner, async (client) => {
    // Locked, so a reactivation racing this run waits and then finds the row anonymised.
    const { rows } = await client.query<MemberRow>(
      `select id, role, status, user_id, invited_by_member_id, deactivated_at, anonymised_at
         from member
        where status = 'deactivated' and anonymised_at is null and deactivated_at < $1
        for update`,
      [retentionCutoff(input.now)],
    )
    const due = rows.filter(
      (row) =>
        memberTransition(
          {
            id: row.id,
            role: row.role,
            status: row.status,
            userId: row.user_id ?? undefined,
            invitedByMemberId: row.invited_by_member_id ?? undefined,
            deactivatedAt: row.deactivated_at ?? undefined,
            anonymisedAt: row.anonymised_at ?? undefined,
          },
          { kind: 'anonymise' },
          {
            now: input.now,
            activeFagligLeders: 0,
            activeLeaderId: undefined,
            pendingLeaderInviteId: undefined,
          },
        ).ok,
    )
    if (!input.apply || due.length === 0) return due.length
    const ids = due.map((row) => row.id)
    for (const table of cardTables) {
      await client.query(`delete from ${table} where member_id = any ($1)`, [
        ids,
      ])
    }
    await client.query(
      `update member
          set user_id = null, given_name = null, family_name = null, anonymised_at = $2
        where id = any ($1)`,
      [ids, input.now],
    )
    return due.length
  })
}

export type PurgeResult = {
  // The schools deleted, or with `apply` false the schools due.
  readonly purged: readonly string[]
  // Schools whose purge threw, with the SQLSTATE only (a pg error's detail can hold a row);
  // each rolled back on its own, and the rest still ran.
  readonly failed: readonly { readonly id: string; readonly code: string }[]
}

// Deletes every closed school whose retention is over, one transaction each (AC-7).
export async function purgeClosedSchools(
  owner: pg.Pool,
  input: { readonly now: Date; readonly apply: boolean },
): Promise<PurgeResult> {
  const { rows } = await owner.query<{ id: string; closed_at: Date }>(
    `select id, closed_at from school
      where status = 'closed' and closed_at is not null and closed_at < $1`,
    [retentionCutoff(input.now)],
  )
  const due = rows
    .filter((row) => isPastRetention(row.closed_at, input.now))
    .map((row) => row.id)
  if (!input.apply) return { purged: due, failed: [] }
  const purged: string[] = []
  const failed: { id: string; code: string }[] = []
  for (const id of due) {
    try {
      if (await purgeSchool(owner, id, input.now)) purged.push(id)
    } catch (error) {
      const code = (error as { code?: unknown }).code
      failed.push({ id, code: typeof code === 'string' ? code : 'unknown' })
    }
  }
  return { purged, failed }
}

async function purgeSchool(
  owner: pg.Pool,
  schoolId: string,
  now: Date,
): Promise<boolean> {
  return inTransaction(owner, async (client) => {
    // Checked again under the row lock: a closed school never reopens, but this costs nothing.
    const { rows } = await client.query<{ status: string; closed_at: Date }>(
      'select status, closed_at from school where id = $1 for update',
      [schoolId],
    )
    const school = rows[0]
    if (
      school?.status !== 'closed' ||
      !isPastRetention(school.closed_at, now)
    ) {
      return false
    }
    await client.query("select set_config('app.purge', 'on', true)")
    // Landing's "last school" points here for someone; the account itself is not the school's.
    await client.query(
      'update "user" set last_school_id = null where last_school_id = $1',
      [schoolId],
    )
    for (const table of purgeOrder) {
      await client.query(`delete from ${table} where school_id = $1`, [
        schoolId,
      ])
    }
    await client.query('delete from school where id = $1', [schoolId])
    return true
  })
}
