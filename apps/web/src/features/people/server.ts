import { assignableRoleSchema, inviteMemberForm } from '@gront-lys/core/tenancy'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  changeMemberRoleAction,
  deactivateMemberAction,
  inviteMemberAction,
  listPeopleAction,
  reactivateMemberAction,
  resendMemberInviteAction,
  resetMemberTwoFactorAction,
  sendMemberResetAction,
  withdrawMemberInviteAction,
} from './actions'

const delivery = z.enum(['email', 'link'])

const member = z.object({ memberId: z.uuid() })

async function env() {
  return (await import('#/features/auth/server')).serverContext().env
}

async function baseURL() {
  return (await env()).BETTER_AUTH_URL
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
    schoolHandler(
      'member.list',
      async (ctx) =>
        listPeopleAction(
          ctx,
          new Date(),
          (await env()).EMAIL_TRANSPORT !== 'disabled',
        ),
      { hideForbidden: true },
    ),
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
  .validator(schoolInput(member))
  .handler(
    schoolHandler(
      'member.withdrawInvite',
      (ctx) => withdrawMemberInviteAction(ctx),
      { hideForbidden: true, target: (data) => data.memberId },
    ),
  )

export const deactivateMember = createServerFn({ method: 'POST' })
  .validator(schoolInput(member))
  .handler(
    schoolHandler('member.deactivate', (ctx) => deactivateMemberAction(ctx), {
      hideForbidden: true,
      stepUp: true,
      target: (data) => data.memberId,
    }),
  )

export const reactivateMember = createServerFn({ method: 'POST' })
  .validator(schoolInput(member))
  .handler(
    schoolHandler('member.reactivate', (ctx) => reactivateMemberAction(ctx), {
      hideForbidden: true,
      stepUp: true,
      target: (data) => data.memberId,
    }),
  )

export const changeMemberRole = createServerFn({ method: 'POST' })
  .validator(schoolInput(member.extend({ to: assignableRoleSchema })))
  .handler(
    schoolHandler('member.changeRole', (ctx) => changeMemberRoleAction(ctx), {
      hideForbidden: true,
      stepUp: true,
      target: (data) => data.memberId,
    }),
  )

export const sendMemberReset = createServerFn({ method: 'POST' })
  .validator(schoolInput(member))
  .handler(
    schoolHandler(
      'member.resetAccess',
      async (ctx) =>
        sendMemberResetAction(ctx, (await import('./reset')).resetDeps()),
      { hideForbidden: true, stepUp: true, target: (data) => data.memberId },
    ),
  )

// "Tilbakestill to-trinns" (spec 0014, AC-11), behind step up. A reset is part of
// `member.resetAccess` (spec 0004: "reset passwords and two factor").
export const resetMemberTwoFactor = createServerFn({ method: 'POST' })
  .validator(schoolInput(member))
  .handler(
    schoolHandler(
      'member.resetAccess',
      async (ctx) =>
        resetMemberTwoFactorAction(
          ctx,
          (await import('./two-factor-reset')).twoFactorResetDeps(),
        ),
      { hideForbidden: true, stepUp: true, target: (data) => data.memberId },
    ),
  )
