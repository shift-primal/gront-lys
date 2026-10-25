import { randomBytes, randomUUID } from 'node:crypto'
import { periodStart } from '@gront-lys/core/people'
import { createDirectPool } from '@gront-lys/db'
import { hashPassword, symmetricEncrypt } from 'better-auth/crypto'

// Rows the e2e run needs, written straight to the database on the owner connection
// (DATABASE_URL_UNPOOLED, the same branch the dev server uses) and removed again after.
export type E2eAccount = {
  readonly userId: string
  readonly email: string
  readonly password: string
}

export type E2eSchool = {
  readonly id: string
  readonly slug: string
  readonly name: string
}

type SchoolStatus = 'active' | 'suspended' | 'closed'

// The authenticator key of each account given two factor here, so signing in can pass the code
// step as a person with the app would (spec 0014). Per worker process, like the rows.
const totpKeys = new Map<string, string>()

export function totpKeyOf(userId: string): string | undefined {
  return totpKeys.get(userId)
}

const caseTables = [
  // The annual plan before cases and members (spec 0025, AC-19); its history goes with the logs.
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
  'class_authorisation',
  // The teacher card (spec 0013), and the approval period and etterutdanning (spec 0023).
  'teacher_approval_period',
  'teacher_continuing_education',
  'teacher_competence',
  'teacher_profile',
  // Invite links before members (spec 0008's purge order).
  'member_invite',
] as const
type Role = 'faglig_leder' | 'deputy_lead' | 'teacher' | 'office'

