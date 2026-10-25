import { createHash, randomUUID } from 'node:crypto'
import { timelineActor } from '@gront-lys/core/access'
import {
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CaseState,
  changeFields,
  deviationReport,
  moveWithNote,
  saveSection,
} from '@gront-lys/core/cases'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import { periodStart } from '@gront-lys/core/people'
import type { Result } from '@gront-lys/core/result'
import { hashPassword, symmetricEncrypt } from 'better-auth/crypto'
import type pg from 'pg'
import { type CaseActionInput, createCaseRecord, updateCase } from '../cases.ts'
import { createDirectPool, createPooledDb, type Db } from '../client.ts'
import { activeLeaderId } from '../people.ts'
import { accessActor, withSchool } from '../tenancy.ts'
import { at, type DemoDay, demoCalendar, resolveDay } from './demo-calendar.ts'
import {
  type DemoCase,
  demoAccounts,
  demoAuthorisations,
  demoCards,
  demoCases,
  demoClasses,
  demoDeputyAreas,
  demoMembers,
  demoSchools,
  needsTwoFactor,
} from './demo-data.ts'
import { demoTotpKey } from './demo-key.ts'
import { writeStory } from './seed-story.ts'

export type SeedInput = {
  // The owner connection writes everything but the cases (RLS bypassed, so every query names
  // its school); the app connection writes the cases through the app's own code and RLS.
  readonly ownerUrl: string
  readonly appUrl: string
  readonly demoPassword: string
  readonly authSecret: string
  readonly now: Date
}

export type SeedSummary = {
  // Rows added this run, per kind; all zero on a database already seeded.
  readonly added: Readonly<Record<string, number>>
  readonly totpKey: string
}

export const demoSlugs = demoSchools.map((s) => s.slug)

