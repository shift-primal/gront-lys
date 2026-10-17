import {
  areaClasses,
  authorisationState,
  deputyEligibility,
  type EmploymentStatus,
  isActiveAuthorisation,
  roleAfterAreas,
} from '@gront-lys/core/people'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  type DeputyArea,
  deputyAreas,
  type LeaderContext,
  type MemberRole,
  type MemberStatus,
  memberTransition,
} from '@gront-lys/core/tenancy'
import { and, asc, count, eq, isNotNull, isNull } from 'drizzle-orm'
import { readAuthorisations } from './authorisations.ts'
import { mapConstraintError } from './errors.ts'
import { lockLeaderContext, memberColumns } from './member.ts'
import { recordMemberEvent } from './people-admin.ts'
import {
  classOffered,
  deputyAreaAssignment,
  licenceClass,
  member,
  teacherProfile,
} from './schema/index.ts'
import { findCardMember } from './teachers.ts'
import type { Tx } from './tenancy.ts'

// Deputy areas on the teacher card (spec 0015, AC-8 to AC-11), on the app role inside
// `withSchool`. Every member reads the areas (case visibility needs them); only the active
// faglig leder writes, as the policies insist. Each write takes the school lock, re-checks the
// rules under it, ends or inserts the area rows, then moves each member whose role must follow
// the areas, recording every `member_event` in the same transaction.

export type AreaHolder = {
  readonly assignmentId: string
  readonly memberId: string
  readonly assignedOn: string
  readonly givenName: string | undefined
  readonly familyName: string | undefined
}

export type DeputySection = {
  // In the spec's order: MC, AM146, Traktor.
  readonly areas: readonly {
    readonly area: DeputyArea
    // The area's classes the school offers today, in class order (AC-9).
    readonly offeredClasses: readonly string[]
    readonly holder: AreaHolder | undefined
  }[]
  // This member's ended assignments, newest first (AC-8, "Tidligere").
  readonly history: readonly {
    readonly id: string
    readonly area: DeputyArea
    readonly assignedOn: string
    readonly endedOn: string
  }[]
  // The classes in which the member and the faglig leder hold an active authorisation (AC-6).
  readonly memberActiveClasses: readonly string[]
  readonly leaderActiveClasses: readonly string[]
}

// The member's active classes today: a `valid` or `expiring` row, on a member who has not left
// or been deactivated.
async function activeClasses(
  tx: Tx,
  memberId: string,
  status: MemberStatus,
  today: string,
): Promise<readonly string[]> {
  const [rows, [profile]] = await Promise.all([
    readAuthorisations(tx, memberId),
    tx
      .select({ employmentStatus: teacherProfile.employmentStatus })
      .from(teacherProfile)
      .where(eq(teacherProfile.memberId, memberId)),
  ])
  const employment: { readonly employmentStatus: EmploymentStatus } = {
    employmentStatus: profile?.employmentStatus ?? 'active',
  }
  return rows
    .filter((row) =>
      isActiveAuthorisation(
        authorisationState(row, row.checks, today),
        { status },
        employment,
      ),
    )
    .map((row) => row.classCode)
}

async function offeredByArea(tx: Tx) {
  const [classes, offered] = await Promise.all([
    tx
      .select({ code: licenceClass.code, deputyArea: licenceClass.deputyArea })
      .from(licenceClass)
      .orderBy(asc(licenceClass.sortOrder)),
    tx
      .select({ code: classOffered.classCode })
      .from(classOffered)
      .where(isNull(classOffered.removedOn)),
  ])
  const shaped = classes.map((c) => ({
    code: c.code,
    deputyArea: c.deputyArea ?? undefined,
  }))
  const codes = offered.map((o) => o.code)
  return (area: DeputyArea) => areaClasses(area, shaped, codes)
}

