import { defineCaseType } from '../define.ts'

// The value lists of a follow up (spec 0019, AC-1). Their words live in the UI, keyed by these.
export const followUpCategories = [
  'training_guidance',
  'process_change',
  'documentation',
  'equipment',
  'other',
] as const

export type FollowUpCategory = (typeof followUpCategories)[number]

// A follow up (tiltak): the work someone must do after a deviation, a meeting or an
// observation, with an owner and a deadline (spec 0019). The sections (description, subtasks,
// progress) come with the next milestone; `for_control` is entered only by "Send til kontroll",
// never by a plain step move, so `in_progress` does not list it.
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
  categories: followUpCategories,
  fields: {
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
  defaultAudience: 'standard',
  notesReaders: ['leader', 'owner'],
  // Teachers on a follow up do not see who else it concerns (AC-3).
  peopleReaders: ['leader', 'owner', 'controller'],
  sections: {},
})
