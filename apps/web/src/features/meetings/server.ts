import {
  meetingListCursor,
  meetingListFilters,
  newMeetingForm,
} from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  createMeetingAction,
  listMeetingsAction,
  meetingOptionsAction,
} from './actions'

// The meeting server functions of spec 0020. The bodies live in `actions.ts`.

// "Nytt møte" (AC-3). The form's id makes a repeat land on the first meeting. With
// `sourceCaseId` it is "Ta opp i møte" on that deviation (AC-13).
export const createMeeting = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(newMeetingForm.extend({ sourceCaseId: z.uuid().optional() })),
  )
  .handler(schoolHandler('case.create', createMeetingAction))

// What "Nytt møte" offers this organiser (AC-2, AC-3), and with `sourceCaseId` the prefill "Ta
// opp i møte" opens with (AC-13).
export const meetingOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ sourceCaseId: z.uuid().optional() })))
  .handler(schoolHandler('case.create', meetingOptionsAction))

// "Møter" (AC-14). A malformed `after` is page one and a bad filter value falls back to its
// default, so this never fails validation.
export const listMeetings = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(meetingListFilters.extend({ after: meetingListCursor })),
  )
  .handler(schoolHandler('case.list', listMeetingsAction))
