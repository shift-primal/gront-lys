import {
  addClassForm,
  removeClassForm,
  schoolAddressForm,
  schoolContactForm,
  schoolIdentityForm,
  teaDateForm,
} from '@gront-lys/core/tenancy'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addOfferedClassAction,
  getSchoolInfoAction,
  removeOfferedClassAction,
  savePostalAddressAction,
  saveSchoolContactAction,
  saveSchoolIdentityAction,
  saveVisitAddressAction,
  setClassTeaDateAction,
} from './actions'

// The school page's server functions (spec 0011). Only the active faglig leder reaches them;
// everyone else gets `not_found`, as if the page did not exist (AC-1). A closed school answers
// `read_only` to every write, from `can`.

const hide = { hideForbidden: true } as const

export const getSchoolInfo = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('school.viewInfo', (ctx) => getSchoolInfoAction(ctx), hide),
  )

export const saveSchoolIdentity = createServerFn({ method: 'POST' })
  .validator(schoolInput(schoolIdentityForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => saveSchoolIdentityAction(ctx),
      hide,
    ),
  )

export const saveVisitAddress = createServerFn({ method: 'POST' })
  .validator(schoolInput(schoolAddressForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => saveVisitAddressAction(ctx),
      hide,
    ),
  )

export const savePostalAddress = createServerFn({ method: 'POST' })
  .validator(schoolInput(schoolAddressForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => savePostalAddressAction(ctx),
      hide,
    ),
  )

export const saveSchoolContact = createServerFn({ method: 'POST' })
  .validator(schoolInput(schoolContactForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => saveSchoolContactAction(ctx),
      hide,
    ),
  )

export const addOfferedClass = createServerFn({ method: 'POST' })
  .validator(schoolInput(addClassForm))
  .handler(
    schoolHandler('school.editInfo', (ctx) => addOfferedClassAction(ctx), hide),
  )

export const setClassTeaDate = createServerFn({ method: 'POST' })
  .validator(schoolInput(teaDateForm))
  .handler(
    schoolHandler('school.editInfo', (ctx) => setClassTeaDateAction(ctx), hide),
  )

export const removeOfferedClass = createServerFn({ method: 'POST' })
  .validator(schoolInput(removeClassForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => removeOfferedClassAction(ctx),
      hide,
    ),
  )
