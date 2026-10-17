import { meetingListCursor, newMeetingForm } from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  createMeetingAction,
  listMeetingsAction,
  meetingOptionsAction,
} from './actions'

// The meeting server functions of spec 0020. The bodies live in `actions.ts`.

// "Nytt møte" (AC-3). The form's id makes a repeat land on the first meeting.
export const createMeeting = createServerFn({ method: 'POST' })
  .validator(schoolInput(newMeetingForm))
  .handler(schoolHandler('case.create', createMeetingAction))

// What "Nytt møte" offers this organiser (AC-2, AC-3).
export const meetingOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.create', meetingOptionsAction))

// "Møter", "Kommende" (AC-14). A malformed `after` is page one, so this never fails validation.
export const listMeetings = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ after: meetingListCursor })))
  .handler(schoolHandler('case.list', listMeetingsAction))
