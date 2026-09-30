import { z } from 'zod'
import { defineCaseType } from '../define.ts'
import { caseText } from '../values.ts'

export const deviation = defineCaseType({
  key: 'deviation',
  prefix: 'AVV',
  steps: {
    reported: { stage: 'new', next: ['handling', 'closed'] },
    handling: { stage: 'in_progress', next: ['closed'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'reported',
  reopenStep: 'handling',
  reasonRequired: [],
  fields: { severity: 'optional', class: 'optional', due: 'optional' },
  personRoles: ['reporter', 'affected'],
  defaultOwner: 'faglig_leder',
  creators: ['faglig_leder', 'deputy_lead', 'teacher', 'office'],
  defaultAudience: 'standard',
  // The affected teacher reads neither the notes nor who else is on the case (who reported).
  notesReaders: ['leader', 'owner'],
  peopleReaders: ['leader', 'owner'],
  sections: {
    description: {
      kind: 'document',
      schema: z.object({ text: caseText(10000) }),
      readers: ['leader', 'owner', 'reporter'],
      writers: ['owner', 'reporter'],
    },
    facts: {
      kind: 'entries',
      schema: z.object({ text: caseText(4000) }),
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
      shareTo: 'affected',
    },
  },
})