async function currentHolders(
  tx: Tx,
): Promise<ReadonlyMap<string, AreaHolder>> {
  const rows = await tx
    .select({
      assignmentId: deputyAreaAssignment.id,
      area: deputyAreaAssignment.area,
      memberId: deputyAreaAssignment.memberId,
      assignedOn: deputyAreaAssignment.assignedOn,
      givenName: member.givenName,
      familyName: member.familyName,
    })
    .from(deputyAreaAssignment)
    .innerJoin(
      member,
      and(
        eq(member.schoolId, deputyAreaAssignment.schoolId),
        eq(member.id, deputyAreaAssignment.memberId),
      ),
    )
    .where(isNull(deputyAreaAssignment.endedOn))
  return new Map(
    rows.map((r) => [
      r.area,
      {
        assignmentId: r.assignmentId,
        memberId: r.memberId,
        assignedOn: r.assignedOn,
        givenName: r.givenName ?? undefined,
        familyName: r.familyName ?? undefined,
      },
    ]),
  )
}

// The card's "Faglig medansvarlig" section (AC-8, AC-9). The leader's own authorisations are read
// only when the leader reads (`leaderId`), for the hint that the school needs no deputy.
export async function readDeputySection(
  tx: Tx,
  input: {
    readonly memberId: string
    readonly memberStatus: MemberStatus
    readonly leaderId: string | undefined
    readonly today: string
  },
): Promise<DeputySection> {
  const [classesOf, holders, history, memberActive, leaderActive] =
    await Promise.all([
      offeredByArea(tx),
      currentHolders(tx),
      tx
        .select({
          id: deputyAreaAssignment.id,
          area: deputyAreaAssignment.area,
          assignedOn: deputyAreaAssignment.assignedOn,
          endedOn: deputyAreaAssignment.endedOn,
        })
        .from(deputyAreaAssignment)
        .where(
          and(
            eq(deputyAreaAssignment.memberId, input.memberId),
            isNotNull(deputyAreaAssignment.endedOn),
          ),
        ),
      activeClasses(tx, input.memberId, input.memberStatus, input.today),
      input.leaderId
        ? activeClasses(tx, input.leaderId, 'active', input.today)
        : Promise.resolve([]),
    ])
  return {
    areas: deputyAreas.map((area) => ({
      area,
      offeredClasses: classesOf(area),
      holder: holders.get(area),
    })),
    history: history
      .flatMap((h) => (h.endedOn ? [{ ...h, endedOn: h.endedOn }] : []))
      .sort(
        (a, b) =>
          b.endedOn.localeCompare(a.endedOn) ||
          b.assignedOn.localeCompare(a.assignedOn),
      ),
    memberActiveClasses: memberActive,
    leaderActiveClasses: leaderActive,
  }
}

type AreaWrite = {
  readonly schoolId: string
  readonly actorMemberId: string
  readonly now: Date
  readonly today: string
}

export type AssignDeputyAreaError =
  | 'not_found'
  | 'stale'
  | 'member_deactivated'
  | 'not_allowed'
  | 'not_eligible'

// "Tildel" (AC-10): under the school lock, re-checks eligibility (AC-9) and the holder the page
// loaded; ends the other holder's row (and makes them a teacher when it was their last area);
// inserts the new row with the leader's practice confirmation; makes a teacher a deputy.
export async function assignDeputyArea(
  tx: Tx,
  input: AreaWrite & {
    readonly memberId: string
    readonly area: DeputyArea
    readonly expectedHolderId: string | undefined
  },
): Promise<Result<void, AssignDeputyAreaError>> {
  const leaders = await lockLeaderContext(tx, input)
  if (!leaders.ok) return leaders
  const target = await findCardMember(tx, input.memberId)
  if (!target) return err('not_found')
  if (target.status === 'deactivated') return err('member_deactivated')
  const holder = (await currentHolders(tx)).get(input.area)
  if (holder?.memberId !== input.expectedHolderId) return err('stale')
  if (holder?.memberId === target.id) return err('stale')
  const [[profile], active, classesOf] = await Promise.all([
    tx
      .select({ employmentStatus: teacherProfile.employmentStatus })
      .from(teacherProfile)
      .where(eq(teacherProfile.memberId, target.id)),
    activeClasses(tx, target.id, target.status, input.today),
    offeredByArea(tx),
  ])
  const eligible = deputyEligibility(
    target,
    { employmentStatus: profile?.employmentStatus ?? 'active' },
    active,
    classesOf(input.area),
  )
  // The card shows the reason before "Tildel"; here it only means something changed meanwhile.
  if (!eligible.ok) {
    return err(
      eligible.error === 'not_allowed' ? 'not_allowed' : 'not_eligible',
    )
  }
  // One savepoint, so a parallel assign that won the area leaves nothing of this one behind.
  try {
    await tx.transaction(async (sp) => {
      if (holder) {
        await sp
          .update(deputyAreaAssignment)
          .set({ endedOn: input.today })
          .where(eq(deputyAreaAssignment.id, holder.assignmentId))
        await recordMemberEvent(sp, {
          ...input,
          memberId: holder.memberId,
          kind: 'deputy_area_ended',
        })
        await followAreas(sp, input, leaders.value, holder.memberId)
      }
      await sp.insert(deputyAreaAssignment).values({
        schoolId: input.schoolId,
        area: input.area,
        memberId: target.id,
        assignedOn: input.today,
        practiceConfirmedByMemberId: input.actorMemberId,
      })
      await recordMemberEvent(sp, {
        ...input,
        memberId: target.id,
        kind: 'deputy_area_assigned',
      })
      await followAreas(sp, input, leaders.value, target.id)
    })
  } catch (error) {
    if (mapConstraintError(error).constraint === 'deputy_area_one_current') {
      return err('stale')
    }
    throw error
  }
  return ok()
}

