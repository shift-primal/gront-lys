import {
  type ChangeableField,
  offeredActions,
  timelineActor,
  type ViewEvent,
} from '@gront-lys/core/access'
import {
  type CaseError,
  type CaseEventKind,
  type CaseFieldsChange,
  type CaseStage,
  caseReference,
  caseTypeKeys,
  changeFields,
  deviationReport,
  type MoveTarget,
  moveWithNote,
  parseReference,
  type reportDeviationForm,
  type Severity,
  saveSection,
} from '@gront-lys/core/cases'
import {
  activeLeaderId,
  activeMembers,
  createCaseRecord,
  findCaseByReference,
  licenceClasses,
  type MemberOption,
  memberNames,
  memberStatus,
  readCase,
  type StaleAnswer,
  type Tx,
  updateCase,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The bodies of the case server functions (spec 0007), each run by `schoolHandler` inside the
// school's transaction after the school action's check. Kept apart from `createServerFn` so the
// integration tests drive them through `runSchoolAction`.

type Slug = { readonly slug: string }

export type ReportData = z.output<typeof reportDeviationForm> & Slug

// AC-1: a `deviation` case with its reporter and description, written together. The form's id
// makes a repeat land on the first case (AC-2). A class code that is no class comes back as
// `invalid_class` from `createCaseRecord`.
export async function reportDeviationAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<ReportData>) {
  const leaderId = await activeLeaderId(tx)
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const created = await createCaseRecord(tx, {
    id: data.id,
    type: 'deviation',
    actor,
    build: () =>
      deviationReport(
        {
          id: data.id,
          title: data.title,
          text: data.text,
          reporterMemberId: actor.memberId,
          activeLeaderId: leaderId,
          severity: data.severity,
          classCode: data.classCode,
        },
        ctx,
      ),
  })
  if (!created.ok) return { ok: false as const, error: created.error }
  return {
    ok: true as const,
    value: { reference: caseReference('deviation', created.value.number) },
  }
}

// One line of "Historikk", with only the plain values its words need.
export type TimelineLine = {
  readonly id: string
  readonly at: Date
  readonly kind: CaseEventKind
  readonly actor:
    | { readonly kind: 'member'; readonly memberId: string }
    | { readonly kind: 'system' | 'masked' }
  readonly redacted: boolean
  readonly reason?: string
  readonly text?: string
  readonly from?: string
  readonly to?: string
}

