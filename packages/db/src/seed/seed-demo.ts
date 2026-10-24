import { createHash, randomUUID } from 'node:crypto'
import { timelineActor } from '@gront-lys/core/access'
import {
  addEntry,
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CaseState,
  changeFields,
  deviationReport,
  followUpCreate,
  hospiteringCreate,
  moveWithNote,
  saveHospiteringDocument,
  saveSection,
  saveTeaDocument,
  shareEntry,
  startTeaCorrection,
  teaDeviationCreate,
} from '@gront-lys/core/cases'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import { periodStart } from '@gront-lys/core/people'
import { defaultLockOn } from '@gront-lys/core/planning'
import type { Result } from '@gront-lys/core/result'
import { hashPassword, symmetricEncrypt } from 'better-auth/crypto'
import { eq } from 'drizzle-orm'
import type pg from 'pg'
import { loadStepFacts } from '../case-entries.ts'
import {
  type CaseActionInput,
  createCaseRecord,
  findCaseEvent,
  updateCase,
} from '../cases.ts'
import { createDirectPool, createPooledDb, type Db } from '../client.ts'
import { activeLeaderId, memberStatus, memberStatuses } from '../people.ts'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  createPlanRecord,
} from '../plans.ts'
import { annualPlan } from '../schema/index.ts'
import { accessActor, type Tx, withSchool } from '../tenancy.ts'
import {
  type DemoCase,
  type DemoFollowUp,
  type DemoHospitering,
  type DemoPlan,
  type DemoTeaDeviation,
  demoAccounts,
  demoAuthorisations,
  demoCards,
  demoCases,
  demoClasses,
  demoFollowUps,
  demoHospiteringer,
  demoMembers,
  demoPlans,
  demoSchools,
  demoTeaDeviations,
  needsTwoFactor,
} from './demo-data.ts'
import { demoTotpKey } from './demo-key.ts'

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
      for (const demo of demoFollowUps) {
        const people = await followUpPeople(client, demo)
        if (await writeFollowUp(app.db, people, demo, input.now)) {
          count('cases', 1)
        }
      }
      for (const demo of demoTeaDeviations) {
        const users = await teaUsers(client, demo)
        if (await writeTeaDeviation(app.db, users, demo, input.now)) {
          count('cases', 1)
        }
      }
      for (const demo of demoHospiteringer) {
        const people = await hospiteringPeople(client, demo)
        if (await writeHospitering(app.db, people, demo, input.now)) {
          count('cases', 1)
        }
      }
      for (const demo of demoPlans) {
        const people = await planPeople(client, demo)
        count('plan lines', await writePlan(app.db, people, demo, input.now))
      }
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
         employed_from, teaches_tgk, teaches_tim, teaches_first_aid)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (school_id, member_id) do nothing`,
      [
        sid,
        mid,
        card.mobile ?? null,
        card.employmentStatus,
        day(card.employedFromDays),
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
        `insert into teacher_continuing_education (school_id, member_id, part, completed_on)
         values ($1, $2, $3, $4) on conflict do nothing`,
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
    await write(
      'authorisation checks',
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', $3, $4, $5, $6)`,
      [sid, id, day(-60), day(auth.validDays), confirmer, input.now],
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

type FollowUpPeople = {
  readonly leaderUser: string
  readonly ownerMemberId: string
}

// A demo follow up, made by the faglig leder for its owner, as "Nytt tiltak" makes it. Returns
// false when it was there already.
async function writeFollowUp(
  db: Db,
  { leaderUser, ownerMemberId }: FollowUpPeople,
  demo: DemoFollowUp,
  now: Date,
): Promise<boolean> {
  const id = demoCaseId(demo.key)
  const created = await withSchool(
    db,
    { userId: leaderUser, slug: demo.school },
    (tx, scope) => {
      const actor = accessActor(scope)
      return createCaseRecord(tx, {
        id,
        type: 'follow_up',
        actor,
        build: () =>
          followUpCreate(
            {
              id,
              title: demo.title,
              reporterMemberId: scope.memberId,
              ownerMemberId,
              owner: { status: 'active' },
              dueOn: addDays(osloDay(now), demo.dueDays),
            },
            { now, actor: timelineActor(actor) },
          ),
      })
    },
  )
  return !unwrap(created, demo.key).replayed
}

async function followUpPeople(
  client: pg.PoolClient,
  demo: DemoFollowUp,
): Promise<FollowUpPeople> {
  const { rows } = await client.query<{ owner: string; leader: string }>(
    `select
         (select m.id from member m join school s on s.id = m.school_id
           join "user" u on u.id = m.user_id
           where s.slug = $1 and lower(u.email) = lower($2)) as owner,
         (select m.user_id from member m join school s on s.id = m.school_id
           where s.slug = $1 and m.role = 'faglig_leder' and m.status = 'active') as leader`,
    [demo.school, demo.owner],
  )
  const row = rows[0]
  if (!row?.owner || !row.leader) {
    throw new Error(`demo follow up ${demo.key} has no owner or leader`)
  }
  return { leaderUser: row.leader, ownerMemberId: row.owner }
}

