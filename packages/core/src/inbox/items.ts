import type { AccessActor, MemberActor } from '../access/actor.ts'
import { type CaseTarget, inAudience } from '../access/case.ts'
import { daysLeft, isOverdue } from '../cases/due.ts'
import { receiptDays } from '../cases/minutes-receipts.ts'
import {
  type CaseTypeRegistry,
  caseReference,
  caseTypeOf,
} from '../cases/registry.ts'
import { teaBackfillShown } from '../cases/tea-backfill.ts'
import type {
  Audience,
  CasePersonRole,
  CaseStage,
  Severity,
} from '../cases/values.ts'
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
  // The viewer's own places on the case (`case_person` roles), for the step rule (spec 0019,
  // AC-8): the controller of a follow up in control.
  readonly viewerRoles: readonly CasePersonRole[]
  // When the case last closed; none while open (spec 0020, AC-12).
  readonly closedAt?: Date
  // A meeting's current `minutes` version, none while unsaved, and the highest version the viewer
  // confirmed reading, none when they never did (AC-11, AC-12).
  readonly minutesVersion?: number
  readonly minutesReadVersion?: number
  // A TEA deviation's `report.registrationType` (spec 0021, AC-5), the one report value the inbox
  // reads; core shows "Etterregistrering" from it only to a viewer who reads `report`.
  readonly registrationType?: string
}

// "Til kontroll" (spec 0019, AC-8) has its own group, before the cases waiting to be assessed.
// "Bekreft referat" and "Invitert til møte" (spec 0020, AC-12) each have theirs: a receipt asks
// something of the viewer, an invitation only tells them.
export const inboxGroups = [
  'forfalt',
  'snart',
  'kontroll',
  'referat',
  'venter',
  'invitert',
  'planlagt',
] as const
export type InboxGroup = (typeof inboxGroups)[number]

export type InboxBadge =
  | { readonly kind: 'overdue'; readonly tone: 'danger'; readonly days: number }
  | {
      readonly kind: 'due'
      readonly tone: 'warning'
      readonly dueOn: string
      readonly today: boolean
      // Calendar days left in Europe/Oslo, 0 today: a TEA deviation's chip counts them (spec
      // 0021, AC-5).
      readonly days: number
    }
  | { readonly kind: 'new'; readonly tone: 'info' }
  | { readonly kind: 'handling'; readonly tone: 'neutral' }
  // Past its due date, but a historic registration (spec 0021, AC-5): "Etterregistrering", not red.
  | { readonly kind: 'backfill'; readonly tone: 'neutral' }
  | { readonly kind: 'for_control'; readonly tone: 'info' }
  // The organiser's own planned meeting (spec 0020, AC-12): "Planlagt", never "Ny".
  | { readonly kind: 'planned'; readonly tone: 'neutral' }
  | { readonly kind: 'invited'; readonly tone: 'info' }
  | { readonly kind: 'confirm_minutes'; readonly tone: 'warning' }

export type InboxReason =
  // A new case the viewer owns, or one nobody has taken yet (the viewer leads but does not own it).
  | {
      readonly kind: 'new_mine' | 'new_unowned'
      readonly reporterName?: string
      readonly at: Date
    }
  | { readonly kind: 'handling'; readonly at: Date }
  // Sent to the viewer to check (spec 0019, AC-8), when it entered the step.
  | { readonly kind: 'for_control'; readonly at: Date }
  // A meeting the viewer organises, or is invited to, on its date (spec 0020, AC-12).
  | { readonly kind: 'meeting_planned'; readonly dueOn: string | undefined }
  | { readonly kind: 'invited'; readonly dueOn: string | undefined }
  // A closed meeting whose current minutes the viewer has not confirmed, since it closed.
  | { readonly kind: 'confirm_minutes'; readonly at: Date }

export type InboxItem = {
  readonly caseId: string
  readonly reference: string
  readonly kind: string
  readonly classLabel?: string
  readonly title: string
  readonly group: InboxGroup
  readonly badge: InboxBadge
  readonly reason: InboxReason
  readonly action: InboxAction
}

export type InboxAction =
  | 'vurder'
  | 'behandle'
  | 'kontroller'
  | 'apne'
  | 'bekreft'

export type InboxViewer = Pick<MemberActor, 'memberId' | 'role' | 'deputyAreas'>

const soonDays = 7

const severityRank: Record<Severity | 'none', number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
}

type OpenStage = Extract<CaseStage, 'new' | 'in_progress'>
type OpenCase = InboxCase & { readonly stage: OpenStage }

function isOpen(stage: CaseStage): stage is OpenStage {
  return stage === 'new' || stage === 'in_progress'
}

