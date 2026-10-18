import {
  type CardActor,
  type CardMember,
  type CompetenceKind,
  type CompetenceValues,
  type ContinuingEducationPart,
  canHaveTeacherProfile,
  canRecordDoneOn,
  canSaveCompetence,
  canSaveOwnContact,
  canSetPeriodEnd,
  competenceChanged,
  type EmploymentError,
  employmentChange,
  noProfile,
  profileChanges,
  type TeacherCompetenceFields,
  type TeacherEmploymentFields,
  type TeacherListStatus,
  type TeacherProfile,
} from '@gront-lys/core/people'
import { err, ok, type Result } from '@gront-lys/core/result'
import type {
  MemberEventKind,
  MemberRole,
  MemberStatus,
} from '@gront-lys/core/tenancy'
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import { mapConstraintError } from './errors.ts'
import { lockLeaderContext } from './member.ts'
import {
  deactivateMember,
  recordMemberEvent,
  withdrawMemberInvite,
} from './people-admin.ts'
import {
  deputyAreaAssignment,
  member,
  teacherApprovalPeriod,
  teacherCompetence,
  teacherContinuingEducation,
  teacherHealth,
  teacherProfile,
  user,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The teacher list and card on the app role (spec 0013), inside `withSchool`: RLS keeps every
// read to the leader and the card's own person, and the policies and `teacher_profile_app_guard`
// refuse every other write. Each write takes the school lock, reads its target under it, checks
// every rule, then writes the row on the version the page loaded and its `member_event` rows.

export const teacherPageSize = 50

const cardRoles: readonly MemberRole[] = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
]

export type TeacherRow = {
  readonly id: string
  readonly givenName: string | undefined
  readonly familyName: string | undefined
  readonly role: MemberRole
  readonly status: MemberStatus
  readonly email: string | undefined
  readonly profile: TeacherProfile
  // Spec 0023: the health certificate's delivery day and the approval period's end, which the
  // health column reads through core's `healthState` (AC-13).
  readonly healthDeliveredOn: string | undefined
  readonly approvalPeriodEndsOn: string | undefined
  // The member's first aid instructor approvals, for `firstAidMissing`.
  readonly firstAidApprovals: readonly {
    readonly kind: CompetenceKind
    readonly validFrom: string
    readonly validTo: string | undefined
  }[]
}

type ProfileRow = typeof teacherProfile.$inferSelect

function profileOf(row: ProfileRow | null | undefined): TeacherProfile {
  if (!row) return noProfile
  return {
    mobile: row.mobile ?? undefined,
    employmentStatus: row.employmentStatus,
    employedFrom: row.employedFrom ?? undefined,
    employedTo: row.employedTo ?? undefined,
    canEditContact: row.teacherCanEditContact,
    teachesTgk: row.teachesTgk,
    teachesTim: row.teachesTim,
    teachesFirstAid: row.teachesFirstAid,
  }
}

// The profile as columns: nulls, never undefined, which `.set()` would skip.
function profileColumns(profile: TeacherProfile) {
  return {
    mobile: profile.mobile ?? null,
    employmentStatus: profile.employmentStatus,
    employedFrom: profile.employedFrom ?? null,
    employedTo: profile.employedTo ?? null,
    teacherCanEditContact: profile.canEditContact,
    teachesTgk: profile.teachesTgk,
    teachesTim: profile.teachesTim,
    teachesFirstAid: profile.teachesFirstAid,
  }
}

const employment = sql`coalesce(${teacherProfile.employmentStatus}, 'active')`

// AC-3: "Nåværende" is active or substitute and not deactivated; "Sluttet" is a left profile or
// a deactivated member, since a deactivated member always shows as "Sluttet".
function statusFilter(status: TeacherListStatus): SQL | undefined {
  const live = ne(member.status, 'deactivated')
  switch (status) {
    case 'current':
      return and(sql`${employment} in ('active', 'substitute')`, live)
    case 'active':
      return and(sql`${employment} = 'active'`, live)
    case 'substitute':
      return and(sql`${employment} = 'substitute'`, live)
    case 'left':
      return or(sql`${employment} = 'left'`, eq(member.status, 'deactivated'))
  }
}

