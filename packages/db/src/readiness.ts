import type {
  CompetencePeriod,
  ContinuingEducationRow,
} from '@gront-lys/core/people'
import type { ReadinessFacts, ReadinessMember } from '@gront-lys/core/readiness'
import type { DeputyArea } from '@gront-lys/core/tenancy'
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm'
import {
  type AuthorisationRow,
  readAuthorisationsOf,
} from './authorisations.ts'
import { readChangeNoticeFacts } from './change-notice.ts'
import { planLineMembers } from './plans.ts'
import {
  deputyAreaAssignment,
  licenceClass,
  member,
  teacherApprovalPeriod,
  teacherCompetence,
  teacherContinuingEducation,
  teacherProfile,
} from './schema/index.ts'
import { listOfferedClasses, type OfferedClass } from './school-info.ts'
import type { Tx } from './tenancy.ts'

// The facts the readiness board computes over (spec 0022), on the app role for the faglig leder,
// who reads every row of these tables. A fixed number of reads, none per member (AC-12). `year`
// is the current Oslo year, whose annual plan lines the board reads (spec 0025, AC-14). `notice`
// asks for the change notice's lines on `today` (spec 0038, AC-13), through the same read as its
// page; only the faglig leder may read it, so another viewer leaves it out.

export type ReadinessRead = {
  readonly facts: ReadinessFacts
  // What the board shows beside the codes: class labels, names, the rows the fix dialogs need.
  readonly labels: ReadonlyMap<string, string>
  readonly names: ReadonlyMap<
    string,
    {
      readonly givenName: string | undefined
      readonly familyName: string | undefined
    }
  >
  readonly offered: readonly OfferedClass[]
  readonly authorisations: ReadonlyMap<string, AuthorisationRow>
}

export async function readReadinessFacts(
  tx: Tx,
  input: {
    readonly year: number
    readonly notice?: { readonly schoolId: string; readonly today: string }
  },
): Promise<ReadinessRead> {
  const classes = await tx
    .select({
      code: licenceClass.code,
      label: licenceClass.label,
      sortOrder: licenceClass.sortOrder,
      deputyArea: licenceClass.deputyArea,
    })
    .from(licenceClass)
    .orderBy(asc(licenceClass.sortOrder))
  const offered = (await listOfferedClasses(tx)).filter(
    (c) => c.removedOn === undefined,
  )
  // Office members hold no card or authorisation (spec 0013), so they are left out here.
  const members = await tx
    .select({
      id: member.id,
      role: member.role,
      status: member.status,
      givenName: member.givenName,
      familyName: member.familyName,
      employmentStatus: teacherProfile.employmentStatus,
      teachesFirstAid: teacherProfile.teachesFirstAid,
      approvalPeriodStartsOn: teacherApprovalPeriod.periodStartsOn,
      approvalPeriodEndsOn: teacherApprovalPeriod.periodEndsOn,
    })
    .from(member)
    .leftJoin(
      teacherProfile,
      and(
        eq(teacherProfile.schoolId, member.schoolId),
        eq(teacherProfile.memberId, member.id),
      ),
    )
    .leftJoin(
      teacherApprovalPeriod,
      and(
        eq(teacherApprovalPeriod.schoolId, member.schoolId),
        eq(teacherApprovalPeriod.memberId, member.id),
      ),
    )
    .where(ne(member.role, 'office'))
    // The board lists people by family name within a tone (AC-6); the core sort keeps this order.
    .orderBy(
      asc(sql`${member.familyName} collate "nb-NO-x-icu"`),
      asc(sql`${member.givenName} collate "nb-NO-x-icu"`),
      asc(member.id),
    )
  const competences = await tx
    .select({
      memberId: teacherCompetence.memberId,
      kind: teacherCompetence.kind,
      validFrom: teacherCompetence.validFrom,
      validTo: teacherCompetence.validTo,
    })
    .from(teacherCompetence)
  // Spec 0023: every completed etterutdanning part; core decides which ones count.
  const parts = await tx
    .select({
      id: teacherContinuingEducation.id,
      memberId: teacherContinuingEducation.memberId,
      part: teacherContinuingEducation.part,
      completedOn: teacherContinuingEducation.completedOn,
    })
    .from(teacherContinuingEducation)
  const authorisationsOf = await readAuthorisationsOf(
    tx,
    members.map((m) => m.id),
  )
  const holders = await tx
    .select({
      area: deputyAreaAssignment.area,
      memberId: deputyAreaAssignment.memberId,
    })
    .from(deputyAreaAssignment)
    .where(isNull(deputyAreaAssignment.endedOn))
  const planned = await planLineMembers(tx, input.year)
  const notice = input.notice
    ? await readChangeNoticeFacts(tx, input.notice)
    : undefined

  const competencesOf = new Map<string, CompetencePeriod[]>()
  for (const c of competences) {
    const list = competencesOf.get(c.memberId) ?? []
    list.push({
      kind: c.kind,
      validFrom: c.validFrom,
      validTo: c.validTo ?? undefined,
    })
    competencesOf.set(c.memberId, list)
  }
  const partsOf = new Map<string, ContinuingEducationRow[]>()
  for (const p of parts) {
    const list = partsOf.get(p.memberId) ?? []
    list.push({ id: p.id, part: p.part, completedOn: p.completedOn })
    partsOf.set(p.memberId, list)
  }
  const readinessMembers: ReadinessMember[] = members.map((m) => ({
    id: m.id,
    role: m.role,
    status: m.status,
    employmentStatus: m.employmentStatus ?? 'active',
    teachesFirstAid: m.teachesFirstAid ?? false,
    approvalPeriod:
      m.approvalPeriodStartsOn && m.approvalPeriodEndsOn
        ? { startsOn: m.approvalPeriodStartsOn, endsOn: m.approvalPeriodEndsOn }
        : undefined,
    continuingEducation: partsOf.get(m.id) ?? [],
    competences: competencesOf.get(m.id) ?? [],
    authorisations: (authorisationsOf.get(m.id) ?? []).map((a) => ({
      id: a.id,
      classCode: a.classCode,
      version: a.version,
      endedOn: a.endedOn,
      specialEducationOn: a.specialEducationOn,
      checks: a.checks,
    })),
  }))
  const areaHolders: Partial<Record<DeputyArea, string>> = {}
  for (const h of holders) areaHolders[h.area] = h.memberId

  return {
    facts: {
      licenceClasses: classes.map((c) => ({
        code: c.code,
        sortOrder: c.sortOrder,
        deputyArea: c.deputyArea ?? undefined,
      })),
      offered: offered.map((c) => ({
        code: c.code,
        teaConfirmedOn: c.teaConfirmedOn,
      })),
      members: readinessMembers,
      areaHolders,
      planLineMembers: planned,
      notice:
        notice === undefined
          ? undefined
          : notice.started
            ? { started: true, pending: notice.pending }
            : { started: false },
    },
    labels: new Map(classes.map((c) => [c.code, c.label])),
    names: new Map(
      members.map((m) => [
        m.id,
        {
          givenName: m.givenName ?? undefined,
          familyName: m.familyName ?? undefined,
        },
      ]),
    ),
    offered,
    authorisations: new Map(
      [...authorisationsOf.values()].flat().map((a) => [a.id, a]),
    ),
  }
}