// Why a case is in the viewer's inbox, the first rule that matches (spec 0007, AC-3; spec 0019,
// AC-8; spec 0020, AC-12): every open case the viewer owns; an open case whose current step lists
// in `stepMovers` a place the viewer holds on it (the controller of a follow up in control); a
// planned meeting the viewer is a participant of ("Invitert til møte"); a closed meeting whose
// current minutes the viewer, a current participant, has not confirmed, within `receiptDays` of
// its latest close ("Bekreft referat"); and for a faglig leder or deputy lead every new case they
// may read but neither own nor reported, of a type whose new cases wait for a leader
// (`inboxLeadersSeeNew`). One reason per case, so it shows once. The database already left out
// what they may not read. `picked()` in `@gront-lys/db` is the same rule as SQL.
type InboxPick =
  | 'owned'
  | 'step'
  | 'invited'
  | 'confirm_minutes'
  | 'new_unowned'

// The meeting rules (spec 0020, AC-12), named so the SQL mirror says the same.
export const inboxMeeting = {
  type: 'meeting',
  invitedStep: 'planned',
  role: 'participant',
} as const

function isParticipant(c: InboxCase): boolean {
  return (
    c.type === inboxMeeting.type && c.viewerRoles.includes(inboxMeeting.role)
  )
}

// The earliest close the inbox still asks a receipt for: `receiptDays` before `now`.
export function receiptsSince(now: Date): Date {
  return new Date(now.getTime() - receiptDays * 24 * 60 * 60 * 1000)
}

function asksForReceipt(c: InboxCase, now: Date): boolean {
  return (
    isParticipant(c) &&
    c.stage === 'closed' &&
    c.closedAt !== undefined &&
    c.closedAt >= receiptsSince(now) &&
    c.minutesVersion !== undefined &&
    c.minutesReadVersion !== c.minutesVersion
  )
}

function pickOf(
  c: InboxCase,
  viewer: InboxViewer,
  now: Date,
  types?: CaseTypeRegistry,
): InboxPick | undefined {
  if (isOpen(c.stage)) {
    const def = caseTypeOf(c.type, types)
    const movers = def.stepMovers?.[c.step] ?? []
    // A step only the faglig leder leaves waits for them as "Til kontroll" (spec 0021, AC-11),
    // whoever owns the case, the faglig leder included: checking it is what is asked of them.
    if (viewer.role === 'faglig_leder' && movers.includes('faglig_leder')) {
      return 'step'
    }
    if (c.ownerMemberId === viewer.memberId) return 'owned'
    if (c.viewerRoles.some((role) => movers.includes(role))) return 'step'
  }
  if (isParticipant(c) && c.step === inboxMeeting.invitedStep) {
    return 'invited'
  }
  if (asksForReceipt(c, now)) return 'confirm_minutes'
  return c.stage === 'new' &&
    leadsInbox(viewer.role) &&
    c.reporterMemberId !== viewer.memberId &&
    caseTypeOf(c.type, types).inboxLeadersSeeNew !== false
    ? 'new_unowned'
    : undefined
}

export function picksCase(
  c: InboxCase,
  viewer: InboxViewer,
  now: Date,
  types?: CaseTypeRegistry,
): boolean {
  return pickOf(c, viewer, now, types) !== undefined
}

export function leadsInbox(role: InboxViewer['role']): boolean {
  return role === 'faglig_leder' || role === 'deputy_lead'
}

// A case's status as a badge (spec 0007, AC-5, AC-9): overdue, due within a week, new or in
// handling while open; closed or cancelled after. `backfill` (spec 0021, AC-5) turns an overdue
// badge into "Etterregistrering"; the caller passes it only where the viewer may know it.
export type CaseBadge =
  | InboxBadge
  | { readonly kind: 'closed'; readonly tone: 'ok' }
  | { readonly kind: 'cancelled'; readonly tone: 'neutral' }

export function caseBadge(
  c: Pick<InboxCase, 'stage' | 'dueOn'> & { readonly backfill?: boolean },
  now: Date,
): CaseBadge {
  if (c.stage === 'closed') return { kind: 'closed', tone: 'ok' }
  if (c.stage === 'cancelled') return { kind: 'cancelled', tone: 'neutral' }
  return openBadge(
    { stage: c.stage, dueOn: c.dueOn, backfill: c.backfill === true },
    now,
  )
}

function openBadge(
  c: Pick<OpenCase, 'stage' | 'dueOn'> & { readonly backfill: boolean },
  now: Date,
): InboxBadge {
  if (c.dueOn !== undefined) {
    const left = daysLeft(c.dueOn, now)
    if (isOverdue(c.dueOn, now)) {
      return c.backfill
        ? { kind: 'backfill', tone: 'neutral' }
        : { kind: 'overdue', tone: 'danger', days: -left }
    }
    if (left <= soonDays) {
      return {
        kind: 'due',
        tone: 'warning',
        dueOn: c.dueOn,
        today: left === 0,
        days: left,
      }
    }
  }
  return c.stage === 'new'
    ? { kind: 'new', tone: 'info' }
    : { kind: 'handling', tone: 'neutral' }
}

