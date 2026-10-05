import { inviteMemberForm } from '@gront-lys/core/tenancy'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  inviteMemberAction,
  listPeopleAction,
  resendMemberInviteAction,
  withdrawMemberInviteAction,
} from './actions'

const delivery = z.enum(['email', 'link'])

async function baseURL() {
  return (await import('#/features/auth/server')).serverContext().env
    .BETTER_AUTH_URL
}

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
  .validator(schoolInput(inviteMemberForm.extend({ delivery })))
  .handler(
    schoolHandler(
      'member.invite',
      async (ctx) => inviteMemberAction(ctx, { baseURL: await baseURL() }),
      { hideForbidden: true },
    ),
  )

export const resendMemberInvite = createServerFn({ method: 'POST' })
  .validator(schoolInput(z.object({ memberId: z.uuid(), delivery })))
  .handler(
    schoolHandler(
      'member.invite',
      async (ctx) =>
        resendMemberInviteAction(ctx, { baseURL: await baseURL() }),
      { hideForbidden: true, target: (data) => data.memberId },
    ),
  )

export const withdrawMemberInvite = createServerFn({ method: 'POST' })
  .validator(schoolInput(z.object({ memberId: z.uuid() })))
  .handler(
    schoolHandler(
      'member.withdrawInvite',
      (ctx) => withdrawMemberInviteAction(ctx),
      { hideForbidden: true, target: (data) => data.memberId },
    ),
  )