// The short path a demo TEA deviation is worked through (spec 0035, AC-1), all dated today:
// "Start retting" names who fixes it, the fix is saved and sent to the faglig leder, who adds the
// parts the case asks for and closes it.
const teaDemoOrder = ['reported', 'correcting', 'verifying', 'closed'] as const

const teaDemoParts = {
  investigation: () => ({
    cause: 'human_error',
    text: 'Læreren glemte å melde inn timen etter kjøringen.',
  }),
  notification: () => ({
    decision: 'not_reportable',
    reason: 'Rettet samme uke, og eleven har ikke startet neste trinn.',
  }),
  verification: (today: string) => ({ checkedOn: today, result: 'correct' }),
} as const

// A TEA deviation as its reporter makes it on "Meld TEA-avvik" (spec 0021, AC-2), the title
// "<feiltype>, <klasse>, <dd.mm.åååå>" as the app builds it, then worked up to its step on the
// short path (spec 0035), and a closed one's final report shared with the reporter (AC-9).
async function writeTeaDeviation(
  db: Db,
  { reporterUser, leaderUser, correctorMemberId }: TeaUsers,
  demo: DemoTeaDeviation,
  now: Date,
): Promise<boolean> {
  const id = demoCaseId(demo.key)
  const today = osloDay(now)
  const trainingOn = addDays(today, -demo.trainingDaysAgo)
  const tskReportedDaysAgo = demo.tskReportedDaysAgo
  const [year, month, day] = trainingOn.split('-')
  const created = await withSchool(
    db,
    { userId: reporterUser, slug: demo.school },
    async (tx, scope) => {
      const actor = accessActor(scope)
      const leaderId = await activeLeaderId(tx)
      return createCaseRecord(tx, {
        id,
        type: 'tea_deviation',
        actor,
        build: () =>
          teaDeviationCreate(
            {
              id,
              title: `${demo.errorWords}, ${demo.classCode}, ${day}.${month}.${year}`,
              reporterMemberId: scope.memberId,
              activeLeaderId: leaderId,
              classCode: demo.classCode,
              category: demo.category,
              report: {
                studentReference: demo.studentReference,
                trainingOn,
                foundOn: today,
                foundWhere: demo.foundWhere,
                ...(tskReportedDaysAgo === undefined
                  ? {}
                  : { tskReportedOn: addDays(today, -tskReportedDaysAgo) }),
                registrationType: 'ordinary',
                text: demo.text,
              },
            },
            { now, actor: timelineActor(actor) },
          ),
      })
    },
  )
  if (unwrap(created, demo.key).replayed) return false

  const asLeader = (
    action: CaseActionInput,
    act: (
      tx: Tx,
      ctx: CaseContext,
    ) => (state: CaseState) => Promise<Result<CaseChange, CaseError>>,
  ) =>
    withSchool(db, { userId: leaderUser, slug: demo.school }, (tx, scope) => {
      const actor = accessActor(scope)
      return updateCase(tx, {
        caseId: id,
        actor,
        action,
        act: act(tx, { now, actor: timelineActor(actor) }),
      })
    }).then((r) => unwrap(r, demo.key))

  const reached = (step: (typeof teaDemoOrder)[number]) =>
    teaDemoOrder.indexOf(demo.step) >= teaDemoOrder.indexOf(step)
  const save = (key: string, content: Record<string, unknown>) =>
    asLeader(
      { key: 'saveSection', section: key },
      (_tx, ctx) => async (state) =>
        saveTeaDocument(state, { key, content }, ctx),
    )
  const moveTo = (to: string) =>
    asLeader(
      { key: 'changeStep' },
      (tx, ctx) => async (state) =>
        moveWithNote(
          state,
          {
            target: { kind: 'step', to },
            expectedVersion: state.case.version,
            facts: await loadStepFacts(tx, state),
          },
          ctx,
        ),
    )
  if (reached('correcting')) {
    await asLeader(
      { key: 'changeStep' },
      (tx, ctx) => async (state) =>
        startTeaCorrection(
          state,
          {
            expectedVersion: state.case.version,
            correctorMemberId,
            corrector: await memberStatus(tx, { memberId: correctorMemberId }),
            facts: await loadStepFacts(tx, state),
          },
          ctx,
        ),
    )
  }
  if (reached('verifying')) {
    await save('correction', {
      action: 'Opplæringen er registrert riktig i TSK.',
      registeredOn: today,
      registeredByMemberId: correctorMemberId,
      studentRecordUpdated: true,
    })
    await moveTo('verifying')
    for (const part of demo.parts ?? []) {
      await save(part, teaDemoParts[part](today))
    }
  }
  if (reached('closed')) await moveTo('closed')
  const finalReport = demo.finalReport
  if (finalReport) {
    const entryId = demoCaseId(`${demo.key}:final-report`)
    await asLeader(
      { key: 'addEntry', section: 'final_report' },
      (_tx, ctx) => async (state) =>
        addEntry(
          state,
          {
            id: entryId,
            key: 'final_report',
            content: { text: finalReport },
          },
          ctx,
        ),
    )
    await asLeader(
      { key: 'shareEntry', section: 'final_report' },
      (tx, ctx) => async (state) =>
        shareEntry(
          state,
          {
            key: 'final_report',
            entry: await findCaseEvent(tx, { caseId: id, eventId: entryId }),
            shared: true,
            isShared: false,
          },
          ctx,
        ),
    )
  }
  return true
}

