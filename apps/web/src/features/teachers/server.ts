import {
  addCompetenceForm,
  addContinuingEducationForm,
  approvalPeriodForm,
  authorisableClassSchema,
  removeCompetenceForm,
  removeContinuingEducationForm,
  saveCompetenceForm,
  teacherContactForm,
  teacherEmploymentForm,
  teacherListSortSchema,
  teacherListStatusSchema,
  teacherTeachingForm,
} from '@gront-lys/core/people'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addContinuingEducationAction,
  addTeacherCompetenceAction,
  getMyTeacherCardAction,
  getTeacherCardAction,
  listTeachersAction,
  removeContinuingEducationAction,
  removeTeacherCompetenceAction,
  saveApprovalPeriodAction,
  saveTeacherCompetenceAction,
  saveTeacherContactAction,
  saveTeacherEmploymentAction,
  saveTeacherTeachingAction,
} from './actions'
import { myApprovalTodayAction } from './my-approval'

// The teacher list and card's server functions (spec 0013). The list and every write but the
// contact are the active faglig leder's; a card opens for the leader and for its own teacher or
// deputy. Everyone else gets `not_found`, as if the page did not exist (AC-1). A closed school
// answers `read_only` to every write, from `can`.

const hide = { hideForbidden: true } as const

export const listTeachers = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      z.object({
        q: z.string().trim().max(100).optional(),
        status: teacherListStatusSchema,
        page: z.int().min(1),
        classCode: authorisableClassSchema.optional(),
        sort: teacherListSortSchema.optional(),
      }),
    ),
  )
  .handler(
    schoolHandler('teacher.list', (ctx) => listTeachersAction(ctx), hide),
  )

export const getTeacherCard = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ memberId: z.uuid() })))
  .handler(
    schoolHandler('teacher.viewCard', (ctx) => getTeacherCardAction(ctx), {
      ...hide,
      target: (data) => data.memberId,
      // Recorded once per session per card, never for your own (spec 0016, AC-6).
      audit: { kind: 'teacher_card_viewed' },
    }),
  )

// "Mitt lærerkort": the own card, whose id the server knows. Every member may ask; office gets
// `not_found`.
export const getMyTeacherCard = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('school.open', (ctx) => getMyTeacherCardAction(ctx), hide),
  )

// I dag's rows about the viewer's own approval (issue 238). Every member may ask; office gets
// `not_found`, the faglig leder no rows (the board has them).
export const myApprovalToday = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('school.open', (ctx) => myApprovalTodayAction(ctx), hide),
  )

// The card's gate first (leader or own card), then the write key inside the action.
export const saveTeacherContact = createServerFn({ method: 'POST' })
  .validator(schoolInput(teacherContactForm))
  .handler(
    schoolHandler('teacher.viewCard', (ctx) => saveTeacherContactAction(ctx), {
      ...hide,
      target: (data) => data.memberId,
    }),
  )

export const saveTeacherEmployment = createServerFn({ method: 'POST' })
  .validator(schoolInput(teacherEmploymentForm))
  .handler(
    schoolHandler(
      'teacher.editCard',
      (ctx) => saveTeacherEmploymentAction(ctx),
      {
        ...hide,
        target: (data) => data.memberId,
        // "Sluttet" deactivates the member, which steps up on Personer too (spec 0014, AC-8).
        stepUp: (data) => data.status === 'left',
      },
    ),
  )

// "Godkjenning og etterutdanning" (spec 0023, AC-14): the leader's writes, on the card's person.
export const saveApprovalPeriod = createServerFn({ method: 'POST' })
  .validator(schoolInput(approvalPeriodForm))
  .handler(
    schoolHandler('teacher.editCard', (ctx) => saveApprovalPeriodAction(ctx), {
      ...hide,
      target: (data) => data.memberId,
    }),
  )

export const addContinuingEducation = createServerFn({ method: 'POST' })
  .validator(schoolInput(addContinuingEducationForm))
  .handler(
    schoolHandler(
      'teacher.editCard',
      (ctx) => addContinuingEducationAction(ctx),
      { ...hide, target: (data) => data.memberId },
    ),
  )

export const removeContinuingEducation = createServerFn({ method: 'POST' })
  .validator(schoolInput(removeContinuingEducationForm))
  .handler(
    schoolHandler(
      'teacher.editCard',
      (ctx) => removeContinuingEducationAction(ctx),
      { ...hide, target: (data) => data.memberId },
    ),
  )

export const saveTeacherTeaching = createServerFn({ method: 'POST' })
  .validator(schoolInput(teacherTeachingForm))
  .handler(
    schoolHandler('teacher.editCard', (ctx) => saveTeacherTeachingAction(ctx), {
      ...hide,
      target: (data) => data.memberId,
    }),
  )

export const addTeacherCompetence = createServerFn({ method: 'POST' })
  .validator(schoolInput(addCompetenceForm))
  .handler(
    schoolHandler(
      'teacher.editCard',
      (ctx) => addTeacherCompetenceAction(ctx),
      { ...hide, target: (data) => data.memberId },
    ),
  )

export const saveTeacherCompetence = createServerFn({ method: 'POST' })
  .validator(schoolInput(saveCompetenceForm))
  .handler(
    schoolHandler(
      'teacher.editCard',
      (ctx) => saveTeacherCompetenceAction(ctx),
      hide,
    ),
  )

export const removeTeacherCompetence = createServerFn({ method: 'POST' })
  .validator(schoolInput(removeCompetenceForm))
  .handler(
    schoolHandler(
      'teacher.editCard',
      (ctx) => removeTeacherCompetenceAction(ctx),
      hide,
    ),
  )
