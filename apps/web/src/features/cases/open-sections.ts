import { caseTypeOf, sectionPhase } from '@gront-lys/core/cases'

// The sections that belong to each step of a kind whose registry entry names no `sectionSteps`
// (spec 0032, AC-17). Only what the page opens on load: every section stays readable and writable
// at every step, as the registry says, so this never gates a write.
const stepSections: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  deviation: {
    handling: ['facts', 'statements', 'parties', 'assessment', 'conclusion'],
  },
  follow_up: {
    open: ['description', 'subtasks'],
    in_progress: ['description', 'subtasks', 'progress'],
    for_control: ['subtasks', 'progress'],
  },
  meeting: {
    planned: ['plan', 'agenda', 'leader_note'],
    held: ['decisions', 'minutes', 'receipts', 'leader_note'],
    closed: ['minutes', 'receipts'],
  },
}

// Whether a record's section is open on load: the ones for the current step only (AC-17). A kind
// with `sectionSteps` (TEA, hospitering) says so itself; the rest come from `stepSections`, and a
// section no step names stays folded.
export function opensAtStep(type: string, step: string, key: string): boolean {
  const phase = sectionPhase(caseTypeOf(type), key, step)
  if (phase !== undefined) return phase === 'open'
  return stepSections[type]?.[step]?.includes(key) ?? false
}
