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
import { teaCorrection, teaDeviation } from '../cases/types/tea-deviation.ts'
import type {
  Audience,
  CasePersonRole,
  CaseStage,
  Severity,
} from '../cases/values.ts'
import { osloDay } from '../oslo.ts'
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
  // A hospitering's saved section keys (spec 0026, AC-6), for whose part is still to write; none
  // on every other type.
  readonly savedSections?: readonly string[]
}

// "Til kontroll" (spec 0019, AC-8) has its own group, before the cases waiting to be assessed.
// "Bekreft referat" and "Invitert til møte" (spec 0020, AC-12) each have theirs: a receipt asks
// something of the viewer, an invitation only tells them. "Skriv" (spec 0026, AC-6) holds a
// hospitering's parts the viewer is to write, and its move once the date has come.
export const inboxGroups = [
  'forfalt',
  'snart',
  'kontroll',
  'referat',
  'skriv',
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
  // A hospitering's part for the viewer to write, or its move to make (spec 0026, AC-6).
  | { readonly kind: 'write'; readonly tone: 'warning' }

export type InboxReason =
  // A new case the viewer owns, or one nobody has taken yet (the viewer leads but does not own it).
  | {
      readonly kind: 'new_mine' | 'new_unowned'
      readonly reporterName?: string
      readonly at: Date
    }
  | { readonly kind: 'handling'; readonly at: Date; readonly step: string }
  // Sent to the viewer to check (spec 0019, AC-8), when it entered the step.
  | { readonly kind: 'for_control'; readonly at: Date }
  // A meeting the viewer organises, or is invited to, on its date (spec 0020, AC-12).
  | { readonly kind: 'meeting_planned'; readonly dueOn: string | undefined }
  | { readonly kind: 'invited'; readonly dueOn: string | undefined }
  // A closed meeting whose current minutes the viewer has not confirmed, since it closed.
  | { readonly kind: 'confirm_minutes'; readonly at: Date }
  // A hospitering (spec 0026, AC-6): its date has come and the owner moves it ("Flytt til
  // gjennomført"), it is planned for the viewer, or the viewer's own part waits to be written.
  | { readonly kind: 'hospitering_due'; readonly dueOn: string | undefined }
  | { readonly kind: 'hospitering_planned'; readonly dueOn: string | undefined }
  | { readonly kind: 'write_observation'; readonly at: Date }
  | { readonly kind: 'write_reflection'; readonly at: Date }
  | { readonly kind: 'joint_closing'; readonly at: Date }
  // A TEA deviation handed to the viewer to fix in TSK (spec 0035, AC-5), since it was handed on.
  | { readonly kind: 'tea_correct'; readonly at: Date }

export type InboxItem = {
  readonly caseId: string
  readonly reference: string
  readonly kind: string
  readonly classLabel?: string
  readonly title: string
  // The case's stage and due date, for the row's countdown and the I dag window (spec 0032,
  // AC-10, AC-13).
  readonly stage: CaseStage
  readonly dueOn?: string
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
  | 'skriv'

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
// (`inboxLeadersSeeNew`). Ahead of the owner's rule, a hospitering's own (spec 0026, AC-6,
// `hospiteringPick`). One reason per case, so it shows once. The database already left out
// what they may not read. `picked()` in `@gront-lys/db` is the same rule as SQL.
type InboxPick =
  | HospiteringPick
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

// The hospitering rules (spec 0026, AC-6), named so the SQL mirror says the same.
export const inboxHospitering = {
  type: 'hospitering',
  plannedStep: 'planned',
  observedStep: 'observed',
  observer: 'observer',
  observed: 'observed',
  observation: 'observation',
  reflection: 'reflection',
  jointClosing: 'joint_closing',
} as const

type HospiteringPick =
  | 'hospitering_due'
  | 'hospitering_planned'
  | 'write_observation'
  | 'write_reflection'
  | 'joint_closing'

// A hospitering's reason for this viewer, the first that matches: while planned, the owner once
// its date (Europe/Oslo) has come ("Flytt til gjennomført"), else everyone on it and the owner;
// while observed, each observer until the observation is saved, then the observed until the
// reflection is, then both until the joint closing is. Anyone else, and an owner with nothing to
// write, falls through to the other rules.
function hospiteringPick(
  c: InboxCase,
  viewer: InboxViewer,
  now: Date,
): HospiteringPick | undefined {
  const h = inboxHospitering
  if (c.type !== h.type) return undefined
  const observer = c.viewerRoles.includes(h.observer)
  const observed = c.viewerRoles.includes(h.observed)
  const owner = c.ownerMemberId === viewer.memberId
  const saved = (key: string) => (c.savedSections ?? []).includes(key)
  if (c.step === h.plannedStep) {
    if (owner && c.dueOn !== undefined && c.dueOn <= osloDay(now)) {
      return 'hospitering_due'
    }
    return owner || observer || observed ? 'hospitering_planned' : undefined
  }
  if (c.step !== h.observedStep) return undefined
  if (observer && !saved(h.observation)) return 'write_observation'
  if (observed && saved(h.observation) && !saved(h.reflection)) {
    return 'write_reflection'
  }
  return (observer || observed) &&
    saved(h.observation) &&
    saved(h.reflection) &&
    !saved(h.jointClosing)
    ? 'joint_closing'
    : undefined
}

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
    const hospitering = hospiteringPick(c, viewer, now)
    if (hospitering) return hospitering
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
  write: 'skriv',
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
  if (c.stage !== 'new') {
    return { kind: 'handling', at: c.stepChangedAt, step: c.step }
  }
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
  if (pick === 'hospitering_planned') {
    return {
      badge: { kind: 'planned', tone: 'neutral' },
      reason: { kind: 'hospitering_planned', dueOn: c.dueOn },
      action: 'apne',
    }
  }
  if (pick === 'hospitering_due') {
    return {
      badge: { kind: 'write', tone: 'warning' },
      reason: { kind: 'hospitering_due', dueOn: c.dueOn },
      action: 'apne',
    }
  }
  if (
    pick === 'write_observation' ||
    pick === 'write_reflection' ||
    pick === 'joint_closing'
  ) {
    return {
      badge: { kind: 'write', tone: 'warning' },
      reason: { kind: pick, at: c.stepChangedAt },
      action: 'skriv',
    }
  }
  // The corrector of a TEA deviation fixes it in TSK, with the four days as its chip (spec 0035,
  // AC-5); a place at any other step is a control.
  if (
    pick === 'step' &&
    c.type === teaDeviation.key &&
    c.step === teaCorrection.step
  ) {
    const backfill = teaBackfillShown(
      memberActor(viewer),
      inboxTarget(c, viewer),
      c.registrationType,
    )
    const due = openBadge({ stage: c.stage, dueOn: c.dueOn, backfill }, now)
    return {
      badge:
        due.kind === 'handling' || due.kind === 'new'
          ? { kind: 'write', tone: 'warning' }
          : due,
      reason: { kind: 'tea_correct', at: c.stepChangedAt },
      action: 'skriv',
    }
  }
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
          stage: c.stage,
          dueOn: c.dueOn,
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
