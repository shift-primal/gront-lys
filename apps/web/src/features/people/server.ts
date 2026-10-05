import { inviteMemberForm } from '@gront-lys/core/tenancy'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import { inviteMemberAction, listPeopleAction } from './actions'

// The people page's server functions (spec 0010). Only the active faglig leder reaches them;
// everyone else gets `not_found`, as if the page did not exist (AC-2).

export const listPeople = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      z.object({ page: z.int().min(1), showDeactivated: z.boolean() }),
    ),
  )
  .handler(
    schoolHandler('member.list', (ctx) => listPeopleAction(ctx), {
      hideForbidden: true,
    }),
  )

export const inviteMember = createServerFn({ method: 'POST' })
  .validator(schoolInput(inviteMemberForm))
  .handler(
    schoolHandler(
      'member.invite',
      async (ctx) =>
        inviteMemberAction(ctx, {
          baseURL: (await import('#/features/auth/server')).serverContext().env
            .BETTER_AUTH_URL,
        }),
      { hideForbidden: true },
    ),
  )
