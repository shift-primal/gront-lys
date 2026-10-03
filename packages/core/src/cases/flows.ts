import { err, ok, type Result } from '../result.ts'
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
import type { Severity } from './values.ts'

// The writes a deviation report makes (spec 0007, AC-1): the case with its reporter, and what
// happened as the `description` section, in one change. Every check runs here, before any write.
export function deviationReport(
  input: {
    readonly id: string
    readonly title: string
    readonly text: string
    readonly reporterMemberId: string
    readonly activeLeaderId?: string
    readonly severity?: Severity
    readonly classCode?: string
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
  const section = saveSection(
    state,
    { key: 'description', content: { text: input.text } },
    ctx,
  )
  if (!section.ok) return section
  return ok({
    ...created.value,
    section: section.value.section,
    events: [...created.value.events, ...section.value.events],
  })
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