export type CasePageData = {
  readonly reference: string
  readonly caseId: string
  readonly version: number
  readonly type: string
  readonly title: string
  readonly stage: CaseStage
  readonly step: string
  readonly severity?: Severity
  readonly classLabel?: string
  readonly dueOn?: string
  readonly ownerMemberId: string
  // Absent when the viewer may not read it.
  readonly description?: { readonly text: string; readonly version: number }
  readonly events: readonly TimelineLine[]
  // The newest event this page loaded, for a write's stale answer (AC-13).
  readonly seenEventId: string | undefined
  readonly olderBeforeEventId: string | undefined
  readonly created?: Pick<TimelineLine, 'at' | 'actor'>
  readonly offered: {
    readonly case: readonly string[]
    readonly steps: readonly string[]
    readonly description: boolean
  }
  // Who the case may be given to; only when `changeOwner` is offered.
  readonly ownerOptions?: readonly MemberOption[]
  // Names only for the members this page shows; a missing id is a former member.
  readonly names: Readonly<Record<string, string>>
  readonly viewerIsReporter: boolean
  readonly now: Date
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function lineOf(event: ViewEvent): TimelineLine {
  const body = event.body ?? {}
  return {
    id: event.id,
    at: event.createdAt,
    kind: event.kind,
    actor: event.actor,
    redacted: event.redaction !== undefined,
    reason: event.reason,
    text: text(body.text),
    from: text(body.from),
    to: text(body.to),
  }
}

// The member ids a set of lines shows: who did it, and who an owner change named.
function memberIdsOf(lines: readonly TimelineLine[]): string[] {
  return lines.flatMap((line) => [
    ...(line.actor.kind === 'member' ? [line.actor.memberId] : []),
    ...(line.kind === 'owner_changed'
      ? [line.from, line.to].filter((id) => id !== undefined)
      : []),
  ])
}

async function namesOf(
  tx: Tx,
  ids: readonly string[],
): Promise<Readonly<Record<string, string>>> {
  const names = await memberNames(tx, ids)
  return Object.fromEntries(
    [...names].flatMap(([id, name]) => (name ? [[id, name]] : [])),
  )
}

const notFound = { ok: false as const, error: 'not_found' as const }

// Lines per page of "Historikk".
const historyPage = 50

// AC-9: the case behind `AVV-<n>`, through `readCase`, newest lines first. A malformed, unknown,
// too large or hidden reference all answer the same `not_found`.
export async function caseByReferenceAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly reference: string
}>) {
  const ref = parseReference(data.reference)
  const type = caseTypeKeys.find((key) => key === ref?.type)
  if (!ref || !type) return notFound
  const caseId = await findCaseByReference(tx, { type, number: ref.number })
  if (!caseId) return notFound
  const read = await readCase(tx, {
    caseId,
    actor,
    newestFirst: true,
    limit: historyPage,
  })
  if (!read.ok) return notFound
  const view = read.value
  const current = view.case
  const events = view.events.map(lineOf)
  const created = view.created ? lineOf(view.created) : undefined
  const description = view.sections.find((s) => s.key === 'description')
  const offered = offeredActions(view)
  const names = await namesOf(tx, [
    current.ownerMemberId,
    ...view.people.map((p) => p.memberId),
    ...memberIdsOf([...events, ...(created ? [created] : [])]),
  ])
  const ownerOptions = offered.case.includes('changeOwner')
    ? await activeMembers(tx)
    : undefined
  const classLabel = current.classCode
    ? (await licenceClasses(tx)).find((c) => c.code === current.classCode)
        ?.label
    : undefined
  const value: CasePageData = {
    reference: caseReference(current.type, current.number),
    caseId: current.id,
    version: current.version,
    type: current.type,
    title: current.title,
    stage: current.stage,
    step: current.step,
    severity: current.severity,
    classLabel,
    dueOn: current.dueOn,
    ownerMemberId: current.ownerMemberId,
    description: description
      ? {
          text: text(description.content.text) ?? '',
          version: description.version,
        }
      : undefined,
    events,
    // The newest line is the newest the viewer has seen.
    seenEventId: events[0]?.id,
    olderBeforeEventId: view.nextBeforeEventId,
    created: created ? { at: created.at, actor: created.actor } : undefined,
    offered: {
      case: offered.case,
      steps: offered.steps,
      description: (offered.sections.description ?? []).includes('saveSection'),
    },
    ownerOptions,
    names,
    viewerIsReporter: view.people.some(
      (p) => p.memberId === actor.memberId && p.role === 'reporter',
    ),
    now: new Date(),
  }
  return { ok: true as const, value }
}

// "Vis eldre" (AC-9): the next page of lines and their names only, so a click does not rebuild
// the whole page. A hidden case answers `not_found` like the page does.
export async function olderCaseLinesAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly caseId: string
  readonly beforeEventId: string
}>) {
  const read = await readCase(tx, {
    caseId: data.caseId,
    actor,
    newestFirst: true,
    limit: historyPage,
    beforeEventId: data.beforeEventId,
  })
  if (!read.ok) return notFound
  const events = read.value.events.map(lineOf)
  return {
    ok: true as const,
    value: {
      events,
      names: await namesOf(tx, memberIdsOf(events)),
      olderBeforeEventId: read.value.nextBeforeEventId,
    },
  }
}

// What a refused save needs (AC-13): the newer version to save against, and the lines written
// since the form loaded, newest first, through the same view as the page.
export type StaleData = {
  readonly version: number
  readonly seenEventId: string | undefined
  readonly descriptionVersion: number | undefined
  readonly lines: readonly TimelineLine[]
  readonly names: Readonly<Record<string, string>>
}