type HospiteringPeople = {
  readonly leaderUser: string
  readonly observedMemberId: string
}

async function hospiteringPeople(
  client: pg.PoolClient,
  demo: DemoHospitering,
): Promise<HospiteringPeople> {
  const { rows } = await client.query<{ observed: string; leader: string }>(
    `select
         (select m.id from member m join school s on s.id = m.school_id
           join "user" u on u.id = m.user_id
           where s.slug = $1 and lower(u.email) = lower($2)) as observed,
         (select m.user_id from member m join school s on s.id = m.school_id
           where s.slug = $1 and m.role = 'faglig_leder' and m.status = 'active') as leader`,
    [demo.school, demo.observed],
  )
  const row = rows[0]
  if (!row?.observed || !row.leader) {
    throw new Error(`demo hospitering ${demo.key} has no observed or leader`)
  }
  return { leaderUser: row.leader, observedMemberId: row.observed }
}

// A demo hospitering as the faglig leder makes it on "Ny hospitering" (spec 0026, AC-2), then
// moved to `observed` (its date has passed) with the observation written. Returns false when it
// was there already.
async function writeHospitering(
  db: Db,
  { leaderUser, observedMemberId }: HospiteringPeople,
  demo: DemoHospitering,
  now: Date,
): Promise<boolean> {
  const id = demoCaseId(demo.key)
  const dueOn = addDays(osloDay(now), -demo.daysAgo)
  const created = await withSchool(
    db,
    { userId: leaderUser, slug: demo.school },
    async (tx, scope) => {
      const actor = accessActor(scope)
      const members = await memberStatuses(tx, [
        observedMemberId,
        scope.memberId,
      ])
      return createCaseRecord(tx, {
        id,
        type: 'hospitering',
        actor,
        build: () =>
          hospiteringCreate(
            {
              id,
              title: demo.title,
              category: 'leader',
              observedMemberId,
              observerMemberIds: [scope.memberId],
              activeLeaderId: scope.memberId,
              members,
              creatorMemberId: scope.memberId,
              creator: { role: actor.role, deputyAreas: actor.deputyAreas },
              audience: 'standard',
              dueOn,
              classCode: demo.classCode,
              plan: {
                arena: 'driving',
                purpose: demo.purpose,
                origin: 'planned',
              },
            },
            { now, actor: timelineActor(actor) },
          ),
      })
    },
  )
  if (unwrap(created, demo.key).replayed) return false

  const asLeader = (
    action: CaseActionInput,
    act: (
      tx: Tx,
      ctx: CaseContext,
    ) => (state: CaseState) => Promise<Result<CaseChange, CaseError>>,
  ) =>
    withSchool(db, { userId: leaderUser, slug: demo.school }, (tx, scope) => {
      const actor = accessActor(scope)
      return updateCase(tx, {
        caseId: id,
        actor,
        action,
        act: act(tx, { now, actor: timelineActor(actor) }),
      })
    }).then((r) => unwrap(r, demo.key))

  await asLeader(
    { key: 'changeStep' },
    (tx, ctx) => async (state) =>
      moveWithNote(
        state,
        {
          target: { kind: 'step', to: 'observed' },
          expectedVersion: state.case.version,
          facts: await loadStepFacts(tx, state),
        },
        ctx,
      ),
  )
  await asLeader(
    { key: 'saveSection', section: 'observation' },
    (_tx, ctx) => async (state) =>
      saveHospiteringDocument(
        state,
        { key: 'observation', content: { text: demo.observation } },
        ctx,
      ),
  )
  return true
}

type PlanPeople = {
  readonly leaderUser: string
  // Each line's teacher by full name.
  readonly members: ReadonlyMap<string, string>
}

