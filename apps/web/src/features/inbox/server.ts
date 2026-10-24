import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import { myInboxAction, myInboxCountAction } from './actions'

export const myInbox = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.list', (ctx) => myInboxAction(ctx)))

export const myInboxCount = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.list', (ctx) => myInboxCountAction(ctx)))