// "Avslutt" on a held area (AC-11): ends it today; the member becomes a teacher when it was
// their last area. Cases are not changed.
export async function endDeputyArea(
  tx: Tx,
  input: AreaWrite & { readonly assignmentId: string },
): Promise<Result<void, 'not_found' | 'stale'>> {
  const leaders = await lockLeaderContext(tx, input)
  if (!leaders.ok) return leaders
  const [row] = await tx
    .select()
    .from(deputyAreaAssignment)
    .where(eq(deputyAreaAssignment.id, input.assignmentId))
    .for('update')
  if (!row) return err('not_found')
  if (row.endedOn !== null) return err('stale')
  await tx
    .update(deputyAreaAssignment)
    .set({ endedOn: input.today })
    .where(eq(deputyAreaAssignment.id, row.id))
  await recordMemberEvent(tx, {
    ...input,
    memberId: row.memberId,
    kind: 'deputy_area_ended',
  })
  await followAreas(tx, input, leaders.value, row.memberId)
  return ok()
}

// The member whose assignment the end names, so the server function checks that member's card.
export async function deputyAreaMemberId(
  tx: Tx,
  assignmentId: string,
): Promise<string | undefined> {
  const [row] = await tx
    .select({ memberId: deputyAreaAssignment.memberId })
    .from(deputyAreaAssignment)
    .where(eq(deputyAreaAssignment.id, assignmentId))
  return row?.memberId
}

// AC-10, AC-11: the role follows the member's current areas, through core's `areaRole`, with its
// `role_changed` event. A leader or office member is never moved.
async function followAreas(
  tx: Tx,
  input: AreaWrite,
  leaders: LeaderContext,
  memberId: string,
): Promise<void> {
  const [[row], [held]] = await Promise.all([
    tx.select().from(member).where(eq(member.id, memberId)),
    tx
      .select({ n: count() })
      .from(deputyAreaAssignment)
      .where(
        and(
          eq(deputyAreaAssignment.memberId, memberId),
          isNull(deputyAreaAssignment.endedOn),
        ),
      ),
  ])
  if (!row) return
  const to = roleAfterAreas(row.role, held?.n ?? 0)
  if (to === 'unchanged') return
  const change = memberTransition(
    {
      id: row.id,
      role: row.role,
      status: row.status,
      userId: row.userId ?? undefined,
      invitedByMemberId: row.invitedByMemberId ?? undefined,
      deactivatedAt: row.deactivatedAt ?? undefined,
      anonymisedAt: row.anonymisedAt ?? undefined,
    },
    { kind: 'areaRole', to },
    leaders,
  )
  // A holder who is no longer active keeps the role; the people page refuses to deactivate a
  // holder (AC-11), so this only happens to rows made before that rule.
  if (!change.ok) return
  await tx
    .update(member)
    .set(memberColumns(change.value))
    .where(eq(member.id, row.id))
  await recordMemberEvent(tx, {
    ...input,
    memberId: row.id,
    kind: 'role_changed',
    fromRole: row.role as MemberRole,
    toRole: to,
  })
}
