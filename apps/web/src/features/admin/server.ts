import {
  createSchoolForm,
  dpaFields,
  inviteLeaderForm,
} from '@gront-lys/core/platform'
import { isSystemAdmin } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'
import {
  platformDeps,
  platformHandler,
  platformInput,
} from '#/features/access/platform-fn'
import {
  checkOrgNumberAction,
  createSchoolAction,
  getSchoolAction,
  inviteLeaderAction,
  listSchoolsAction,
  recordDpaAction,
  resendLeaderInviteAction,
  withdrawLeaderInviteAction,
} from './actions'

// The admin area's server functions (spec 0008). Every one answers `not_found` to anyone who is
// not a system admin (AC-2), checked on each call.

export const listSchools = createServerFn({ method: 'GET' })
  .validator(platformInput(z.object({ page: z.int().min(1) })))
  .handler(platformHandler('school.list', listSchoolsAction))

export const getSchoolAdmin = createServerFn({ method: 'GET' })
  .validator(platformInput(z.object({ schoolId: z.uuid() })))
  .handler(platformHandler('school.list', getSchoolAction))

export const checkOrgNumber = createServerFn({ method: 'GET' })
  .validator(
    platformInput(z.object({ orgNumber: z.string().regex(/^\d{9}$/) })),
  )
  .handler(platformHandler('school.list', checkOrgNumberAction))

export const createSchool = createServerFn({ method: 'POST' })
  .validator(platformInput(createSchoolForm))
  .handler(platformHandler('school.create', createSchoolAction))

export const recordDpa = createServerFn({ method: 'POST' })
  .validator(
    platformInput(
      dpaFields.extend({ schoolId: z.uuid(), version: z.int().min(1) }),
    ),
  )
  .handler(platformHandler('school.dpa', recordDpaAction))

export const inviteLeader = createServerFn({ method: 'POST' })
  .validator(platformInput(inviteLeaderForm.extend({ schoolId: z.uuid() })))
  .handler(
    platformHandler('leader.invite', async (ctx) =>
      inviteLeaderAction(ctx, {
        baseURL: (await import('#/features/auth/server')).serverContext().env
          .BETTER_AUTH_URL,
      }),
    ),
  )

// The guard reads `.validator(platformInput(…))` on each chain, so the shape stays inline.
const leaderShape = { schoolId: z.uuid(), memberId: z.uuid() }

export const resendLeaderInvite = createServerFn({ method: 'POST' })
  .validator(platformInput(z.object(leaderShape)))
  .handler(
    platformHandler('leader.resend', async (ctx) =>
      resendLeaderInviteAction(ctx, {
        baseURL: (await import('#/features/auth/server')).serverContext().env
          .BETTER_AUTH_URL,
      }),
    ),
  )

export const withdrawLeaderInvite = createServerFn({ method: 'POST' })
  .validator(platformInput(z.object(leaderShape)))
  .handler(platformHandler('leader.withdraw', withdrawLeaderInviteAction))

// Whether the signed in account is a system admin (spec 0008, AC-2, AC-16), read on the platform
// connection. Signed out answers `unauthenticated`, which callers treat as no.
export const amISystemAdmin = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(async ({ userId }) => ({
      ok: true as const,
      value: await isSystemAdmin((await platformDeps()).db, { userId }),
    })),
  )
