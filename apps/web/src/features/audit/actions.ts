import {
  type AuditFilter,
  type AuditSource,
  auditPageSize,
  auditRange,
  auditRetentionYears,
  decodeAuditCursor,
  encodeAuditCursor,
  logSources,
  nextDeletionDay,
  roleAt,
} from '@gront-lys/core/audit'
import { caseReference } from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import type { MemberRole } from '@gront-lys/core/tenancy'
import {
  type AuditEntryRow,
  type AuditPageFacts,
  auditPageFacts,
  auditPeople,
  listAuditEntries,
  oldestAuditAt,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// Who did it (spec 0016, AC-3): a member with their role at the time (none once anonymised),
// support, or the app itself.
export type AuditActor =
  | {
      readonly kind: 'member'
      readonly name?: string
      readonly role?: MemberRole
    }
  | { readonly kind: 'support' }
  | { readonly kind: 'system' }

// What it concerns (AC-1): a person (linked to their teacher card when they have one), a case, a
// printed plan or the approvals (spec 0036, AC-16), the change notice (spec 0038), or the school.
// A person with no name is anonymised and reads "Slettet bruker".
export type AuditObject =
  | {
      readonly kind: 'person'
      readonly memberId: string
      readonly name?: string
      readonly hasCard: boolean
    }
  | {
      readonly kind: 'case'
      readonly type: string
      readonly number: number
      readonly reference: string
    }
  | { readonly kind: 'plan'; readonly year: number }
  | { readonly kind: 'approvals' }
  // The change notice letter (spec 0038, AC-20), and a reprint's send day.
  | { readonly kind: 'notice'; readonly sentOn?: string }
  | { readonly kind: 'school' }

export type AuditLine = {
  readonly key: string
  readonly at: string
  readonly source: AuditSource
  readonly kind: string
  readonly actor: AuditActor
  readonly object: AuditObject
  // A case printout with the internal notes.
  readonly withNotes?: boolean
  readonly fromRole?: MemberRole
  readonly toRole?: MemberRole
}

export type AuditLogPage = {
  // The filters as applied: a malformed value or a person who is not one of `people` is dropped.
  readonly filter: Omit<AuditFilter, 'cursor'>
  // "Til" before "Fra" (AC-4): the page says so and lists nothing.
  readonly rangeReversed: boolean
  // The "Person" filter's choices.
  readonly people: readonly { readonly id: string; readonly name: string }[]
  readonly entries: readonly AuditLine[]
  readonly newerCursor?: string
  readonly olderCursor?: string
  // The oldest change and the oldest read, and the day each is deleted by (AC-10), as YYYY-MM-DD
  // Oslo days; each absent when there is none.
  readonly retention: {
    readonly changes?: RetentionDays
    readonly reads?: RetentionDays
  }
}

export type RetentionDays = {
  readonly oldestDay: string
  readonly deletesBy: string
}

function retentionDays(
  oldest: Date | undefined,
  years: number,
): RetentionDays | undefined {
  return oldest
    ? { oldestDay: osloDay(oldest), deletesBy: nextDeletionDay(oldest, years) }
    : undefined
}

const cardRoles: readonly MemberRole[] = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
]

function fullName(m: {
  readonly givenName?: string
  readonly familyName?: string
}): string | undefined {
  const name = [m.givenName, m.familyName].filter(Boolean).join(' ')
  return name || undefined
}

function actorOf(e: AuditEntryRow, facts: AuditPageFacts): AuditActor {
  if (e.actorKind === 'support') return { kind: 'support' }
  if (e.actorKind === 'system' || !e.actorMemberId) return { kind: 'system' }
  const member = facts.members.get(e.actorMemberId)
  if (!member || member.anonymised) return { kind: 'member' }
  return {
    kind: 'member',
    name: fullName(member),
    role: roleAt(member.role, facts.roleChanges.get(member.id) ?? [], e.at),
  }
}

function objectOf(e: AuditEntryRow, facts: AuditPageFacts): AuditObject {
  if (e.kind === 'approvals_printed') return { kind: 'approvals' }
  if (e.kind === 'change_notice_printed') {
    const sentAt = e.noticeId ? facts.noticesSentAt.get(e.noticeId) : undefined
    return sentAt
      ? { kind: 'notice', sentOn: osloDay(sentAt) }
      : { kind: 'notice' }
  }
  const year = e.planId ? facts.planYears.get(e.planId) : undefined
  if (year !== undefined) return { kind: 'plan', year }
  if (e.caseId) {
    const found = facts.cases.get(e.caseId)
    if (found) {
      return {
        kind: 'case',
        type: found.type,
        number: found.number,
        reference: caseReference(found.type, found.number),
      }
    }
  }
  if (e.subjectMemberId) {
    const member = facts.members.get(e.subjectMemberId)
    const anonymised = !member || member.anonymised
    return {
      kind: 'person',
      memberId: e.subjectMemberId,
      name: anonymised ? undefined : fullName(member),
      hasCard: !anonymised && cardRoles.includes(member.role),
    }
  }
  return { kind: 'school' }
}

// The "Logg" page (spec 0016, AC-1 to AC-4): one page of the school log, newest first and
// filtered, with the names, roles and case references it needs. Only the active faglig leder
// reaches it.
export async function listAuditLogAction(
  ctx: SchoolHandlerContext<AuditFilter>,
): Promise<{ readonly ok: true; readonly value: AuditLogPage }> {
  const { cursor: cursorText, ...asked } = ctx.data
  const people = await auditPeople(ctx.tx)
  const filter = {
    ...asked,
    person: people.some((p) => p.id === asked.person)
      ? asked.person
      : undefined,
  }
  const oldest = await oldestAuditAt(ctx.tx, ctx.scope.schoolId)
  const changes = retentionDays(oldest.changes, auditRetentionYears.changes)
  const reads = retentionDays(oldest.reads, auditRetentionYears.reads)
  const retention = {
    ...(changes ? { changes } : {}),
    ...(reads ? { reads } : {}),
  }
  const range = auditRange(filter)
  if (!range.ok) {
    return {
      ok: true,
      value: { filter, rangeReversed: true, people, entries: [], retention },
    }
  }
  const page = await listAuditEntries(ctx.tx, {
    schoolId: ctx.scope.schoolId,
    sources: logSources(filter),
    person: filter.person,
    ...range.value,
    cursor: cursorText ? decodeAuditCursor(cursorText) : undefined,
    limit: auditPageSize,
  })
  const facts = await auditPageFacts(ctx.tx, page.entries)
  return {
    ok: true,
    value: {
      filter,
      rangeReversed: false,
      people,
      entries: page.entries.map((e) => ({
        key: `${e.source}-${e.id}`,
        at: e.at,
        source: e.source,
        kind: e.kind,
        actor: actorOf(e, facts),
        object: objectOf(e, facts),
        withNotes: e.withNotes,
        fromRole: e.fromRole,
        toRole: e.toRole,
      })),
      newerCursor: page.newer ? encodeAuditCursor(page.newer) : undefined,
      olderCursor: page.older ? encodeAuditCursor(page.older) : undefined,
      retention,
    },
  }
}
