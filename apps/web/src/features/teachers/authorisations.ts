import {
  addAuthorisationsForm,
  confirmAuthorisationForm,
  endAuthorisationForm,
  removeAuthorisationForm,
  specialEducationForm,
} from '@gront-lys/core/people'
import { createServerFn } from '@tanstack/react-start'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addAuthorisationsAction,
  confirmAuthorisationAction,
  endAuthorisationAction,
  removeAuthorisationAction,
  saveSpecialEducationAction,
} from './authorisation-actions'

// The class authorisation server functions (spec 0015). Every write is the active faglig leder's
// (`authorisation.confirm`); everyone else gets `not_found`, as if the card had no such section
// (AC-1). A closed school answers `read_only`, from `can`.

const hide = { hideForbidden: true } as const

export const addAuthorisations = createServerFn({ method: 'POST' })
  .validator(schoolInput(addAuthorisationsForm))
  .handler(
    schoolHandler(
      'authorisation.confirm',
      (ctx) => addAuthorisationsAction(ctx),
      { ...hide, target: (data) => data.memberId },
    ),
  )

export const confirmAuthorisation = createServerFn({ method: 'POST' })
  .validator(schoolInput(confirmAuthorisationForm))
  .handler(
    schoolHandler(
      'authorisation.confirm',
      (ctx) => confirmAuthorisationAction(ctx),
      hide,
    ),
  )

export const endAuthorisation = createServerFn({ method: 'POST' })
  .validator(schoolInput(endAuthorisationForm))
  .handler(
    schoolHandler(
      'authorisation.confirm',
      (ctx) => endAuthorisationAction(ctx),
      hide,
    ),
  )

export const removeAuthorisation = createServerFn({ method: 'POST' })
  .validator(schoolInput(removeAuthorisationForm))
  .handler(
    schoolHandler(
      'authorisation.confirm',
      (ctx) => removeAuthorisationAction(ctx),
      hide,
    ),
  )

// "Spesialutdanning" (spec 0023, AC-21).
export const saveSpecialEducation = createServerFn({ method: 'POST' })
  .validator(schoolInput(specialEducationForm))
  .handler(
    schoolHandler(
      'authorisation.confirm',
      (ctx) => saveSpecialEducationAction(ctx),
      hide,
    ),
  )