export function e2eData() {
  const url = process.env.DATABASE_URL_UNPOOLED
  if (!url) throw new Error('e2e needs DATABASE_URL_UNPOOLED')
  const pool = createDirectPool(url, { max: 2 })
  const run = randomUUID().slice(0, 8)
  const schools: string[] = []
  const users: string[] = []
  let n = 0

  async function one<T>(text: string, values: unknown[]): Promise<T> {
    const { rows } = await pool.query(text, values)
    return rows[0] as T
  }

  // Two factor on, as if set up through /konto/to-trinn: the key and ten recovery codes stored
  // encrypted with the Better Auth secret, as the plugin stores them.
  async function enrollTwoFactor(userId: string): Promise<void> {
    if (totpKeys.has(userId)) return
    const secret = process.env.BETTER_AUTH_SECRET
    if (!secret) throw new Error('e2e needs BETTER_AUTH_SECRET')
    const key = randomBytes(16).toString('hex')
    const codes = Array.from(
      { length: 10 },
      () => `${randomUUID().slice(0, 5)}-${randomUUID().slice(0, 5)}`,
    )
    await pool.query(
      `insert into two_factor (user_id, secret, backup_codes, verified)
       values ($1, $2, $3, true)`,
      [
        userId,
        await symmetricEncrypt({ key: secret, data: key }),
        await symmetricEncrypt({ key: secret, data: JSON.stringify(codes) }),
      ],
    )
    await pool.query(
      'update "user" set two_factor_enabled = true where id = $1',
      [userId],
    )
    totpKeys.set(userId, key)
  }

  return {
    async school(status: SchoolStatus = 'active'): Promise<E2eSchool> {
      const slug = `e2e-${run}-${++n}`
      const name = `E2E skole ${run} ${n}`
      const row = await one<{ id: string }>(
        `insert into school (slug, display_name, org_number, status, closed_at,
           dpa_signed_on, dpa_version, dpa_signed_by)
         values ($1, $2, '910000004', $3, case when $3 = 'closed' then now() end,
           date '2026-09-01', 'e2e', 'E2E Testesen')
         returning id`,
        [slug, name, status],
      )
      schools.push(row.id)
      return { id: row.id, slug, name }
    },

    async account(
      password = `e2e-passord-${randomUUID()}`,
    ): Promise<E2eAccount> {
      const email = `e2e-${run}-${++n}@example.no`
      const row = await one<{ id: string }>(
        `insert into "user" (name, email, email_verified) values ('E2E', $1, true) returning id`,
        [email],
      )
      users.push(row.id)
      await pool.query(
        `insert into auth_credential (user_id, account_id, provider_id, password)
         values ($1, $2, 'credential', $3)`,
        [row.id, row.id, await hashPassword(password)],
      )
      return { userId: row.id, email, password }
    },

    async member(input: {
      readonly schoolId: string
      readonly userId: string
      readonly role?: Role
      readonly givenName?: string
      readonly familyName?: string
      // An active faglig leder gets two factor, as spec 0014 AC-4 requires; false leaves it
      // off, for the setup's own test.
      readonly twoFactor?: boolean
    }): Promise<string> {
      const row = await one<{ id: string }>(
        `insert into member (school_id, user_id, given_name, family_name, role, status)
         values ($1, $2, $3, $4, $5, 'active') returning id`,
        [
          input.schoolId,
          input.userId,
          input.givenName ?? 'E2E',
          input.familyName ?? 'Testesen',
          input.role ?? 'faglig_leder',
        ],
      )
      if (
        input.twoFactor ??
        (input.role ?? 'faglig_leder') === 'faglig_leder'
      ) {
        await enrollTwoFactor(input.userId)
      }
      return row.id
    },

    // A school or account the app made during the test, removed with the rest.
    adoptSchool(id: string): void {
      schools.push(id)
    },

    async adoptUserByEmail(email: string): Promise<void> {
      const { rows } = await pool.query<{ id: string }>(
        'select id from "user" where email = $1',
        [email],
      )
      for (const row of rows) users.push(row.id)
    },

    // Whether accepting an emailed invite proved the address (spec 0009, AC-15).
    async emailVerified(email: string): Promise<boolean | undefined> {
      const { rows } = await pool.query<{ verified: boolean }>(
        'select email_verified as verified from "user" where email = $1',
        [email],
      )
      return rows[0]?.verified
    },

    // A global marker on the account (spec 0008); only the owner writes it.
    async systemAdmin(userId: string): Promise<void> {
      await pool.query('insert into system_admin (user_id) values ($1)', [
        userId,
      ])
      await enrollTwoFactor(userId)
    },

    // Sets when the account's sessions were last confirmed (spec 0014, AC-7): `minutesAgo` 0
    // keeps a worker's long lived session fresh for a step up action, 11 makes it stale.
    async confirmSessions(userId: string, minutesAgo = 0): Promise<void> {
      await pool.query(
        `update session set confirmed_at = now() - make_interval(mins => $2)
         where user_id = $1`,
        [userId, minutesAgo],
      )
    },

    // A class the school offers from the start of the year (spec 0011), for deputy areas.
    async offerClass(schoolId: string, code: string): Promise<void> {
      await pool.query(
        `insert into class_offered (school_id, class_code, offered_from)
         values ($1, $2, date_trunc('year', now())::date)`,
        [schoolId, code],
      )
    },

    // The change notice's starting point as the school stands now (spec 0038, AC-2), so a test
    // about something else sees no reminder and no lines.
    async startChangeNotice(schoolId: string, actorId: string): Promise<void> {
      await pool.query(
        `insert into change_notice (school_id, actor_member_id, kind, state, lines)
         select s.id, $2, 'baseline', jsonb_strip_nulls(jsonb_build_object(
             'v', 1,
             'legalName', s.legal_name,
             'orgNumber', s.org_number,
             'placeOfBusiness', case when s.visit_street is not null then jsonb_build_object(
               'street', s.visit_street, 'postcode', s.visit_postcode, 'city', s.visit_city) end,
             'classes', coalesce((select jsonb_agg(c.class_code) from class_offered c
               where c.school_id = s.id and c.removed_on is null), '[]'),
             'leaderMemberId', (select m.id from member m where m.school_id = s.id
               and m.role = 'faglig_leder' and m.status = 'active' limit 1),
             'areaHolders', coalesce((select jsonb_object_agg(a.area, a.member_id)
               from deputy_area_assignment a where a.school_id = s.id and a.ended_on is null), '{}'),
             'staff', coalesce((select jsonb_agg(m.id) from member m
               left join teacher_profile p on p.member_id = m.id
               where m.school_id = s.id
                 and m.role in ('faglig_leder', 'deputy_lead', 'teacher')
                 and m.status in ('no_login', 'invited', 'active')
                 and p.employment_status is distinct from 'left'), '[]'))),
           '{"v":1,"lines":[]}'
         from school s where s.id = $1`,
        [schoolId, actorId],
      )
    },

    // A class authorisation checked once, valid until `validUntil` (spec 0015), for the
    // readiness board (spec 0022).
    async authorisation(input: {
      readonly schoolId: string
      readonly memberId: string
      readonly code: string
      readonly validUntil: string
    }): Promise<string> {
      const row = await one<{ id: string }>(
        `insert into class_authorisation (school_id, member_id, class_code)
         values ($1, $2, $3) returning id`,
        [input.schoolId, input.memberId, input.code],
      )
      await pool.query(
        `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
           valid_until, confirmed_by_member_id, confirmed_at)
         values ($1, $2, 'svv', date '2020-01-01', $3, $4, now())`,
        [input.schoolId, row.id, input.validUntil, input.memberId],
      )
      return row.id
    },

    // The faglig leder course on a member's card (spec 0013).
    async leaderCourse(schoolId: string, memberId: string): Promise<void> {
      await pool.query(
        `insert into teacher_competence (school_id, member_id, kind, valid_from)
         values ($1, $2, 'faglig_leder_training', date '2020-01-01')`,
        [schoolId, memberId],
      )
    },

    // Older "Åpnet skolen" entries in the school log (spec 0016), one a day back from the Oslo
    // day `from` at 10:00, so the log has more than a page. Keep them inside the year reads are
    // shown.
    async auditEntries(input: {
      readonly schoolId: string
      readonly memberId: string
      readonly count: number
      readonly from: string
    }): Promise<void> {
      await pool.query(
        `insert into audit_event (school_id, actor_member_id, kind, session_id, created_at)
         select $1, $2, 'school_opened', gen_random_uuid(),
           ($4::date + time '10:00') at time zone 'Europe/Oslo' - make_interval(days => g)
         from generate_series(0, $3 - 1) g`,
        [input.schoolId, input.memberId, input.count, input.from],
      )
    },

    // The approval period on a member's card (spec 0023), ending 31 December `years` from now,
    // or on `endsOn`, and starting where the form would prefill it.
    async approvalPeriod(
      schoolId: string,
      memberId: string,
      years = 3,
      endsOn?: string,
    ): Promise<void> {
      const end = endsOn ?? `${new Date().getUTCFullYear() + years}-12-31`
      await pool.query(
        `insert into teacher_approval_period (school_id, member_id, period_starts_on, period_ends_on)
         values ($1, $2, $3, $4)`,
        [schoolId, memberId, periodStart(end), end],
      )
    },

    // A follow up sent to control (spec 0019, AC-6), as "Send til kontroll" leaves it: the
    // member on it as `controller` and the case at `for_control`.
    async followUpInControl(input: {
      readonly schoolId: string
      readonly number: number
      readonly controllerMemberId: string
    }): Promise<void> {
      const row = await one<{ id: string }>(
        `update case_file set step = 'for_control', stage = 'in_progress'
         where school_id = $1 and type = 'follow_up' and number = $2 returning id`,
        [input.schoolId, input.number],
      )
      await pool.query(
        `insert into case_person (school_id, case_id, member_id, role)
         values ($1, $2, $3, 'controller')`,
        [input.schoolId, row.id, input.controllerMemberId],
      )
    },

    // A follow up as the list reads it (spec 0019, AC-12): the spine, its reporter, and any
    // affected teacher or controller, at any step and with any due date, a past one included,
    // which "Nytt tiltak" refuses. For list tests only: it writes no timeline, so its case page
    // has no history. Numbers follow the school's counter, so the app can create more after.
    async followUp(input: {
      readonly schoolId: string
      readonly title: string
      readonly reporterMemberId: string
      readonly ownerMemberId: string
      readonly dueOn: string
      readonly step?:
        | 'open'
        | 'in_progress'
        | 'for_control'
        | 'closed'
        | 'cancelled'
      readonly severity?: 'low' | 'medium' | 'high' | 'critical'
      readonly category?: string
      readonly affectedMemberId?: string
      readonly controllerMemberId?: string
    }): Promise<string> {
      const stages = {
        open: 'new',
        in_progress: 'in_progress',
        for_control: 'in_progress',
        closed: 'closed',
        cancelled: 'cancelled',
      } as const
      const step = input.step ?? 'open'
      const counter = await one<{ n: number }>(
        `insert into case_counter (school_id, type, last_number) values ($1, 'follow_up', 1)
         on conflict (school_id, type) do update set last_number = case_counter.last_number + 1
         returning last_number as n`,
        [input.schoolId],
      )
      const row = await one<{ id: string }>(
        `insert into case_file (school_id, type, number, title, stage, step, severity,
           owner_member_id, closed_at, audience, category, due_on)
         values ($1, 'follow_up', $2, $3, $4, $5, $6, $7,
           case when $4 in ('closed', 'cancelled') then now() end, 'standard', $8, $9)
         returning id`,
        [
          input.schoolId,
          counter.n,
          input.title,
          stages[step],
          step,
          input.severity ?? null,
          input.ownerMemberId,
          input.category ?? null,
          input.dueOn,
        ],
      )
      const person = (memberId: string, role: string) =>
        pool.query(
          `insert into case_person (school_id, case_id, member_id, role) values ($1, $2, $3, $4)`,
          [input.schoolId, row.id, memberId, role],
        )
      await person(input.reporterMemberId, 'reporter')
      if (input.affectedMemberId) {
        await person(input.affectedMemberId, 'affected')
      }
      if (input.controllerMemberId) {
        await person(input.controllerMemberId, 'controller')
      }
      return `TIL-${counter.n}`
    },

    // A planned meeting as "Møter" reads it (spec 0020, AC-14): the spine and its owner, with no
    // agenda, time or participants. For list tests only, like `followUp`.
    async meeting(input: {
      readonly schoolId: string
      readonly title: string
      readonly ownerMemberId: string
      readonly dueOn: string
      readonly category: string
    }): Promise<string> {
      const counter = await one<{ n: number }>(
        `insert into case_counter (school_id, type, last_number) values ($1, 'meeting', 1)
         on conflict (school_id, type) do update set last_number = case_counter.last_number + 1
         returning last_number as n`,
        [input.schoolId],
      )
      await pool.query(
        `insert into case_file (school_id, type, number, title, stage, step,
           owner_member_id, audience, category, due_on)
         values ($1, 'meeting', $2, $3, 'new', 'planned', $4, 'standard', $5, $6)`,
        [
          input.schoolId,
          counter.n,
          input.title,
          input.ownerMemberId,
          input.category,
          input.dueOn,
        ],
      )
      return `MØT-${counter.n}`
    },

    // An annual plan for the year, made once, and a line for the member over the whole year
    // (spec 0025), so "Tell for årsplanen" has a line to offer (spec 0026, AC-7).
    async planLine(input: {
      readonly schoolId: string
      readonly year: number
      readonly memberId: string
      readonly topic: string
      // The line runs to 31 December and the plan locks on 15 January unless these say otherwise.
      readonly periodEnd?: string
      readonly lockOn?: string
    }): Promise<string> {
      const plan = await one<{ id: string }>(
        `insert into annual_plan (school_id, year, lock_on) values ($1, $2, $3)
         on conflict (school_id, year) do update set year = excluded.year
         returning id`,
        [input.schoolId, input.year, input.lockOn ?? `${input.year}-01-15`],
      )
      const line = await one<{ id: string }>(
        `insert into plan_line (school_id, plan_id, member_id, kind, topic, period_start, period_end, purpose, source, added_on)
         values ($1, $2, $3, 'guidance', $4, $5, $6, 'routine', 'by_hand', $5)
         returning id`,
        [
          input.schoolId,
          plan.id,
          input.memberId,
          input.topic,
          `${input.year}-01-01`,
          input.periodEnd ?? `${input.year}-12-31`,
        ],
      )
      return line.id
    },

    // A conversation recorded on the line by the member, so the line's teacher has it to confirm
    // (spec 0025, AC-10).
    async planExecution(input: {
      readonly schoolId: string
      readonly lineId: string
      readonly doneOn: string
      readonly performedBy: string
      readonly note: string
    }): Promise<void> {
      await pool.query(
        `insert into plan_execution (school_id, line_id, done_on, method, note, performed_by_member_id)
         values ($1, $2, $3, 'conversation', $4, $5)`,
        [
          input.schoolId,
          input.lineId,
          input.doneOn,
          input.note,
          input.performedBy,
        ],
      )
    },

    async sessionCount(userId: string): Promise<number> {
      const row = await one<{ n: number }>(
        'select count(*)::int as n from session where user_id = $1',
        [userId],
      )
      return row.n
    },

    async cleanup(): Promise<void> {
      // The people log first, with app.purge on, as the closed school purge does (spec 0010).
      const client = await pool.connect()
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
          `delete from school_event e where e.school_id = any ($1)
             or exists (select 1 from member m where m.user_id = any ($2)
               and m.school_id = e.school_id and m.id = e.actor_member_id)`,
          [schools, users],
        )
        // The school log's reads, before member (spec 0016).
        await client.query(
          `delete from audit_event e where e.school_id = any ($1)
             or exists (select 1 from member m where m.user_id = any ($2)
               and m.school_id = e.school_id and m.id in (e.actor_member_id, e.subject_member_id))`,
          [schools, users],
        )
        // The change notice is append only too (spec 0038): entries before their letters.
        for (const table of ['change_notice_entry', 'change_notice']) {
          await client.query(
            `delete from ${table} where school_id = any ($1)`,
            [schools],
          )
        }
        // The annual plan's history is append only too (spec 0025).
        await client.query(
          'delete from plan_event where school_id = any ($1)',
          [schools],
        )
        // Class authorisation checks are append only too (spec 0015).
        await client.query(
          'delete from class_authorisation_check where school_id = any ($1)',
          [schools],
        )
        await client.query(
          'delete from class_offered where school_id = any ($1)',
          [schools],
        )
        await client.query('commit')
      } finally {
        client.release()
      }
      // Case rows first: every case foreign key is RESTRICT (spec 0003's purge order).
      if (schools.length > 0) {
        for (const table of caseTables) {
          await pool.query(`delete from ${table} where school_id = any ($1)`, [
            schools,
          ])
        }
      }
      if (schools.length > 0) {
        // An account from another fixture may have opened one of these schools last.
        await pool.query(
          'update "user" set last_school_id = null where last_school_id = any ($1)',
          [schools],
        )
        // Members before accounts: a member a test invited points at its leader. A page the test
        // left loading can still record a read (spec 0016), so the school log's reads go again in
        // the same transaction, with new ones held off until the members are gone.
        const members = await pool.connect()
        try {
          await members.query('begin')
          await members.query("select set_config('app.purge', 'on', true)")
          await members.query(
            'lock table audit_event in share row exclusive mode',
          )
          await members.query(
            'delete from audit_event where school_id = any ($1)',
            [schools],
          )
          await members.query('delete from member where school_id = any ($1)', [
            schools,
          ])
          await members.query('commit')
        } catch (error) {
          await members.query('rollback')
          throw error
        } finally {
          members.release()
        }
      }
      if (users.length > 0) {
        await pool.query(
          'update "user" set last_school_id = null where id = any ($1)',
          [users],
        )
        await pool.query('delete from member where user_id = any ($1)', [users])
        await pool.query('delete from system_admin where user_id = any ($1)', [
          users,
        ])
        await pool.query('delete from "user" where id = any ($1)', [users])
      }
      if (schools.length > 0) {
        await pool.query('delete from school where id = any ($1)', [schools])
      }
      await pool.end()
    },
  }
}

export type E2eData = ReturnType<typeof e2eData>
