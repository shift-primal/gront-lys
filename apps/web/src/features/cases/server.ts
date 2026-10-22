import {
  caseFieldsChange,
  caseListCursor,
  caseListFiltersFor,
  deviation,
  followUpListFilters,
  meetingPlanSchema,
  moveCaseForm,
  newFollowUpForm,
  reasonForm,
  reportDeviationForm,
} from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  caseByReferenceAction,
  confirmMinutesAction,
  moveCaseAction,
  moveMeetingAction,
  olderCaseLinesAction,
  reportDeviationAction,
  reportOptionsAction,
  saveCaseSectionAction,
  saveMinutesAndCloseAction,
  updateCaseFieldsAction,
} from './actions'
import {
  addCaseEntryAction,
  changeCasePersonAction,
  shareCaseEntryAction,
} from './entry-actions'
import {
  createFollowUpAction,
  followUpOptionsAction,
  listFollowUpsAction,
  sendFollowUpToControlAction,
} from './follow-up-actions'
import { listDeviationsAction } from './list-actions'
import { redactCaseEventAction } from './redact-action'
import { listSakerAction } from './saker-actions'

// The case server functions of spec 0007. The bodies live in `actions.ts`.

export const reportDeviation = createServerFn({ method: 'POST' })
  .validator(schoolInput(reportDeviationForm))
  .handler(schoolHandler('case.create', reportDeviationAction))

// Anything that is not a short string reads as no reference, so it answers not found and
// never a failed validation (AC-9).
export const caseByReference = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      z.object({
        reference: z.string().max(40).catch(''),
      }),
    ),
  )
  .handler(schoolHandler('case.read', caseByReferenceAction))

// "Vis eldre" (AC-9), from the ids the page already holds.
export const olderCaseLines = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(z.object({ caseId: z.uuid(), beforeEventId: z.uuid() })),
  )
  .handler(schoolHandler('case.read', olderCaseLinesAction))

export const moveCase = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        to: z.string().min(1).max(40),
        noteId: z.uuid().optional(),
        note: moveCaseForm.shape.note,
        reason: z.string().max(1000).optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', moveCaseAction))

// "Ansvar og frist" (spec 0007, AC-12), the category included (spec 0018, AC-1).
export const updateCaseFields = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        fields: caseFieldsChange,
      }),
    ),
  )
  .handler(schoolHandler('case.update', updateCaseFieldsAction))

// Every document section of a deviation, the description first (spec 0018, AC-4), a follow up's
// description and subtasks (spec 0019, AC-3, AC-4), and a meeting's agenda, minutes and leader
// note (spec 0020, AC-4, AC-5), a TEA deviation's step sections (spec 0021, AC-4) and a
// hospitering's sections (spec 0026, AC-3). Core checks the content against the section's schema, so the
// validator only bounds its shape.
export const saveCaseSection = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        // The document sections of the deviation (spec 0018, API surface) and the follow up
        // (spec 0019); core refuses one the case's type does not declare.
        key: z.enum([
          'description',
          'parties',
          'assessment',
          'conclusion',
          'subtasks',
          // A meeting's (spec 0020, AC-4, AC-5); its plan moves with "Flytt møtet".
          'agenda',
          'minutes',
          'leader_note',
          // A TEA deviation's (spec 0021, AC-4), each only at its own steps.
          'report',
          'triage',
          'investigation',
          'correction',
          'notification',
          'verification',
          // A hospitering's (spec 0026, AC-3), each only at its own steps. A meeting's plan has
          // the same key and is refused here (`saveCaseSectionAction`).
          'plan',
          'observation',
          'reflection',
          'joint_closing',
          'leader_comment',
        ]),
        content: z.record(z.string(), z.unknown()),
        expectedSectionVersion: z.number().int().nonnegative().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', saveCaseSectionAction))

// "Flytt møtet" (spec 0020, AC-7): the date and the plan in one save; a new date needs a reason.
// Core checks the plan against its schema.
export const moveMeeting = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        expectedPlanVersion: z.number().int().nonnegative().optional(),
        dueOn: z.iso.date(),
        plan: meetingPlanSchema,
        reason: z.string().max(1000).optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', moveMeetingAction))