async function planPeople(
  client: pg.PoolClient,
  demo: DemoPlan,
): Promise<PlanPeople> {
  const { rows } = await client.query<{
    id: string
    name: string
    role: string
    user_id: string | null
  }>(
    `select m.id, m.given_name || ' ' || m.family_name as name, m.role, m.user_id
       from member m join school s on s.id = m.school_id
      where s.slug = $1 and m.status <> 'deactivated'`,
    [demo.school],
  )
  const leader = rows.find((r) => r.role === 'faglig_leder' && r.user_id)
  if (!leader?.user_id) throw new Error(`demo plan ${demo.key} has no leader`)
  return {
    leaderUser: leader.user_id,
    members: new Map(rows.map((r) => [r.name, r.id])),
  }
}

// The demo plan for the year the seed runs in, made by the faglig leder as "Lag årsplan",
// "Legg til linje" and "Registrer gjennomført" make it. Each id is fixed per year, so a second
// run replays every write. Returns the lines added this run; none when the school already made
// its own plan for the year.
async function writePlan(
  db: Db,
  { leaderUser, members }: PlanPeople,
  demo: DemoPlan,
  now: Date,
): Promise<number> {
  const today = osloDay(now)
  const year = Number(today.slice(0, 4))
  const planId = demoCaseId(`${demo.key}:${year}`)
  const written = await withSchool(
    db,
    { userId: leaderUser, slug: demo.school },
    async (tx, scope) => {
      // A plan from an earlier run stays as it is: its lock date and lines came from that day's
      // clock, so replaying them on a later day would read as an id conflict.
      const [earlier] = await tx
        .select({ id: annualPlan.id })
        .from(annualPlan)
        .where(eq(annualPlan.id, planId))
      if (earlier) return 0
      const actor = accessActor(scope)
      const plan = await createPlanRecord(tx, {
        schoolId: scope.schoolId,
        actor,
        now,
        form: {
          id: planId,
          year,
          lockOn: defaultLockOn(year, now),
          method: demo.method,
        },
      })
      if (!plan.ok && plan.error === 'plan_exists') return 0
      if (!plan.ok) throw new Error(`demo plan ${demo.key}: ${plan.error}`)
      let added = 0
      for (const line of demo.lines) {
        const memberId = members.get(line.teacher)
        if (!memberId) throw new Error(`demo plan line ${line.key}: no teacher`)
        const lineId = demoCaseId(`${demo.key}:${year}:${line.key}`)
        const month = Number(today.slice(5, 7))
        const written = await addPlanLineRecord(tx, {
          schoolId: scope.schoolId,
          actor,
          now,
          form: {
            id: lineId,
            planId,
            memberId,
            kind: line.kind,
            classCode: line.classCode,
            topic: line.topic,
            when: line.when === 'thisMonth' ? 'month' : line.when,
            fromMonth: line.when === 'second_half' ? 7 : month,
            toMonth: undefined,
            purpose: line.purpose,
            comment: undefined,
            reason: undefined,
          },
        })
        if (!written.ok) {
          throw new Error(`demo plan line ${line.key}: ${written.error}`)
        }
        if (!written.value.replayed) added += 1
        if (!line.done) continue
        const daysAgo = addDays(today, -line.done.daysAgo)
        const done = await addPlanExecutionRecord(tx, {
          schoolId: scope.schoolId,
          actor,
          now,
          form: {
            id: demoCaseId(`${demo.key}:${year}:${line.key}:done`),
            lineId,
            doneOn: daysAgo < `${year}-01-01` ? `${year}-01-01` : daysAgo,
            method: line.done.method,
            note: line.done.note,
            coPresentMemberId: undefined,
          },
        })
        if (!done.ok) {
          throw new Error(`demo plan line ${line.key}: ${done.error}`)
        }
      }
      return added
    },
  )
  if (!written.ok) throw new Error(`demo plan ${demo.key}: ${written.error}`)
  return written.value
}

type CaseUsers = { readonly reporterUser: string; readonly leaderUser: string }

// A demo TEA deviation's people: the reporter, the faglig leder, and who fixes it in TSK (its
// `corrector`, else the reporter; spec 0035, AC-2).
type TeaUsers = CaseUsers & { readonly correctorMemberId: string }

async function teaUsers(
  client: pg.PoolClient,
  demo: DemoTeaDeviation,
): Promise<TeaUsers> {
  const users = await caseUsers(client, demo)
  const { rows } = await client.query<{ id: string }>(
    `select m.id from member m join school s on s.id = m.school_id
       join "user" u on u.id = m.user_id
       where s.slug = $1 and lower(u.email) = lower($2)`,
    [demo.school, demo.corrector ?? demo.reporter],
  )
  const id = rows[0]?.id
  if (!id) throw new Error(`demo case ${demo.key} has no corrector`)
  return { ...users, correctorMemberId: id }
}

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
