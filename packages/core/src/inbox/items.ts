import type { MemberActor } from '../access/actor.ts'
import { inAudience } from '../access/case.ts'
import { daysLeft, isOverdue } from '../cases/due.ts'
import {
  type CaseTypeRegistry,
  caseReference,
  caseTypeOf,
} from '../cases/registry.ts'
import type { Audience, CaseStage, Severity } from '../cases/values.ts'
import type { DeputyArea } from '../tenancy/values.ts'

// One open case as the inbox reads it (spec 0007): the spine, the reporter, and when it entered
// its current stage.
export type InboxCase = {
  readonly id: string
  readonly type: string
  readonly number: number
  readonly title: string
  readonly stage: CaseStage
  readonly step: string
  readonly severity?: Severity
  readonly classCode?: string
  readonly classLabel?: string
  readonly area?: DeputyArea
  readonly audience: Audience
  readonly dueOn?: string
  readonly ownerMemberId: string
  readonly reporterMemberId?: string
  // A member with no name (invited, anonymised) has none.
  readonly reporterName?: string
  readonly createdAt: Date
  // The newest step_changed or reopened, else createdAt.
  readonly stepChangedAt: Date
}

export const inboxGroups = ['forfalt', 'snart', 'venter', 'planlagt'] as const
export type InboxGroup = (typeof inboxGroups)[number]

export type InboxBadge =
  | { readonly kind: 'overdue'; readonly tone: 'danger'; readonly days: number }
  | {
      readonly kind: 'due'
      readonly tone: 'warning'
      readonly dueOn: string
      readonly today: boolean
    }
  | { readonly kind: 'new'; readonly tone: 'info' }
  | { readonly kind: 'handling'; readonly tone: 'neutral' }

export type InboxReason =
  // A new case the viewer owns, or one nobody has taken yet (the viewer leads but does not own it).
  | {
      readonly kind: 'new_mine' | 'new_unowned'
      readonly reporterName?: string
      readonly at: Date
    }
  | { readonly kind: 'handling'; readonly at: Date }

export type InboxItem = {
  readonly caseId: string
  readonly reference: string
  readonly kind: string
  readonly classLabel?: string
  readonly title: string
  readonly group: InboxGroup
  readonly badge: InboxBadge
  readonly reason: InboxReason
  readonly action: 'vurder' | 'behandle'
}

export type InboxViewer = Pick<MemberActor, 'memberId' | 'role' | 'deputyAreas'>

const soonDays = 7

const severityRank: Record<Severity | 'none', number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
}

function isOpen(stage: CaseStage): boolean {
  return stage === 'new' || stage === 'in_progress'
}

// AC-3: every open case the viewer owns, and for a faglig leder or deputy lead every new case
// they may read but neither own nor reported. The database already left out what they may not read.
export function picksCase(c: InboxCase, viewer: InboxViewer): boolean {
  if (!isOpen(c.stage)) return false
  if (c.ownerMemberId === viewer.memberId) return true
  return (
    leadsInbox(viewer.role) &&
    c.stage === 'new' &&
    c.reporterMemberId !== viewer.memberId
  )
}

export function leadsInbox(role: InboxViewer['role']): boolean {
  return role === 'faglig_leder' || role === 'deputy_lead'
}

function groupOf(c: InboxCase, now: Date): InboxGroup {
  if (c.dueOn !== undefined) {
    if (isOverdue(c.dueOn, now)) return 'forfalt'
    if (daysLeft(c.dueOn, now) <= soonDays) return 'snart'
  }
  return c.stage === 'new' ? 'venter' : 'planlagt'
}

function badgeOf(c: InboxCase, group: InboxGroup, now: Date): InboxBadge {
  if (group === 'forfalt' && c.dueOn !== undefined) {
    return { kind: 'overdue', tone: 'danger', days: -daysLeft(c.dueOn, now) }
  }
  if (group === 'snart' && c.dueOn !== undefined) {
    return {
      kind: 'due',
      tone: 'warning',
      dueOn: c.dueOn,
      today: daysLeft(c.dueOn, now) === 0,
    }
  }
  return c.stage === 'new'
    ? { kind: 'new', tone: 'info' }
    : { kind: 'handling', tone: 'neutral' }
}

// The reporter's name only for someone who reads the case's people (the type's `peopleReaders`).
function reasonOf(
  c: InboxCase,
  viewer: InboxViewer,
  types: CaseTypeRegistry | undefined,
): InboxReason {
  if (c.stage !== 'new') return { kind: 'handling', at: c.stepChangedAt }
  const actor: MemberActor = { kind: 'member', access: 'full', ...viewer }
  const readsPeople = inAudience(
    actor,
    {
      type: c.type,
      ownerMemberId: c.ownerMemberId,
      audience: c.audience,
      area: c.area,
      people: c.reporterMemberId
        ? [{ memberId: c.reporterMemberId, role: 'reporter' }]
        : [],
    },
    caseTypeOf(c.type, types).peopleReaders,
  )
  return {
    kind: c.ownerMemberId === viewer.memberId ? 'new_mine' : 'new_unowned',
    reporterName: readsPeople ? c.reporterName : undefined,
    at: c.createdAt,
  }
}

type Ranked = { readonly item: InboxItem; readonly source: InboxCase }

function compare(a: Ranked, b: Ranked): number {
  const severity =
    severityRank[a.source.severity ?? 'none'] -
    severityRank[b.source.severity ?? 'none']
  if (severity !== 0) return severity
  const dueA = a.source.dueOn
  const dueB = b.source.dueOn
  if (dueA !== dueB) {
    if (dueA === undefined) return 1
    if (dueB === undefined) return -1
    return dueA < dueB ? -1 : 1
  }
  if (a.source.number !== b.source.number) {
    return b.source.number - a.source.number
  }
  return a.source.id < b.source.id ? 1 : a.source.id > b.source.id ? -1 : 0
}

// Picks, groups, ranks and describes the inbox (spec 0007, AC-3 to AC-5). Groups come in the
// order of `inboxGroups`; within one, severity, then the earliest due date, then the newest case.
export function inboxItems(
  cases: readonly InboxCase[],
  input: {
    readonly viewer: InboxViewer
    readonly now: Date
    readonly types?: CaseTypeRegistry
  },
): readonly InboxItem[] {
  const { viewer, now, types } = input
  const ranked = cases
    .filter((c) => picksCase(c, viewer))
    .map((c): Ranked => {
      const group = groupOf(c, now)
      return {
        source: c,
        item: {
          caseId: c.id,
          reference: caseReference(c.type, c.number, types),
          kind: c.type,
          classLabel: c.classLabel,
          title: c.title,
          group,
          badge: badgeOf(c, group, now),
          reason: reasonOf(c, viewer, types),
          action: c.stage === 'new' ? 'vurder' : 'behandle',
        },
      }
    })
  return inboxGroups.flatMap((group) =>
    ranked
      .filter((r) => r.item.group === group)
      .sort(compare)
      .map((r) => r.item),
  )
}
