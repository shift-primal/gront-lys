import {
  addAuthorisationsForm,
  confirmAuthorisationForm,
} from '@gront-lys/core/people'
import { createServerFn } from '@tanstack/react-start'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addAuthorisationsAction,
  confirmAuthorisationAction,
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
