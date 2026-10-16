import {
  caseFieldsChange,
  moveCaseForm,
  reportDeviationForm,
} from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  caseByReferenceAction,
  moveCaseAction,
  olderCaseLinesAction,
  reportDeviationAction,
  reportOptionsAction,
  saveDeviationSectionAction,
  updateCaseFieldsAction,
} from './actions'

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

// Every document section of a deviation, the description first (spec 0018, AC-4). Core checks
// the content against the section's schema, so the validator only bounds its shape.
export const saveDeviationSection = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        // The deviation's document sections (spec 0018, API surface); core refuses one the type
        // does not declare yet.
        key: z.enum(['description', 'parties', 'assessment', 'conclusion']),
        content: z.record(z.string(), z.unknown()),
        expectedSectionVersion: z.number().int().nonnegative().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', saveDeviationSectionAction))

export const reportOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.create', reportOptionsAction))
