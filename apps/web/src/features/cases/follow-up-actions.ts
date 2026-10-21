import {
  type AccessActor,
  can,
  canSpawn,
  caseTarget,
  caseView,
  timelineActor,
} from '@gront-lys/core/access'
import {
  type CaseListInvolving,
  type CaseListRow,
  type CasePersonRole,
  type CaseState,
  caseListMe,
  caseListPageSize,
  caseListRow,
  caseReference,
  decisionSource,
  defaultCaseListInvolving,
  entryChains,
  type FollowUpListFilters,
  type FollowUpListPreset,
  followUp,
  followUpCaseListFilters,
  followUpCreate,
  followUpListController,
  followUpListPresets,
  meetingDecisionsSection,
  type newFollowUpForm,
  type StepFacts,
  sendToControl,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import {
  activeMembers,
  activeTeachingMembers,
  anyCases,
  createCaseRecord,
  licenceClasses,
  linkedDecisionIds,
  listCases,
  loadCase,
  loadSectionEntries,
  type MemberOption,
  memberStatus,
  memberStatuses,
  type Tx,
  updateCase,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { staleOf } from './actions'

// The follow up server function bodies (spec 0019), run by `schoolHandler` inside the school's
// transaction after the school action's check.

// The validator always fills `affectedMemberIds`; a caller that names none may leave it out.
export type NewFollowUpData = Omit<
  z.output<typeof newFollowUpForm>,
  'affectedMemberIds'
> & {
  readonly slug: string
  readonly affectedMemberIds?: readonly string[]
  // "Opprett tiltak" (AC-10): the case the follow up is made from.
  readonly sourceCaseId?: string
  // "Opprett tiltak" on one meeting decision (spec 0020, AC-8, AC-9).
  readonly sourceEventId?: string
}

// A meeting's decisions and the roots that have their follow up (spec 0020, AC-8, AC-9).
async function decisionFacts(tx: Tx, caseId: string): Promise<StepFacts> {
  return {
    entries: await loadSectionEntries(tx, caseId, meetingDecisionsSection),
    links: await linkedDecisionIds(tx, caseId),
  }
}

// "Nytt tiltak" (AC-2): the case and its reporter, the creator, in one write. "Ansvarlig" is
// always sent; the creator is the type's default owner, so `ownerIsDefault` holds when they keep
// themself. Every member sees who is active, so reading the owner's status before the create
// check tells a refused creator nothing new. A due date before today is `due_in_past` (core).
// "Flere detaljer" (AC-2) goes into the same change: the affected teachers' status and role are
// read here under the creator's RLS (every member sees the teaching members, spec 0018 AC-6), and
// core writes each as `affected` and the description section; a found date after today is
// `date_in_future`. Made from a case (AC-10), `createCaseRecord` locks and loads the source
// first (`not_found` when hidden), runs `canSpawn` on it (`forbidden`, then `cannot_spawn`), and
// writes the `created_from` link with `link_added` on both in the same transaction. Made from a
// meeting decision (spec 0020, AC-9), the decisions and their linked roots are read under that
// lock, and core links the follow up to the decision's root or answers `invalid_source`.
export async function createFollowUpAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<NewFollowUpData>) {
  const owner = await memberStatus(tx, { memberId: data.ownerMemberId })
  const affectedMemberIds = data.affectedMemberIds ?? []
  const affected = await memberStatuses(tx, affectedMemberIds)
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const created = await createCaseRecord(tx, {
    id: data.id,
    type: 'follow_up',
    actor,
    source:
      data.sourceCaseId === undefined
        ? undefined
        : { caseId: data.sourceCaseId },
    build: async (source: CaseState | undefined) =>
      followUpCreate(
        {
          id: data.id,
          title: data.title,
          reporterMemberId: actor.memberId,
          ownerMemberId: data.ownerMemberId,
          owner: owner ? { status: owner.status } : undefined,
          dueOn: data.dueOn,
          severity: data.severity,
          classCode: data.classCode,
          category: data.category,
          text: data.text,
          foundOn: data.foundOn,
          affectedMemberIds,
          affected,
          sourceCaseId: data.sourceCaseId,
          sourceEventId: data.sourceEventId,
          sourceDecisions:
            data.sourceEventId !== undefined && source
              ? await decisionFacts(tx, source.case.id)
              : undefined,
        },
        ctx,
      ),
  })
  if (!created.ok) return { ok: false as const, error: created.error }
  return {
    ok: true as const,
    value: { reference: caseReference('follow_up', created.value.number) },
  }
}

// What "Opprett tiltak" fills in from its source (AC-10): the source's class, and as affected
// teachers its people in the source type's role who are active teaching members, all read under
// the creator's RLS and through `caseView`, so it shows only people the creator may see. The
// prefill is role aware (spec 0020, AC-8): a deviation's or a TEA deviation's `affected`, a
// meeting's `participant`, a hospitering's `observed` (spec 0026, AC-9), and nobody from a staff
// meeting. From a meeting decision it also names the decision (its chain
// root) and fills in its current text as the description. The title stays empty.
export type FollowUpSource = {
  readonly caseId: string
  readonly reference: string
  readonly title: string
  readonly classCode?: string
  readonly affectedMemberIds: readonly string[]
  readonly decisionEventId?: string
  readonly text?: string
}

// Whose places on the source become the follow up's affected teachers (spec 0020, AC-8).
function prefillRole(state: CaseState): CasePersonRole | undefined {
  // A TEA deviation's affected teacher too (spec 0021, AC-12), added by a leader by hand.
  if (state.case.type === 'deviation' || state.case.type === 'tea_deviation') {
    return 'affected'
  }
  if (state.case.type === 'meeting') {
    return state.case.category === 'all_staff' ? undefined : 'participant'
  }
  // A hospitering's observed teacher (spec 0026, AC-9), never the observer.
  if (state.case.type === 'hospitering') return 'observed'
  return undefined
}

// The decision a follow up is made from, as the form shows it: its root, and its current text
// unless it was redacted. `invalid_source` for an event that is no decision of this meeting, or a
// decision that has its follow up (AC-9).
async function decisionPrefill(tx: Tx, caseId: string, eventId: string) {
  const facts = await decisionFacts(tx, caseId)
  const root = decisionSource({ sourceCaseId: caseId, eventId, ...facts })
  if (!root.ok) return root
  const current = entryChains(facts.entries, meetingDecisionsSection).find(
    (chain) => chain.rootId === root.value,
  )?.current
  const content = current?.redaction ? undefined : current?.body?.content
  const text =
    typeof content === 'object' && content !== null
      ? (content as { text?: unknown }).text
      : undefined
  return {
    ok: true as const,
    value: {
      decisionEventId: root.value,
      ...(typeof text === 'string' ? { text } : {}),
    },
  }
}

async function spawnSource(
  tx: Tx,
  actor: AccessActor,
  input: { readonly caseId: string; readonly eventId?: string },
  teachers: readonly MemberOption[],
) {
  const loaded = await loadCase(tx, { caseId: input.caseId })
  if (!loaded.ok) return loaded
  const state = loaded.value
  const spawn = canSpawn(actor, caseTarget(state), 'follow_up')
  if (!spawn.ok) return spawn
  const decision =
    input.eventId === undefined
      ? undefined
      : await decisionPrefill(tx, state.case.id, input.eventId)
  if (decision && !decision.ok) return decision
  const view = caseView(actor, {
    state,
    events: [],
    shareEvents: [],
    everPersonIds: [],
  })
  const teaching = new Set(teachers.map((t) => t.id))
  const role = prefillRole(state)
  const source: FollowUpSource = {
    caseId: state.case.id,
    reference: caseReference(state.case.type, state.case.number),
    title: state.case.title,
    classCode: state.case.classCode,
    affectedMemberIds: [
      ...new Set(
        view.people
          .filter((p) => p.role === role && teaching.has(p.memberId))
          .map((p) => p.memberId),
      ),
    ],
    ...decision?.value,
  }
  return { ok: true as const, value: source }
}

// What the form offers: every active member as "Ansvarlig", the creator first chosen, today in
// Europe/Oslo as the earliest deadline and the latest found date, and for "Flere detaljer" the
// licence classes and the active teaching members "Gjelder lærere" may name. Only for a member who may create a follow up (AC-2):
// `case.create` admits every role, and the roster is no one else's business.
// With `sourceCaseId` it also answers the prefill, or the source's refusal: `not_found` when the
// creator cannot see it, `forbidden` when they do not lead it, `cannot_spawn` for a type that
// spawns no follow ups.
export async function followUpOptionsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly sourceCaseId?: string
  readonly sourceEventId?: string
}>) {
  const allowed = can(actor, {
    kind: 'create',
    type: 'follow_up',
    audience: followUp.defaultAudience,
    area: undefined,
    ownerIsDefault: true,
  })
  if (!allowed.ok) return { ok: false as const, error: allowed.error }
  const members: readonly MemberOption[] = await activeMembers(tx)
  const teachers = await activeTeachingMembers(tx)
  const source = data.sourceCaseId
    ? await spawnSource(
        tx,
        actor,
        { caseId: data.sourceCaseId, eventId: data.sourceEventId },
        teachers,
      )
    : undefined
  if (source && !source.ok) return { ok: false as const, error: source.error }
  return {
    ok: true as const,
    value: {
      members,
      teachers,
      source: source?.value,
      classes: await licenceClasses(tx),
      creatorMemberId: actor.memberId,
      today: osloDay(new Date()),
    },
  }
}