async function staleOf(
  tx: Tx,
  answer: StaleAnswer,
  seenEventId: string | undefined,
): Promise<{ ok: false; error: 'stale'; stale: StaleData }> {
  const { current, events } = answer.stale
  const lines = events.map(lineOf).reverse()
  return {
    ok: false,
    error: 'stale',
    stale: {
      version: current.case.version,
      seenEventId: lines[0]?.id ?? seenEventId,
      descriptionVersion: current.sections.find((s) => s.key === 'description')
        ?.version,
      lines,
      names: await namesOf(tx, memberIdsOf(lines)),
    },
  }
}

export type MoveData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  // A step of the type, or `cancel` or `reopen`.
  readonly to: string
  readonly noteId?: string
  readonly note?: string
  readonly reason?: string
}

// AC-10, AC-11: one `updateCase` call, the move and its note in one transaction. `can` checks
// the declared action, and `canChange` the note too.
export async function moveCaseAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<MoveData>) {
  const target: MoveTarget =
    data.to === 'cancel' || data.to === 'reopen'
      ? { kind: data.to }
      : { kind: 'step', to: data.to }
  if (data.note !== undefined && data.noteId === undefined) {
    return { ok: false as const, error: 'invalid_content' as const }
  }
  const note =
    data.note !== undefined && data.noteId !== undefined
      ? { id: data.noteId, text: data.note }
      : undefined
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    replay: note ? { id: note.id, kind: 'note_added' } : undefined,
    action:
      target.kind === 'step' ? { key: 'changeStep' } : { key: target.kind },
    act: (state) =>
      moveWithNote(
        state,
        {
          target,
          expectedVersion: data.expectedVersion,
          reason: data.reason,
          note,
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return {
    ok: true as const,
    value: { step: result.value.case.step, stage: result.value.case.stage },
  }
}

export type FieldsData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  // One of the two: "Ansvar og frist", or the description.
  readonly fields?: CaseFieldsChange
  readonly description?: {
    readonly text: string
    readonly expectedSectionVersion?: number
  }
}

function changedFields(fields: CaseFieldsChange): ChangeableField[] {
  return [
    ...(fields.severity !== undefined ? (['severity'] as const) : []),
    ...(fields.ownerMemberId !== undefined ? (['owner'] as const) : []),
    ...(fields.dueOn !== undefined ? (['due'] as const) : []),
  ]
}

// AC-12: "Ansvar og frist" or the description, through `updateCase`. The form sends only what
// differs from what it loaded, so `can` checks exactly the fields that change.
export async function updateCaseFieldsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<FieldsData>) {
  const { fields, description } = data
  if ((fields === undefined) === (description === undefined)) {
    return { ok: false as const, error: 'invalid_content' as const }
  }
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const base = {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
  }
  let result: Awaited<ReturnType<typeof updateCase<CaseError>>>
  if (fields) {
    const keys = changedFields(fields)
    // A reason only goes with a due date change, so on its own there is nothing to save.
    if (keys.length === 0) {
      return { ok: true as const, value: { version: data.expectedVersion } }
    }
    const { ownerMemberId } = fields
    result = await updateCase(tx, {
      ...base,
      action: { key: 'changeFields', fields: keys },
      // The owner's status is read only once `can` passed, so it tells nobody else whether a
      // member id exists.
      act: async (state) =>
        changeFields(
          state,
          {
            expectedVersion: data.expectedVersion,
            severity: fields.severity,
            ownerMemberId,
            owner:
              ownerMemberId !== undefined
                ? await memberStatus(tx, { memberId: ownerMemberId })
                : undefined,
            dueOn: fields.dueOn,
            reason: fields.reason,
          },
          ctx,
        ),
    })
  } else {
    result = await updateCase(tx, {
      ...base,
      action: { key: 'saveSection', section: 'description' },
      act: (state) =>
        saveSection(
          state,
          {
            key: 'description',
            content: { text: description?.text },
            expectedVersion: description?.expectedSectionVersion,
          },
          ctx,
        ),
    })
  }
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { version: result.value.case.version } }
}

// The choices on Meld avvik (AC-1): the licence classes, in their own order.
export async function reportOptionsAction({
  tx,
}: SchoolHandlerContext<{ readonly slug: string }>) {
  return { ok: true as const, value: { classes: await licenceClasses(tx) } }
}