// `%` and `_` typed into the search box are plain characters.
function containing(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

// Spec 0015, AC-12: the member holds an active authorisation in the class today. The same rule
// as core's `authorisationState` plus `isActiveAuthorisation`: a current row whose latest check
// (by `confirmed_at`, then `id`) is valid until today or later, on a member who is neither
// deactivated nor `left`. A test pins the two together.
function holdsClass(classCode: string, today: string) {
  return sql`(${member.status} <> 'deactivated'
    and coalesce(${teacherProfile.employmentStatus}, 'active') <> 'left'
    and exists (
      select 1 from class_authorisation a
      where a.school_id = ${member.schoolId} and a.member_id = ${member.id}
        and a.class_code = ${classCode} and a.ended_on is null
        and (select c.valid_until from class_authorisation_check c
             where c.school_id = a.school_id and c.authorisation_id = a.id
             order by c.confirmed_at desc, c.id desc limit 1) >= ${today}::date))`
}

// "Lærere" (AC-2, AC-3): the school's teachers, deputies and leader, 50 a page in Norwegian
// order. A page past the end shows the last one. `classFilter` keeps those with an active
// authorisation in that class (spec 0015, AC-12).
export async function listTeachers(
  tx: Tx,
  input: {
    readonly q: string | undefined
    readonly status: TeacherListStatus
    readonly page: number
    readonly classFilter?:
      | { readonly code: string; readonly today: string }
      | undefined
  },
): Promise<{
  readonly rows: readonly TeacherRow[]
  readonly page: number
  readonly pageCount: number
}> {
  const q = input.q?.trim()
  const where = and(
    isNull(member.anonymisedAt),
    inArray(member.role, [...cardRoles]),
    statusFilter(input.status),
    input.classFilter
      ? holdsClass(input.classFilter.code, input.classFilter.today)
      : undefined,
    q
      ? or(
          ilike(member.givenName, containing(q)),
          ilike(member.familyName, containing(q)),
          ilike(user.email, containing(q)),
        )
      : undefined,
  )
  const from = () =>
    tx
      .select({ n: count() })
      .from(member)
      .leftJoin(user, eq(user.id, member.userId))
      .leftJoin(teacherProfile, eq(teacherProfile.memberId, member.id))
      .where(where)
  const [counted] = await from()
  const pageCount = Math.max(1, Math.ceil((counted?.n ?? 0) / teacherPageSize))
  const page = Math.min(Math.max(1, input.page), pageCount)
  const rows = await tx
    .select({
      member,
      email: user.email,
      profile: teacherProfile,
      healthDeliveredOn: teacherHealth.deliveredOn,
      approvalPeriodEndsOn: teacherApprovalPeriod.periodEndsOn,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .leftJoin(teacherProfile, eq(teacherProfile.memberId, member.id))
    .leftJoin(teacherHealth, eq(teacherHealth.memberId, member.id))
    .leftJoin(
      teacherApprovalPeriod,
      eq(teacherApprovalPeriod.memberId, member.id),
    )
    .where(where)
    .orderBy(
      asc(sql`${member.familyName} collate "nb-NO-x-icu"`),
      asc(sql`${member.givenName} collate "nb-NO-x-icu"`),
      asc(member.id),
    )
    .limit(teacherPageSize)
    .offset((page - 1) * teacherPageSize)
  const ids = rows.map((r) => r.member.id)
  const approvals =
    ids.length === 0
      ? []
      : await tx
          .select({
            memberId: teacherCompetence.memberId,
            kind: teacherCompetence.kind,
            validFrom: teacherCompetence.validFrom,
            validTo: teacherCompetence.validTo,
          })
          .from(teacherCompetence)
          .where(
            and(
              inArray(teacherCompetence.memberId, ids),
              eq(teacherCompetence.kind, 'first_aid_instructor'),
            ),
          )
  return {
    page,
    pageCount,
    rows: rows.map((r) => ({
      id: r.member.id,
      givenName: r.member.givenName ?? undefined,
      familyName: r.member.familyName ?? undefined,
      role: r.member.role,
      status: r.member.status,
      email: r.email ?? undefined,
      profile: profileOf(r.profile),
      healthDeliveredOn: r.healthDeliveredOn ?? undefined,
      approvalPeriodEndsOn: r.approvalPeriodEndsOn ?? undefined,
      firstAidApprovals: approvals
        .filter((a) => a.memberId === r.member.id)
        .map((a) => ({
          kind: a.kind,
          validFrom: a.validFrom,
          validTo: a.validTo ?? undefined,
        })),
    })),
  }
}

export type CardTarget = CardMember & {
  readonly givenName: string | undefined
  readonly familyName: string | undefined
  readonly userId: string | undefined
}

// The person a card is about (AC-1): in this school (RLS), not anonymised and not office.
export async function findCardMember(
  tx: Tx,
  memberId: string,
): Promise<CardTarget | undefined> {
  const [row] = await tx
    .select()
    .from(member)
    .where(and(eq(member.id, memberId), isNull(member.anonymisedAt)))
  if (!row || !canHaveTeacherProfile(row.role)) return undefined
  return {
    id: row.id,
    role: row.role,
    status: row.status,
    givenName: row.givenName ?? undefined,
    familyName: row.familyName ?? undefined,
    userId: row.userId ?? undefined,
  }
}

export type CompetenceRow = CompetenceValues & {
  readonly id: string
  readonly version: number
}

export type TeacherCard = {
  readonly member: CardTarget
  readonly email: string | undefined
  readonly profile: TeacherProfile
  readonly profileVersion: number | undefined
  // Only when the caller may see the health date (`teacher.viewHealth`).
  readonly health:
    | { readonly deliveredOn: string; readonly version: number }
    | undefined
  // Spec 0023, read with the health date and under the same rule (AC-14).
  readonly approvalPeriod:
    | { readonly endsOn: string; readonly version: number }
    | undefined
  readonly continuingEducation: readonly ContinuingEducationRecord[]
  readonly competences: readonly CompetenceRow[]
}

export type ContinuingEducationRecord = {
  readonly id: string
  readonly part: ContinuingEducationPart
  readonly completedOn: string
}

// One card (AC-4, AC-5): the header, every section's values and versions, and the competences.
export async function readTeacherCard(
  tx: Tx,
  input: { readonly memberId: string; readonly withHealth: boolean },
): Promise<TeacherCard | undefined> {
  const target = await findCardMember(tx, input.memberId)
  if (!target) return undefined
  const [account, [profile], health, period, parts, competences] =
    await Promise.all([
      target.userId
        ? tx
            .select({ email: user.email })
            .from(user)
            .where(eq(user.id, target.userId))
        : Promise.resolve([]),
      tx
        .select()
        .from(teacherProfile)
        .where(eq(teacherProfile.memberId, target.id)),
      input.withHealth
        ? tx
            .select()
            .from(teacherHealth)
            .where(eq(teacherHealth.memberId, target.id))
        : Promise.resolve([]),
      input.withHealth
        ? tx
            .select()
            .from(teacherApprovalPeriod)
            .where(eq(teacherApprovalPeriod.memberId, target.id))
        : Promise.resolve([]),
      input.withHealth
        ? tx
            .select({
              id: teacherContinuingEducation.id,
              part: teacherContinuingEducation.part,
              completedOn: teacherContinuingEducation.completedOn,
            })
            .from(teacherContinuingEducation)
            .where(eq(teacherContinuingEducation.memberId, target.id))
            .orderBy(
              asc(teacherContinuingEducation.completedOn),
              asc(teacherContinuingEducation.id),
            )
        : Promise.resolve([]),
      tx
        .select()
        .from(teacherCompetence)
        .where(eq(teacherCompetence.memberId, target.id)),
    ])
  const [healthRow] = health
  const [periodRow] = period
  return {
    member: target,
    email: account[0]?.email ?? undefined,
    profile: profileOf(profile),
    profileVersion: profile?.version,
    health: healthRow
      ? {
          deliveredOn: healthRow.deliveredOn,
          version: healthRow.version,
        }
      : undefined,
    approvalPeriod: periodRow
      ? { endsOn: periodRow.periodEndsOn, version: periodRow.version }
      : undefined,
    continuingEducation: parts,
    competences: competences.map(competenceOf),
  }
}

function competenceOf(
  row: typeof teacherCompetence.$inferSelect,
): CompetenceRow {
  return {
    id: row.id,
    version: row.version,
    kind: row.kind,
    description: row.description ?? undefined,
    issuer: row.issuer ?? undefined,
    validFrom: row.validFrom,
    validTo: row.validTo ?? undefined,
    note: row.note ?? undefined,
  }
}

type CardWrite = {
  readonly schoolId: string
  readonly actorMemberId: string
  readonly actorRole: MemberRole
  readonly memberId: string
  readonly now: Date
}

export type CardWriteError = 'not_found' | 'stale' | 'member_deactivated'

type Locked = { readonly target: CardTarget }

// The school lock, then the card's person under it (AC-1). A deactivated member's card is read
// only (AC-4).
export async function lockCard(
  tx: Tx,
  input: CardWrite,
): Promise<Result<Locked, 'not_found' | 'member_deactivated'>> {
  const locked = await lockLeaderContext(tx, input)
  if (!locked.ok) return locked
  const target = await findCardMember(tx, input.memberId)
  if (!target) return err('not_found')
  if (target.status === 'deactivated') return err('member_deactivated')
  return ok({ target })
}

async function recordEvents(
  tx: Tx,
  input: CardWrite,
  kinds: readonly MemberEventKind[],
): Promise<void> {
  for (const kind of kinds) {
    await recordMemberEvent(tx, {
      schoolId: input.schoolId,
      actorMemberId: input.actorMemberId,
      memberId: input.memberId,
      kind,
    })
  }
}

// Thrown inside the leaving savepoint to roll back its member writes.
class Refused extends Error {
  constructor(readonly code: 'not_allowed') {
    super(code)
  }
}

// The one write path of the three profile sections (AC-5, AC-12, AC-13): lock, read, let `plan`
// check and build the new profile, compare, then one INSERT or UPDATE on the version the page
// loaded, and the events. Equal values write nothing, and no row with default values stays no
// row. A leaving also deletes the health row and deactivates the member (AC-9).
async function saveProfile<E extends string>(
  tx: Tx,
  input: CardWrite & { readonly version: number | undefined },
  plan: (
    before: TeacherProfile,
    target: CardTarget,
  ) => Result<
    { readonly profile: TeacherProfile; readonly leaving?: boolean },
    E
  >,
): Promise<
  Result<
    { readonly version: number | undefined },
    E | CardWriteError | 'deputy_areas_open' | 'not_allowed'
  >
> {
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const { target } = locked.value
  const [row] = await tx
    .select()
    .from(teacherProfile)
    .where(eq(teacherProfile.memberId, target.id))
  const before = profileOf(row)
  const planned = plan(before, target)
  if (!planned.ok) return planned
  const { profile, leaving = false } = planned.value
  const kinds = profileChanges(before, profile)
  if (kinds.length === 0 && !leaving) return ok({ version: row?.version })
  if ((row?.version ?? undefined) !== input.version) return err('stale')
  if (leaving) {
    const [open] = await tx
      .select({ n: count() })
      .from(deputyAreaAssignment)
      .where(
        and(
          eq(deputyAreaAssignment.memberId, target.id),
          isNull(deputyAreaAssignment.endedOn),
        ),
      )
    if ((open?.n ?? 0) > 0) return err('deputy_areas_open')
  }
  let version: number
  try {
    version = await tx.transaction(async (sp) => {
      if (leaving) await leave(sp, input, target)
      const [written] = row
        ? await sp
            .update(teacherProfile)
            .set(profileColumns(profile))
            .where(
              and(
                eq(teacherProfile.id, row.id),
                eq(teacherProfile.version, row.version),
              ),
            )
            .returning({ version: teacherProfile.version })
        : await sp
            .insert(teacherProfile)
            .values({
              schoolId: input.schoolId,
              memberId: target.id,
              ...profileColumns(profile),
            })
            .returning({ version: teacherProfile.version })
      if (!written) throw new Error('teacher_profile write returned no row')
      return written.version
    })
  } catch (error) {
    if (error instanceof Refused) return err(error.code)
    if (
      mapConstraintError(error).constraint ===
      'teacher_profile_school_id_member_id_unique'
    ) {
      return err('stale')
    }
    throw error
  }
  await recordEvents(tx, input, kinds)
  return ok({ version })
}

// AC-9: the health date goes (the approval period and etterutdanning rows stay, spec 0023
// AC-15), and the member stops reaching the school through spec 0010's own
// paths, which record their own events. An invited member is withdrawn first.
async function leave(
  sp: Tx,
  input: CardWrite,
  target: CardTarget,
): Promise<void> {
  const removed = await sp
    .delete(teacherHealth)
    .where(eq(teacherHealth.memberId, target.id))
    .returning({ id: teacherHealth.id })
  if (removed.length > 0) await recordEvents(sp, input, ['health_removed'])
  const people = {
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    memberId: target.id,
    now: input.now,
  }
  if (target.status === 'invited') {
    const withdrawn = await withdrawMemberInvite(sp, people)
    if (!withdrawn.ok) throw new Refused('not_allowed')
  }
  const deactivated = await deactivateMember(sp, people)
  if (!deactivated.ok) throw new Refused('not_allowed')
}

const actorOf = (input: CardWrite): CardActor => ({
  memberId: input.actorMemberId,
  role: input.actorRole,
})

// "Kontakt" (AC-6). The leader may also set the switch; the card's own teacher or deputy sends
// only the mobile, and only while the switch is on.
export function saveTeacherContact(
  tx: Tx,
  input: CardWrite & {
    readonly version: number | undefined
    readonly mobile: string | undefined
    readonly canEditContact: boolean | undefined
  },
) {
  const self = input.actorRole !== 'faglig_leder'
  return saveProfile(tx, input, (before) => {
    if (self) {
      const allowed = canSaveOwnContact(before, input)
      if (!allowed.ok) return allowed
    }
    return ok({
      profile: {
        ...before,
        mobile: input.mobile,
        canEditContact: input.canEditContact ?? before.canEditContact,
      },
    })
  })
}

// "Ansettelse" (AC-8, AC-9). Saving "Sluttet" is the leaving.
export function saveTeacherEmployment(
  tx: Tx,
  input: CardWrite &
    TeacherEmploymentFields & {
      readonly version: number | undefined
      readonly today: string
    },
) {
  return saveProfile<EmploymentError>(tx, input, (before, target) =>
    employmentChange(actorOf(input), target, before, input, input.today),
  )
}

// "Undervisning" (AC-10).
export function saveTeacherTeaching(
  tx: Tx,
  input: CardWrite & {
    readonly version: number | undefined
    readonly tgk: boolean
    readonly tim: boolean
    readonly firstAid: boolean
  },
) {
  return saveProfile(tx, input, (before) =>
    ok({
      profile: {
        ...before,
        teachesTgk: input.tgk,
        teachesTim: input.tim,
        teachesFirstAid: input.firstAid,
      },
    }),
  )
}

// "Helseattest" (AC-7, spec 0023 AC-3): set, change, or remove the delivery date (no
// `deliveredOn`). Records `health_changed` or `health_removed`.
export async function saveTeacherHealth(
  tx: Tx,
  input: CardWrite & {
    readonly version: number | undefined
    readonly deliveredOn: string | undefined
    readonly today: string
  },
): Promise<
  Result<
    { readonly version: number | undefined },
    CardWriteError | 'invalid_date' | 'in_future'
  >
> {
  if (input.deliveredOn !== undefined) {
    const allowed = canRecordDoneOn(input.deliveredOn, input.today)
    if (!allowed.ok) return allowed
  }
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const [row] = await tx
    .select()
    .from(teacherHealth)
    .where(eq(teacherHealth.memberId, input.memberId))
  if (row?.deliveredOn === input.deliveredOn) {
    return ok({ version: row?.version })
  }
  if (!row && input.deliveredOn === undefined) return ok({ version: undefined })
  if (row?.version !== input.version) return err('stale')
  if (row && input.deliveredOn === undefined) {
    const removed = await tx
      .delete(teacherHealth)
      .where(
        and(
          eq(teacherHealth.id, row.id),
          eq(teacherHealth.version, row.version),
        ),
      )
      .returning({ id: teacherHealth.id })
    if (removed.length === 0) return err('stale')
    await recordEvents(tx, input, ['health_removed'])
    return ok({ version: undefined })
  }
  const deliveredOn = input.deliveredOn
  if (deliveredOn === undefined) return ok({ version: undefined })
  let version: number
  try {
    const [written] = row
      ? await tx
          .update(teacherHealth)
          .set({ deliveredOn })
          .where(
            and(
              eq(teacherHealth.id, row.id),
              eq(teacherHealth.version, row.version),
            ),
          )
          .returning({ version: teacherHealth.version })
      : await tx.transaction((sp) =>
          sp
            .insert(teacherHealth)
            .values({
              schoolId: input.schoolId,
              memberId: input.memberId,
              deliveredOn,
            })
            .returning({ version: teacherHealth.version }),
        )
    if (!written) return err('stale')
    version = written.version
  } catch (error) {
    if (
      mapConstraintError(error).constraint ===
      'teacher_health_school_id_member_id_unique'
    ) {
      return err('stale')
    }
    throw error
  }
  await recordEvents(tx, input, ['health_changed'])
  return ok({ version })
}

export type CompetenceError = CardWriteError | 'in_future' | 'invalid_date'

function competenceColumns(fields: TeacherCompetenceFields) {
  return {
    kind: fields.kind,
    description: fields.description ?? null,
    issuer: fields.issuer ?? null,
    validFrom: fields.validFrom,
    validTo: fields.validTo ?? null,
    note: fields.note ?? null,
  }
}

// "Legg til kompetanse" (AC-11). Records `competence_added`.
export async function addTeacherCompetence(
  tx: Tx,
  input: CardWrite & TeacherCompetenceFields & { readonly today: string },
): Promise<Result<{ readonly id: string }, CompetenceError>> {
  const allowed = canSaveCompetence(input, input.today)
  if (!allowed.ok) return allowed
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const [row] = await tx
    .insert(teacherCompetence)
    .values({
      schoolId: input.schoolId,
      memberId: input.memberId,
      ...competenceColumns(input),
    })
    .returning({ id: teacherCompetence.id })
  if (!row) throw new Error('teacher_competence insert returned no row')
  await recordEvents(tx, input, ['competence_added'])
  return ok({ id: row.id })
}

// The member a competence row belongs to, so the write locks and checks that member's card.
export async function competenceMemberId(
  tx: Tx,
  id: string,
): Promise<string | undefined> {
  const [row] = await tx
    .select({ memberId: teacherCompetence.memberId })
    .from(teacherCompetence)
    .where(eq(teacherCompetence.id, id))
  return row?.memberId
}

async function lockedCompetence(
  tx: Tx,
  input: CardWrite & { readonly id: string; readonly version: number },
) {
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const [row] = await tx
    .select()
    .from(teacherCompetence)
    .where(
      and(
        eq(teacherCompetence.id, input.id),
        eq(teacherCompetence.memberId, input.memberId),
      ),
    )
  if (!row || row.version !== input.version) return err('stale')
  return ok(row)
}

// "Endre" on a competence (AC-11). Records `competence_changed` when anything differs.
export async function saveTeacherCompetence(
  tx: Tx,
  input: CardWrite &
    TeacherCompetenceFields & {
      readonly id: string
      readonly version: number
      readonly today: string
    },
): Promise<Result<{ readonly version: number }, CompetenceError>> {
  const allowed = canSaveCompetence(input, input.today)
  if (!allowed.ok) return allowed
  const found = await lockedCompetence(tx, input)
  if (!found.ok) return found
  const row = found.value
  const after: CompetenceValues = {
    kind: input.kind,
    description: input.description,
    issuer: input.issuer,
    validFrom: input.validFrom,
    validTo: input.validTo,
    note: input.note,
  }
  if (!competenceChanged(competenceOf(row), after)) {
    return ok({ version: row.version })
  }
  const [written] = await tx
    .update(teacherCompetence)
    .set(competenceColumns(input))
    .where(
      and(
        eq(teacherCompetence.id, row.id),
        eq(teacherCompetence.version, row.version),
      ),
    )
    .returning({ version: teacherCompetence.version })
  if (!written) return err('stale')
  await recordEvents(tx, input, ['competence_changed'])
  return ok({ version: written.version })
}

// "Fjern" (AC-11): a row registered by mistake. Records `competence_removed`.
export async function removeTeacherCompetence(
  tx: Tx,
  input: CardWrite & { readonly id: string; readonly version: number },
): Promise<Result<void, CardWriteError>> {
  const found = await lockedCompetence(tx, input)
  if (!found.ok) return found
  const removed = await tx
    .delete(teacherCompetence)
    .where(
      and(
        eq(teacherCompetence.id, found.value.id),
        eq(teacherCompetence.version, found.value.version),
      ),
    )
    .returning({ id: teacherCompetence.id })
  if (removed.length === 0) return err('stale')
  await recordEvents(tx, input, ['competence_removed'])
  return ok()
}

// "Godkjenningsperioden slutter" (spec 0023, AC-1): set, change, or remove the end (no
// `periodEndsOn`). Records `approval_period_changed` or `approval_period_removed`.
export async function saveApprovalPeriod(
  tx: Tx,
  input: CardWrite & {
    readonly version: number | undefined
    readonly periodEndsOn: string | undefined
    readonly today: string
  },
): Promise<
  Result<
    { readonly version: number | undefined },
    CardWriteError | 'invalid_date'
  >
> {
  if (input.periodEndsOn !== undefined) {
    const allowed = canSetPeriodEnd(input.periodEndsOn, input.today)
    if (!allowed.ok) return allowed
  }
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const [row] = await tx
    .select()
    .from(teacherApprovalPeriod)
    .where(eq(teacherApprovalPeriod.memberId, input.memberId))
  if (row?.periodEndsOn === input.periodEndsOn) {
    return ok({ version: row?.version })
  }
  if (row?.version !== input.version) return err('stale')
  const periodEndsOn = input.periodEndsOn
  if (row && periodEndsOn === undefined) {
    const removed = await tx
      .delete(teacherApprovalPeriod)
      .where(
        and(
          eq(teacherApprovalPeriod.id, row.id),
          eq(teacherApprovalPeriod.version, row.version),
        ),
      )
      .returning({ id: teacherApprovalPeriod.id })
    if (removed.length === 0) return err('stale')
    await recordEvents(tx, input, ['approval_period_removed'])
    return ok({ version: undefined })
  }
  if (periodEndsOn === undefined) return ok({ version: undefined })
  let version: number
  try {
    const [written] = row
      ? await tx
          .update(teacherApprovalPeriod)
          .set({ periodEndsOn })
          .where(
            and(
              eq(teacherApprovalPeriod.id, row.id),
              eq(teacherApprovalPeriod.version, row.version),
            ),
          )
          .returning({ version: teacherApprovalPeriod.version })
      : await tx.transaction((sp) =>
          sp
            .insert(teacherApprovalPeriod)
            .values({
              schoolId: input.schoolId,
              memberId: input.memberId,
              periodEndsOn,
            })
            .returning({ version: teacherApprovalPeriod.version }),
        )
    if (!written) return err('stale')
    version = written.version
  } catch (error) {
    if (
      mapConstraintError(error).constraint ===
      'teacher_approval_period_school_id_member_id_unique'
    ) {
      return err('stale')
    }
    throw error
  }
  await recordEvents(tx, input, ['approval_period_changed'])
  return ok({ version })
}

export type ContinuingEducationError =
  | CardWriteError
  | 'invalid_date'
  | 'in_future'
  | 'duplicate'

// "Registrer fullført del" (spec 0023, AC-5): one new row. The same part on the same day twice
// is `duplicate`. Records `continuing_education_added`, never the part or the date (AC-16).
export async function addContinuingEducation(
  tx: Tx,
  input: CardWrite & {
    readonly part: ContinuingEducationPart
    readonly completedOn: string
    readonly today: string
  },
): Promise<Result<{ readonly id: string }, ContinuingEducationError>> {
  const allowed = canRecordDoneOn(input.completedOn, input.today)
  if (!allowed.ok) return allowed
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  let id: string
  try {
    const [row] = await tx.transaction((sp) =>
      sp
        .insert(teacherContinuingEducation)
        .values({
          schoolId: input.schoolId,
          memberId: input.memberId,
          part: input.part,
          completedOn: input.completedOn,
        })
        .returning({ id: teacherContinuingEducation.id }),
    )
    if (!row)
      throw new Error('teacher_continuing_education insert returned no row')
    id = row.id
  } catch (error) {
    if (
      mapConstraintError(error).constraint ===
      'teacher_continuing_education_part_day_unique'
    ) {
      return err('duplicate')
    }
    throw error
  }
  await recordEvents(tx, input, ['continuing_education_added'])
  return ok({ id })
}

// "Fjern" on a part row typed by mistake (spec 0023, AC-5). A row already gone is `stale`.
// Records `continuing_education_removed`.
export async function removeContinuingEducation(
  tx: Tx,
  input: CardWrite & { readonly id: string },
): Promise<Result<void, CardWriteError>> {
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const removed = await tx
    .delete(teacherContinuingEducation)
    .where(
      and(
        eq(teacherContinuingEducation.id, input.id),
        eq(teacherContinuingEducation.memberId, input.memberId),
      ),
    )
    .returning({ id: teacherContinuingEducation.id })
  if (removed.length === 0) return err('stale')
  await recordEvents(tx, input, ['continuing_education_removed'])
  return ok()
}
