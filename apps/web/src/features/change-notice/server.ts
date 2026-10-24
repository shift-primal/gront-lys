import {
  addChangeEntryForm,
  changeEntryIdForm,
  dismissLineForm,
  markSentForm,
} from '@gront-lys/core/notice'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addChangeEntryAction,
  dismissChangeLineAction,
  getChangeNoticeAction,
  markChangeNoticeSentAction,
  removeChangeEntryAction,
  startChangeNoticeAction,
} from './actions'

// The change notice's server functions (spec 0038). Only the active faglig leder reaches them;
// everyone else gets `not_found` (AC-1). A closed school answers `read_only` to every write.

const hide = { hideForbidden: true } as const

export const getChangeNotice = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('school.viewInfo', (ctx) => getChangeNoticeAction(ctx), hide),
  )

export const startChangeNotice = createServerFn({ method: 'POST' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => startChangeNoticeAction(ctx),
      hide,
    ),
  )

export const dismissChangeLine = createServerFn({ method: 'POST' })
  .validator(schoolInput(dismissLineForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => dismissChangeLineAction(ctx),
      hide,
    ),
  )

// "Angre" on a dismissal and "Fjern" on a manual entry: both delete a pending entry.
export const removeChangeEntry = createServerFn({ method: 'POST' })
  .validator(schoolInput(changeEntryIdForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => removeChangeEntryAction(ctx),
      hide,
    ),
  )

export const addChangeEntry = createServerFn({ method: 'POST' })
  .validator(schoolInput(addChangeEntryForm))
  .handler(
    schoolHandler('school.editInfo', (ctx) => addChangeEntryAction(ctx), hide),
  )

export const markChangeNoticeSent = createServerFn({ method: 'POST' })
  .validator(schoolInput(markSentForm))
  .handler(
    schoolHandler(
      'school.editInfo',
      (ctx) => markChangeNoticeSentAction(ctx),
      hide,
    ),
  )