// A demo case's fixed id, so a second run finds the case it made (spec 0017, AC-2).
export function demoCaseId(key: string): string {
  const hex = createHash('sha256')
    .update(`gront-lys demo case:${key}`)
    .digest('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}

// Spec 0017: fills in whatever of the demo is missing and resets the demo passwords. Refuses a
// database holding a school it did not make, before writing anything (spec 0012, AC-17).
export async function seedDemo(
  input: SeedInput,
): Promise<Result<SeedSummary, 'foreign_schools'>> {
  const pool = createDirectPool(input.ownerUrl, { max: 1 })
  const client = await pool.connect()
  const added: Record<string, number> = {}
  const count = (kind: string, n: number) => {
    added[kind] = (added[kind] ?? 0) + n
  }
  const totpKey = demoTotpKey(input.demoPassword)
  try {
    const { rows } = await client.query<{ others: boolean }>(
      'select exists (select 1 from school where slug <> all ($1)) as others',
      [demoSlugs],
    )
    // Before any write: the demo password never lands on a database that holds real schools.
    if (rows[0]?.others) return { ok: false, error: 'foreign_schools' }
    await client.query('begin')
    try {
      await fillIn(client, input, totpKey, count)
      await client.query('commit')
    } catch (error) {
      await client.query('rollback')
      throw error
    }
    const app = createPooledDb(input.appUrl, { max: 1 })
    try {
      for (const demo of demoCases) {
        const users = await caseUsers(client, demo)
        if (await writeCase(app.db, users, demo, input.now)) count('cases', 1)
      }
      const story = await writeStory(app.db, client, {
        now: input.now,
        caseId: demoCaseId,
      })
      count('cases', story.cases)
      count('plans', story.plans)
    } finally {
      await app.pool.end()
    }
  } finally {
    client.release()
    await pool.end()
  }
  return { ok: true, value: { added, totpKey } }
}

type Count = (kind: string, n: number) => void

async function fillIn(
  client: pg.PoolClient,
  input: SeedInput,
  totpKey: string,
  count: Count,
): Promise<void> {
  const today = osloDay(input.now)
  const day = (offset: number) => addDays(today, offset)
  const cal = demoCalendar(today)
  const storyDay = (d: number | DemoDay) =>
    typeof d === 'number' ? day(d) : resolveDay(d, cal)
  const write = async (kind: string, text: string, values: unknown[]) => {
    const { rowCount } = await client.query(text, values)
    count(kind, rowCount ?? 0)
  }
  const one = async (text: string, values: unknown[]): Promise<string> => {
    const { rows } = await client.query<{ id: string }>(text, values)
    const row = rows[0]
    if (!row) throw new Error('seed lookup found no row')
    return row.id
  }

  const schoolIds = new Map<string, string>()
  for (const s of demoSchools) {
    await write(
      'schools',
      `insert into school (slug, display_name, org_number, status, closed_at,
         dpa_signed_on, dpa_version, dpa_signed_by)
       values ($1, $2, $3, $4, case when $4 = 'closed' then $5::timestamptz end,
         date '2026-09-01', 'demo', 'Demo Bruker')
       on conflict (slug) do nothing`,
      [s.slug, s.name, s.orgNumber, s.status, input.now],
    )
    schoolIds.set(
      s.slug,
      await one('select id from school where slug = $1', [s.slug]),
    )
    const info = s.info
    if (!info) continue
    // Only blanks are filled, so what you change while you demo stays. An address is all three
    // or none (spec 0011, AC-5), so a blank street means a blank address.
    await write(
      'school information',
      `update school set
         legal_name = coalesce(legal_name, $2),
         approval_reference = coalesce(approval_reference, $3),
         visit_street = coalesce(visit_street, $4),
         visit_postcode = coalesce(visit_postcode, $5),
         visit_city = coalesce(visit_city, $6),
         postal_street = coalesce(postal_street, $7),
         postal_postcode = coalesce(postal_postcode, $8),
         postal_city = coalesce(postal_city, $9),
         contact_name = coalesce(contact_name, $10),
         contact_phone = coalesce(contact_phone, $11),
         contact_email = coalesce(contact_email, $12)
       where slug = $1 and status <> 'closed' and (legal_name is null
         or approval_reference is null or visit_street is null or postal_street is null
         or contact_name is null or contact_phone is null or contact_email is null)`,
      [
        s.slug,
        info.legalName,
        info.approvalReference,
        info.visit.street,
        info.visit.postcode,
        info.visit.city,
        info.postal.street,
        info.postal.postcode,
        info.postal.city,
        info.contactName,
        info.contactPhone,
        info.contactEmail,
      ],
    )
  }
  const schoolId = (slug: string) => {
    const id = schoolIds.get(slug)
    if (!id) throw new Error(`demo data names an unknown school ${slug}`)
    return id
  }

  const userIds = new Map<string, string>()
  for (const a of demoAccounts) {
    await write(
      'accounts',
      `insert into "user" (name, email, email_verified) values ($1, $2, true)
       on conflict do nothing`,
      [a.name, a.email],
    )
    const id = await one(
      'select id from "user" where lower(email) = lower($1)',
      [a.email],
    )
    userIds.set(a.email, id)
    if (a.systemAdmin) {
      await write(
        'system admins',
        `insert into system_admin (user_id, note) values ($1, 'demo')
         on conflict do nothing`,
        [id],
      )
    }
  }
  const userId = (email: string) => {
    const id = userIds.get(email)
    if (!id) throw new Error(`demo data names an unknown account ${email}`)
    return id
  }

  const memberIds = new Map<string, string>()
  const memberKey = (school: string, person: string) => `${school} ${person}`
  for (const member of demoMembers) {
    const sid = schoolId(member.school)
    const uid = member.email ? userId(member.email) : null
    const find = async () => {
      const { rows } = await client.query<{ id: string }>(
        uid
          ? 'select id from member where school_id = $1 and user_id = $2'
          : `select id from member where school_id = $1 and user_id is null
               and given_name = $2 and family_name = $3`,
        uid ? [sid, uid] : [sid, member.givenName, member.familyName],
      )
      return rows[0]?.id
    }
    let id = await find()
    if (!id) {
      const invitedBy = member.invitedBy
        ? memberIds.get(memberKey(member.school, member.invitedBy))
        : undefined
      id = await one(
        `insert into member (school_id, user_id, given_name, family_name, role, status,
           invited_by_member_id, deactivated_at)
         values ($1, $2, $3, $4, $5, $6, $7, case when $6 = 'deactivated' then $8::timestamptz end)
         returning id`,
        [
          sid,
          uid,
          member.givenName,
          member.familyName,
          member.role,
          member.status,
          invitedBy ?? null,
          input.now,
        ],
      )
      count('members', 1)
    }
    memberIds.set(
      memberKey(
        member.school,
        member.email ?? `${member.givenName} ${member.familyName}`,
      ),
      id,
    )
  }

  for (const k of demoClasses) {
    await write(
      'classes',
      `insert into class_offered (school_id, class_code, offered_from, tea_confirmed_on)
       select $1, $2, $3, $4
       where not exists (select 1 from class_offered where school_id = $1 and class_code = $2)`,
      [
        schoolId(k.school),
        k.classCode,
        day(k.offeredFromDays),
        k.teaConfirmedDays === undefined ? null : day(k.teaConfirmedDays),
      ],
    )
  }

  for (const card of demoCards) {
    const sid = schoolId(card.school)
    const mid = memberIds.get(memberKey(card.school, card.person))
    if (!mid)
      throw new Error(`demo card names an unknown member ${card.person}`)
    await write(
      'teacher cards',
      `insert into teacher_profile (school_id, member_id, mobile, employment_status,
         employed_from, employed_to, teaches_tgk, teaches_tim, teaches_first_aid)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (school_id, member_id) do nothing`,
      [
        sid,
        mid,
        card.mobile ?? null,
        card.employmentStatus,
        storyDay(card.employedFrom),
        card.employedTo ? storyDay(card.employedTo) : null,
        card.teachesTgk ?? false,
        card.teachesTim ?? false,
        card.teachesFirstAid ?? false,
      ],
    )
    if (card.periodEndsYears !== undefined) {
      const end = `${Number(today.slice(0, 4)) + card.periodEndsYears}-12-31`
      await write(
        'approval periods',
        `insert into teacher_approval_period (school_id, member_id, period_starts_on, period_ends_on)
         values ($1, $2, $3, $4) on conflict (school_id, member_id) do nothing`,
        [sid, mid, periodStart(end), end],
      )
    }
    for (const done of card.continuingEducation ?? []) {
      await write(
        'etterutdanning',
        // One row per part, so a run on another day adds no second one.
        `insert into teacher_continuing_education (school_id, member_id, part, completed_on)
         select $1, $2, $3, $4
         where not exists (select 1 from teacher_continuing_education
           where school_id = $1 and member_id = $2 and part = $3)`,
        [sid, mid, done.part, day(done.completedDays)],
      )
    }
    for (const c of card.competences) {
      await write(
        'competences',
        `insert into teacher_competence (school_id, member_id, kind, description, issuer,
           valid_from, valid_to)
         select $1, $2, $3, $4, $5, $6, $7
         where not exists (select 1 from teacher_competence
           where school_id = $1 and member_id = $2 and kind = $3)`,
        [
          sid,
          mid,
          c.kind,
          c.description ?? null,
          c.issuer ?? null,
          day(c.validFromDays),
          c.validToDays === undefined ? null : day(c.validToDays),
        ],
      )
    }
  }

  // Class authorisations (spec 0015), each with one check unless it waits for its first, checked
  // by the school's faglig leder. A member's current row in a class is never added twice.
  for (const auth of demoAuthorisations) {
    const sid = schoolId(auth.school)
    const mid = memberIds.get(memberKey(auth.school, auth.person))
    const leader = demoMembers.find(
      (x) =>
        x.school === auth.school &&
        x.role === 'faglig_leder' &&
        x.status === 'active',
    )
    const confirmer =
      leader &&
      memberIds.get(
        memberKey(
          auth.school,
          leader.email ?? `${leader.givenName} ${leader.familyName}`,
        ),
      )
    if (!mid || !confirmer) {
      throw new Error(
        `demo authorisation names an unknown member ${auth.person}`,
      )
    }
    const { rows } = await client.query<{ id: string }>(
      `insert into class_authorisation (school_id, member_id, class_code)
       select $1, $2, $3
       where not exists (select 1 from class_authorisation
         where school_id = $1 and member_id = $2 and class_code = $3 and ended_on is null)
       returning id`,
      [sid, mid, auth.classCode],
    )
    const id = rows[0]?.id
    if (!id) continue
    count('class authorisations', 1)
    if (auth.validDays === undefined) continue
    const periodEnds = demoCards.find(
      (card) => card.school === auth.school && card.person === auth.person,
    )?.periodEndsYears
    if (auth.validDays === 'periodEnd' && periodEnds === undefined) {
      throw new Error(`demo authorisation of ${auth.person} has no period`)
    }
    const checkedOn = auth.checkedOn ? storyDay(auth.checkedOn) : day(-60)
    await write(
      'authorisation checks',
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', $3, $4, $5, $6)`,
      [
        sid,
        id,
        checkedOn,
        auth.validDays === 'periodEnd'
          ? `${cal.year + (periodEnds ?? 0)}-12-31`
          : day(auth.validDays),
        confirmer,
        auth.checkedOn ? at(checkedOn, '15:00') : input.now,
      ],
    )
  }

  // Deputy areas (spec 0039, AC-5), assigned in the past with the practice confirmed by the
  // school's faglig leder. A current holder of the area is left as is.
  for (const deputy of demoDeputyAreas) {
    const sid = schoolId(deputy.school)
    const mid = memberIds.get(memberKey(deputy.school, deputy.person))
    const leader = await one(
      `select id from member where school_id = $1 and role = 'faglig_leder'
         and status = 'active'`,
      [sid],
    )
    if (!mid) {
      throw new Error(
        `demo deputy area names an unknown member ${deputy.person}`,
      )
    }
    await write(
      'deputy areas',
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on,
         practice_confirmed_by_member_id)
       select $1, $2, $3, $4, $5
       where not exists (select 1 from deputy_area_assignment
         where school_id = $1 and area = $2 and ended_on is null)`,
      [sid, deputy.area, mid, day(-deputy.assignedDays), leader],
    )
  }

  // Two factor on, as if set up through /konto/to-trinn, for the accounts that need it (spec
  // 0014, AC-4). An account that already has it keeps its own key.
  const secret = await symmetricEncrypt({
    key: input.authSecret,
    data: totpKey,
  })
  for (const a of demoAccounts.filter((x) => needsTwoFactor(x.email))) {
    const codes = Array.from(
      { length: 10 },
      () => `${randomUUID().slice(0, 5)}-${randomUUID().slice(0, 5)}`,
    )
    const { rowCount } = await client.query(
      `insert into two_factor (user_id, secret, backup_codes, verified)
       values ($1, $2, $3, true) on conflict (user_id) do nothing`,
      [
        userId(a.email),
        secret,
        await symmetricEncrypt({
          key: input.authSecret,
          data: JSON.stringify(codes),
        }),
      ],
    )
    if (rowCount) {
      await client.query(
        'update "user" set two_factor_enabled = true where id = $1',
        [userId(a.email)],
      )
      count('two factor', 1)
    }
  }

  // Better Auth's scrypt hash, the same as sign in checks, set again on every run.
  const hash = await hashPassword(input.demoPassword)
  await client.query(
    `insert into auth_credential (user_id, account_id, provider_id, password)
     select id, id::text, 'credential', $2 from "user" where lower(email) = any ($1)
     on conflict (provider_id, account_id) do update set password = excluded.password, updated_at = $3`,
    [demoAccounts.map((a) => a.email.toLowerCase()), hash, input.now],
  )
}

// One demo case, written as a person would: the reporter reports it, then the faglig leder
// sets the due date and moves it on. Returns false when the case was there already.
async function writeCase(
  db: Db,
  { reporterUser, leaderUser }: CaseUsers,
  demo: DemoCase,
  now: Date,
): Promise<boolean> {
  const id = demoCaseId(demo.key)
  const created = await withSchool(
    db,
    { userId: reporterUser, slug: demo.school },
    async (tx, scope) => {
      const actor = accessActor(scope)
      const leaderId = await activeLeaderId(tx)
      return createCaseRecord(tx, {
        id,
        type: 'deviation',
        actor,
        build: () =>
          deviationReport(
            {
              id,
              title: demo.title,
              text: demo.text,
              reporterMemberId: scope.memberId,
              activeLeaderId: leaderId,
              severity: demo.severity,
              classCode: demo.classCode,
              category: demo.category,
            },
            { now, actor: timelineActor(actor) },
          ),
      })
    },
  )
  const result = unwrap(created, demo.key)
  if (result.replayed) return false

  const asLeader = (
    action: CaseActionInput,
    act: (
      ctx: CaseContext,
    ) => (state: CaseState) => Result<CaseChange, CaseError>,
  ) =>
    withSchool(db, { userId: leaderUser, slug: demo.school }, (tx, scope) => {
      const actor = accessActor(scope)
      return updateCase(tx, {
        caseId: id,
        actor,
        action,
        act: act({ now, actor: timelineActor(actor) }),
      })
    }).then((r) => unwrap(r, demo.key))

  const dueDays = demo.dueDays
  if (dueDays !== undefined) {
    await asLeader(
      { key: 'changeFields', fields: ['due'] },
      (ctx) => (state) =>
        changeFields(
          state,
          {
            expectedVersion: state.case.version,
            dueOn: addDays(osloDay(now), dueDays),
          },
          ctx,
        ),
    )
  }
  const steps =
    demo.finalStep === 'closed'
      ? (['handling', 'closed'] as const)
      : demo.finalStep === 'handling'
        ? (['handling'] as const)
        : []
  for (const [i, to] of steps.entries()) {
    const last = i === steps.length - 1
    const conclusion = demo.conclusion
    if (to === 'closed' && conclusion) {
      await asLeader(
        { key: 'saveSection', section: 'conclusion' },
        (ctx) => (state) =>
          saveSection(state, { key: 'conclusion', content: conclusion }, ctx),
      )
    }
    await asLeader(
      { key: 'changeStep' },
      (ctx) => (state) =>
        moveWithNote(
          state,
          {
            target: { kind: 'step', to },
            expectedVersion: state.case.version,
            note:
              last && demo.note
                ? { id: demoCaseId(`${demo.key}:note`), text: demo.note }
                : undefined,
          },
          ctx,
        ),
    )
  }
  return true
}

type CaseUsers = { readonly reporterUser: string; readonly leaderUser: string }

async function caseUsers(
  client: pg.PoolClient,
  demo: Pick<DemoCase, 'key' | 'school' | 'reporter'>,
): Promise<CaseUsers> {
  const { rows } = await client.query<{ reporter: string; leader: string }>(
    `select
         (select id from "user" where lower(email) = lower($2)) as reporter,
         (select m.user_id from member m join school s on s.id = m.school_id
           where s.slug = $1 and m.role = 'faglig_leder' and m.status = 'active') as leader`,
    [demo.school, demo.reporter],
  )
  const row = rows[0]
  if (!row?.reporter || !row.leader) {
    throw new Error(`demo case ${demo.key} has no reporter or leader`)
  }
  return { reporterUser: row.reporter, leaderUser: row.leader }
}

function unwrap<T>(
  result: Result<Result<T, unknown>, unknown>,
  key: string,
): T {
  if (!result.ok) throw new Error(`demo case ${key}: ${String(result.error)}`)
  if (!result.value.ok) {
    const error = result.value.error
    throw new Error(
      `demo case ${key}: ${typeof error === 'string' ? error : 'stale'}`,
    )
  }
  return result.value.value
}