// "Referat" saved, and with `close` the meeting closed in the same change when nothing blocks
// (spec 0020, AC-10, "Lagre referat og lukk"). Core checks the content against the schema.
export const saveMinutesAndClose = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        expectedSectionVersion: z.number().int().nonnegative().optional(),
        content: z.record(z.string(), z.unknown()),
        close: z.boolean(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', saveMinutesAndCloseAction))

// "Jeg har lest referatet" (spec 0020, AC-11): a participant's receipt for the minutes version
// the page showed. `case.read` lets every member in; `can`'s `confirmMinutes` decides.
export const confirmMinutes = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        receiptId: z.uuid(),
        sectionVersion: z.number().int().min(1),
      }),
    ),
  )
  .handler(schoolHandler('case.read', confirmMinutesAction))

export const reportOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.create', reportOptionsAction))

// "Fakta" and "Uttalelser" (spec 0018, AC-7), a follow up's "Fremdrift" (spec 0019, AC-3) and a
// meeting's "Vedtak" (spec 0020, AC-4): one new entry, shared at once when asked. Core checks the
// content against the section's schema.
export const addCaseEntry = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        id: z.uuid(),
        key: z.string().min(1).max(40),
        content: z.record(z.string(), z.unknown()),
        share: z.boolean().optional(),
        correctsEventId: z.uuid().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', addCaseEntryAction))

// Share one entry with the affected teacher, or stop sharing it (spec 0018, AC-7).
export const shareCaseEntry = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        key: z.string().min(1).max(40),
        entryEventId: z.uuid(),
        shared: z.boolean(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', shareCaseEntryAction))

// Add or remove the affected teacher from "Personer" or the suggestion (spec 0018, AC-5).
export const changeCasePerson = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        memberId: z.uuid(),
        // The controller is named so that `can` refuses it (spec 0019, AC-6).
        role: z.enum(['affected', 'controller']),
        add: z.boolean(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', changeCasePersonAction))

// The deviation list (spec 0018, AC-13, AC-14). Every filter falls back to its default on a
// value it does not know, and a malformed `after` is page one, so this never fails validation.
export const listDeviations = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      caseListFiltersFor(deviation.categories).extend({
        after: caseListCursor,
      }),
    ),
  )
  .handler(schoolHandler('case.list', listDeviationsAction))

// "Nytt tiltak" (spec 0019, AC-2). The form's id makes a repeat land on the first case.
// Made from a case ("Opprett tiltak", AC-10), it names the source.
export const createFollowUp = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      newFollowUpForm.extend({
        sourceCaseId: z.uuid().optional(),
        // The meeting decision it is made from (spec 0020, AC-9).
        sourceEventId: z.uuid().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.create', createFollowUpAction))

// With a source, also the prefill "Opprett tiltak" opens with (spec 0019, AC-10).
export const followUpOptions = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      z.object({
        sourceCaseId: z.uuid().optional(),
        sourceEventId: z.uuid().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.create', followUpOptionsAction))

// "Tiltak" (spec 0019, AC-12). Like the deviation list, a bad value falls back to its default.
export const listFollowUps = createServerFn({ method: 'GET' })
  .validator(schoolInput(followUpListFilters.extend({ after: caseListCursor })))
  .handler(schoolHandler('case.list', listFollowUpsAction))

// "Send til kontroll" (spec 0019, AC-6): the one way into control, naming its controller.
export const sendFollowUpToControl = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        controllerMemberId: z.uuid(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', sendFollowUpToControlAction))

// "Fjern innhold" (spec 0024, AC-1): remove one timeline event's text, with a reason. It cannot
// be undone, so a session not confirmed in the last 10 minutes steps up first (spec 0014, AC-8).
export const redactCaseEvent = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(reasonForm.extend({ caseId: z.uuid(), eventId: z.uuid() })),
  )
  .handler(
    schoolHandler('case.update', redactCaseEventAction, { stepUp: true }),
  )

// Saker (spec 0032, AC-14): every open case the member may see, of every kind.
export const listSaker = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.list', listSakerAction))