export type FollowUpListData = Partial<FollowUpListFilters> &
  Pick<FollowUpListFilters, 'status' | 'due'> & {
    readonly slug: string
    readonly after?: number | undefined
  }

export type FollowUpList = {
  readonly rows: readonly CaseListRow[]
  readonly next: number | undefined
  // The filters as applied: "Gjelder" is never left open, it takes the viewer's default, and
  // an "Ansvarlig" id the list does not offer reads as every owner.
  readonly filters: FollowUpListFilters & {
    readonly involving: CaseListInvolving
  }
  // The default "Gjelder" for this viewer, so the URL leaves it out.
  readonly defaultInvolving: CaseListInvolving
  // The preset links for this viewer's role (AC-12).
  readonly presets: readonly FollowUpListPreset[]
  // "Ansvarlig" beyond "Meg" and "Alle": every active member, only for those who may create a
  // follow up and so already see the roster on "Nytt tiltak"; none for everyone else.
  readonly members: readonly MemberOption[] | undefined
  readonly categories: readonly string[]
  readonly canCreate: boolean
  // Only the faglig leder sees every follow up, so only they read "Ingen tiltak er opprettet".
  readonly seesAll: boolean
  readonly anyVisible: boolean | undefined
  readonly today: string
}

// "Tiltak" (AC-12): spec 0018's list on follow ups, "Gjelder meg" by default for everyone but
// leaders, with "Ansvarlig", "Status" (with "Til kontroll"), "Frist" and "Hva slags", every one
// run in SQL under RLS. Today is the Oslo date of this edge's clock, passed to core and SQL as a
// value. RLS decides every row; core each row's columns. Nothing here counts a hidden case.
export async function listFollowUpsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<FollowUpListData>) {
  const now = new Date()
  const today = osloDay(now)
  const defaultInvolving = defaultCaseListInvolving(actor.role)
  const canCreate = followUp.creators.includes(actor.role)
  const members = canCreate ? await activeMembers(tx) : undefined
  // "Ansvarlig" as a member id holds only for a member the list offers (an active member, to a
  // viewer who gets the roster); any other id reads as every owner (AC-12: a bad value falls back
  // to the default).
  const owner =
    data.owner === caseListMe || members?.some((o) => o.id === data.owner)
      ? data.owner
      : undefined
  const applied: FollowUpList['filters'] = {
    status: data.status,
    involving: data.involving ?? defaultInvolving,
    owner,
    controller: followUpListController(data),
    due: data.due,
    category: data.category,
  }
  const page = await listCases(tx, {
    type: 'follow_up',
    filters: followUpCaseListFilters(applied, actor, today),
    after: data.after,
    limit: caseListPageSize,
  })
  const anyVisible =
    page.cases.length === 0 && data.after === undefined
      ? await anyCases(tx, { type: 'follow_up' })
      : undefined
  const value: FollowUpList = {
    rows: page.cases.map((c) => caseListRow(actor, c, now)),
    next: page.next,
    filters: applied,
    defaultInvolving,
    presets: followUpListPresets(actor.role),
    members,
    categories: followUp.categories,
    canCreate,
    seesAll: actor.role === 'faglig_leder',
    anyVisible,
    today,
  }
  return { ok: true as const, value }
}

export type SendToControlData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  readonly controllerMemberId: string
}

// "Send til kontroll" (AC-6): the controller and the move to `for_control` in one change, through
// `updateCase`. `can` checks the move (the owner or a leader of the case) and `canChange` the
// controller with it. The controller's status is read only after `can` passed, so a refused
// sender learns nothing about a member id.
export async function sendFollowUpToControlAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<SendToControlData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'changeStep' },
    act: async (state) =>
      sendToControl(
        state,
        {
          expectedVersion: data.expectedVersion,
          controllerMemberId: data.controllerMemberId,
          controller: await memberStatus(tx, {
            memberId: data.controllerMemberId,
          }),
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { step: result.value.case.step } }
}
