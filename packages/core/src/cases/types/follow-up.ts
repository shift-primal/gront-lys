import { z } from 'zod'
import { defineCaseType } from '../define.ts'
import { caseText } from '../values.ts'

// The value lists of a follow up (spec 0019, AC-1). Their words live in the UI, keyed by these.
export const followUpCategories = [
  'training_guidance',
  'process_change',
  'documentation',
  'equipment',
  'other',
] as const

export type FollowUpCategory = (typeof followUpCategories)[number]

// At most this many subtasks on one follow up (AC-3).
export const maxFollowUpSubtasks = 30

// "Gjelder lærere" at create takes any number of teachers (AC-2); this only bounds the input.
export const maxFollowUpAffected = 100

// "Beskrivelse" (AC-3): what must be done, and when the need was found ("Når ble behovet
// oppdaget?", never after today in Europe/Oslo; checked in `saveFollowUpDocument`).
export const followUpDescriptionSchema = z.object({
  text: caseText(10000),
  foundOn: z.iso.date().optional(),
})

// One subtask as stored. `id` is a uuid the form makes, so ticking one item never rewrites
// another's identity; `doneOn` is the server's Oslo date of the tick, never the client's (AC-4).
export const followUpSubtaskSchema = z.object({
  id: z.uuid(),
  text: caseText(200),
  dueOn: z.iso.date().optional(),
  doneOn: z.iso.date().optional(),
})

function uniqueIds(items: readonly { readonly id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length
}

// "Deloppgaver" (AC-3, AC-4): one document, so every tick is a whole-section save against its
// version. The list may shrink and be reordered; an id appears once.
export const followUpSubtasksSchema = z.object({
  items: z
    .array(followUpSubtaskSchema)
    .max(maxFollowUpSubtasks)
    .refine(uniqueIds, { message: 'duplicate subtask id' }),
})

// What a subtasks save sends (AC-4): each item with `done`, never a `doneOn`; the server sets the
// date from `ctx.now`, and keeps the saved one for an item that was already done.
export const followUpSubtasksInputSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.uuid(),
        text: caseText(200),
        dueOn: z.iso.date().optional(),
        done: z.boolean(),
      }),
    )
    .max(maxFollowUpSubtasks)
    .refine(uniqueIds, { message: 'duplicate subtask id' }),
})

// "Fremdrift" (AC-3): one entry per progress note, never edited.
export const followUpProgressSchema = z.object({ text: caseText(4000) })

export type FollowUpDescription = z.output<typeof followUpDescriptionSchema>
export type FollowUpSubtask = z.output<typeof followUpSubtaskSchema>
export type FollowUpSubtasks = z.output<typeof followUpSubtasksSchema>
export type FollowUpSubtasksInput = z.input<typeof followUpSubtasksInputSchema>

// "Send til kontroll" (AC-6): the one way into control, from work, setting one controller.
export const followUpControl = {
  from: 'in_progress',
  to: 'for_control',
  role: 'controller',
} as const

// Who reads every section of a follow up (AC-3): the teachers it concerns and the controller too.
const sectionReaders = ['leader', 'owner', 'affected', 'controller'] as const

// A follow up (tiltak): the work someone must do after a deviation, a meeting or an
// observation, with an owner and a deadline (spec 0019). `for_control` is entered only by "Send
// til kontroll", never by a plain step move, so `in_progress` does not list it.
export const followUp = defineCaseType({
  key: 'follow_up',
  prefix: 'TIL',
  steps: {
    open: { stage: 'new', next: ['in_progress', 'closed'] },
    in_progress: { stage: 'in_progress', next: ['closed'] },
    for_control: { stage: 'in_progress', next: ['in_progress', 'closed'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'open',
  reopenStep: 'in_progress',
  // "Send tilbake" says what must be done (AC-6).
  reasonRequired: [{ from: 'for_control', to: 'in_progress' }],
  sectionRequired: [],
  // Out of control only the controller or a leader of the case moves it (AC-6).
  stepMovers: { for_control: ['leader', 'controller'] },
  // An open follow up always has its owner, so it never waits in other leaders' inboxes (AC-8).
  inboxLeadersSeeNew: false,
  // Nothing is made from a follow up (AC-10); deviations spawn them.
  spawns: [],
  categories: followUpCategories,
  fields: {
    title: 'required',
    // "Prioritet" on a follow up: the case's severity, not a second scale.
    severity: 'optional',
    class: 'optional',
    due: 'required',
    category: 'optional',
  },
  personRoles: ['reporter', 'affected', 'controller'],
  // The form always sends an owner; the creator counts as the default (AC-2), so a deputy may
  // own their own follow up with no class.
  defaultOwner: 'creator',
  creators: ['faglig_leder', 'deputy_lead'],
  // "Frist" is never before today at create (AC-2, `due_in_past`).
  refusePastDue: true,
  defaultAudience: 'standard',
  notesReaders: ['leader', 'owner'],
  // Teachers on a follow up do not see who else it concerns (AC-3).
  peopleReaders: ['leader', 'owner', 'controller'],
  sections: {
    description: {
      kind: 'document',
      schema: followUpDescriptionSchema,
      readers: sectionReaders,
      writers: ['leader', 'owner'],
    },
    // Only the leader and the owner tick, so the controller checks the work but never does it.
    subtasks: {
      kind: 'document',
      schema: followUpSubtasksSchema,
      readers: sectionReaders,
      writers: ['leader', 'owner'],
    },
    progress: {
      kind: 'entries',
      schema: followUpProgressSchema,
      readers: sectionReaders,
      writers: ['leader', 'owner', 'controller'],
    },
  },
})

// AC-4: a subtask with a deadline that has passed and is not done shows "Forfalt".
export function subtaskOverdue(
  item: Pick<FollowUpSubtask, 'dueOn' | 'doneOn'>,
  today: string,
): boolean {
  return (
    item.dueOn !== undefined && item.doneOn === undefined && item.dueOn < today
  )
}
