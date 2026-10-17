import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import {
  type MemberRole,
  type MemberStatus,
  teachingRoles,
} from '../tenancy/values.ts'
import {
  addNote,
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CaseState,
  cancel,
  changeStep,
  createCase,
  reopen,
  saveSection,
} from './case.ts'
import { vehicleCategory } from './types/deviation.ts'
import type { Severity } from './values.ts'

// A member a deviation may concern, as the edge read it: absent when it found no such member.
export type SuggestedMember = {
  readonly status: MemberStatus
  readonly role: MemberRole
}

function isTeachingMember(member: SuggestedMember | undefined): boolean {
  return (
    member?.status === 'active' &&
    (teachingRoles as readonly string[]).includes(member.role)
  )
}

// The deviation's own rules for "Hva det gjelder" (spec 0018, AC-3, AC-4), on content that
// already passed the section schema: no date after today in Europe/Oslo by the server's clock,
// and a newly suggested teacher must be an active teaching member. A suggestion already saved
// stays valid when that member later leaves; only a change is checked.
function descriptionProblem(
  content: Record<string, unknown>,
  input: {
    readonly suggested?: SuggestedMember
    readonly savedSuggestion?: string
  },
  ctx: CaseContext,
): 'date_in_future' | 'member_not_found' | undefined {
  const occurredOn = content.occurredOn
  if (typeof occurredOn === 'string' && occurredOn > osloDay(ctx.now)) {
    return 'date_in_future'
  }
  const suggestion = content.suggestedAffectedMemberId
  if (
    typeof suggestion === 'string' &&
    suggestion !== input.savedSuggestion &&
    !isTeachingMember(input.suggested)
  ) {
    return 'member_not_found'
  }
  return undefined
}

// The writes a deviation report makes (spec 0007, AC-1; spec 0018, AC-3): the case with its
// reporter and category, and what happened as the `description` section, in one change. Every
// check runs here, before any write.
export function deviationReport(
  input: {
    readonly id: string
    readonly title: string
    readonly text: string
    readonly reporterMemberId: string
    readonly activeLeaderId?: string
    readonly severity?: Severity
    readonly classCode?: string
    readonly category?: string
    readonly occurredOn?: string
    readonly foundBy?: string
    // Kept only for a vehicle incident: a vehicle the form hid is dropped (AC-3).
    readonly vehicle?: string
    readonly suggestedAffectedMemberId?: string
    // The suggested member's status and role, read by the edge.
    readonly suggested?: SuggestedMember
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const created = createCase(
    {
      id: input.id,
      type: 'deviation',
      title: input.title,
      reporterMemberId: input.reporterMemberId,
      activeLeaderId: input.activeLeaderId,
      severity: input.severity,
      classCode: input.classCode,
      category: input.category,
    },
    ctx,
  )
  if (!created.ok) return created
  const insert = created.value.insert
  if (!insert) throw new Error('createCase made no case')
  // The new case as it will be, so the section passes the same checks as any later save.
  const state: CaseState = {
    case: { ...insert, number: 0, closedAt: undefined, version: 0 },
    area: undefined,
    sections: [],
    people: created.value.addPeople ?? [],
  }
  const content = {
    text: input.text,
    occurredOn: input.occurredOn,
    foundBy: input.foundBy,
    vehicle: input.category === vehicleCategory ? input.vehicle : undefined,
    suggestedAffectedMemberId: input.suggestedAffectedMemberId,
  }
  const section = saveSection(
    state,
    { key: 'description', content: withoutUndefined(content) },
    ctx,
  )
  if (!section.ok) return section
  const saved = section.value.section
  if (!saved) throw new Error('saveSection made no section')
  const problem = descriptionProblem(saved.content, input, ctx)
  if (problem) return err(problem)
  return ok({
    ...created.value,
    section: saved,
    events: [...created.value.events, ...section.value.events],
  })
}

// One save of a deviation's document section (spec 0018, AC-4): the section's schema and
// writers as for any section, plus the description's own rules.
export function saveDeviationDocument(
  state: CaseState,
  input: {
    readonly key: string
    readonly content: unknown
    readonly expectedVersion?: number
    // The suggested member's status and role, read by the edge.
    readonly suggested?: SuggestedMember
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const saved = saveSection(state, input, ctx)
  if (!saved.ok || input.key !== 'description') return saved
  const section = saved.value.section
  if (!section) throw new Error('saveSection made no section')
  const before = state.sections.find((s) => s.key === 'description')?.content
  const savedSuggestion = before?.suggestedAffectedMemberId
  const problem = descriptionProblem(
    section.content,
    {
      suggested: input.suggested,
      savedSuggestion:
        typeof savedSuggestion === 'string' ? savedSuggestion : undefined,
    },
    ctx,
  )
  return problem ? err(problem) : saved
}

function withoutUndefined(
  value: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  )
}

// Where "Neste steg" moves a case: one of the type's steps, or cancel or reopen (spec 0007).
export type MoveTarget =
  | { readonly kind: 'step'; readonly to: string }
  | { readonly kind: 'cancel' | 'reopen' }

// A move and its note as one change (spec 0007, AC-10): the step event first, then the note,
// both checked against the case as loaded. A step move to where the case already is changes
// nothing, so a repeated "Lukk saken" answers as done.
export function moveWithNote(
  state: CaseState,
  input: {
    readonly target: MoveTarget
    readonly expectedVersion: number
    readonly reason?: string
    // A blank note is no note; a note needs the id the dialog made.
    readonly note?: { readonly id: string; readonly text: string }
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const { target } = input
  if (target.kind === 'step' && state.case.step === target.to) {
    return ok({ events: [] })
  }
  const moved =
    target.kind === 'step'
      ? changeStep(
          state,
          {
            to: target.to,
            expectedVersion: input.expectedVersion,
            reason: input.reason,
          },
          ctx,
        )
      : (target.kind === 'cancel' ? cancel : reopen)(
          state,
          { expectedVersion: input.expectedVersion, reason: input.reason },
          ctx,
        )
  if (!moved.ok) return moved
  const text = input.note?.text.trim()
  if (!input.note || !text) return moved
  // Cancel and reopen carry their reason instead.
  if (target.kind !== 'step') return err('invalid_content')
  // On the case as loaded, so a note can go with a close.
  const noted = addNote(state, { id: input.note.id, text }, ctx)
  if (!noted.ok) return noted
  return ok({
    ...moved.value,
    events: [...moved.value.events, ...noted.value.events],
  })
}