// The group follows the badge, so a row's group and its badge never disagree. A historic
// registration past its deadline is not late (spec 0021, AC-5): it waits with the cases of its
// stage, a new one for its assessment.
const groupOfBadge: Record<
  Exclude<InboxBadge['kind'], 'backfill'>,
  InboxGroup
> = {
  overdue: 'forfalt',
  due: 'snart',
  for_control: 'kontroll',
  confirm_minutes: 'referat',
  new: 'venter',
  invited: 'invitert',
  planned: 'planlagt',
  handling: 'planlagt',
}

function groupOf(badge: InboxBadge, stage: CaseStage): InboxGroup {
  if (badge.kind === 'backfill') return stage === 'new' ? 'venter' : 'planlagt'
  return groupOfBadge[badge.kind]
}

// The case as the access rules see it from an inbox row: the reporter and the viewer's own places
// are the people the row knows of, which is all `inAudience` needs for this viewer.
function inboxTarget(c: InboxCase, viewer: InboxViewer): CaseTarget {
  return {
    type: c.type,
    step: c.step,
    ownerMemberId: c.ownerMemberId,
    audience: c.audience,
    area: c.area,
    people: [
      ...(c.reporterMemberId
        ? [{ memberId: c.reporterMemberId, role: 'reporter' as const }]
        : []),
      ...c.viewerRoles.map((role) => ({ memberId: viewer.memberId, role })),
    ],
  }
}

function memberActor(viewer: InboxViewer): AccessActor {
  return { kind: 'member', access: 'full', ...viewer }
}

// The reporter's name only for someone who reads the case's people (the type's `peopleReaders`).
function reasonOf(
  c: InboxCase,
  viewer: InboxViewer,
  types: CaseTypeRegistry | undefined,
): InboxReason {
  if (c.stage !== 'new') return { kind: 'handling', at: c.stepChangedAt }
  const readsPeople = inAudience(
    memberActor(viewer),
    inboxTarget(c, viewer),
    caseTypeOf(c.type, types).peopleReaders,
  )
  return {
    kind: c.ownerMemberId === viewer.memberId ? 'new_mine' : 'new_unowned',
    reporterName: readsPeople ? c.reporterName : undefined,
    at: c.createdAt,
  }
}

type Shown = Pick<InboxItem, 'badge' | 'reason' | 'action'>

// The badge, reason and action for one picked case. A meeting the viewer organises waits as
// "Planlagt" while planned (spec 0020, AC-12), never "Ny" with "Vurder": nobody assesses it.
function itemOf(
  c: InboxCase,
  pick: InboxPick,
  viewer: InboxViewer,
  now: Date,
  types: CaseTypeRegistry | undefined,
): Shown | undefined {
  if (pick === 'invited') {
    return {
      badge: { kind: 'invited', tone: 'info' },
      reason: { kind: 'invited', dueOn: c.dueOn },
      action: 'apne',
    }
  }
  if (pick === 'confirm_minutes') {
    return {
      badge: { kind: 'confirm_minutes', tone: 'warning' },
      reason: { kind: 'confirm_minutes', at: c.closedAt ?? c.stepChangedAt },
      action: 'bekreft',
    }
  }
  // The other picks take open cases only; the guard says so to the type.
  if (!isOpen(c.stage)) return undefined
  if (pick === 'step') {
    return {
      badge: { kind: 'for_control', tone: 'info' },
      reason: { kind: 'for_control', at: c.stepChangedAt },
      action: 'kontroller',
    }
  }
  const backfill = teaBackfillShown(
    memberActor(viewer),
    inboxTarget(c, viewer),
    c.registrationType,
  )
  const badge = openBadge({ stage: c.stage, dueOn: c.dueOn, backfill }, now)
  if (c.type === inboxMeeting.type && c.step === inboxMeeting.invitedStep) {
    return {
      badge:
        badge.kind === 'new' ? { kind: 'planned', tone: 'neutral' } : badge,
      reason: { kind: 'meeting_planned', dueOn: c.dueOn },
      action: 'apne',
    }
  }
  return {
    badge,
    reason: reasonOf(c, viewer, types),
    action: c.stage === 'new' ? 'vurder' : 'behandle',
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
  const ranked = cases.flatMap((c): Ranked[] => {
    const pick = pickOf(c, viewer, now, types)
    const shown = pick ? itemOf(c, pick, viewer, now, types) : undefined
    if (!shown) return []
    return [
      {
        source: c,
        item: {
          caseId: c.id,
          reference: caseReference(c.type, c.number, types),
          kind: c.type,
          classLabel: c.classLabel,
          title: c.title,
          group: groupOf(shown.badge, c.stage),
          ...shown,
        },
      },
    ]
  })
  return inboxGroups.flatMap((group) =>
    ranked
      .filter((r) => r.item.group === group)
      .sort(compare)
      .map((r) => r.item),
  )
}
