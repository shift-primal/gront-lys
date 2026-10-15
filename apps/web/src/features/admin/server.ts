import {
  createSchoolForm,
  dpaFields,
  inviteLeaderForm,
  renameSchoolForm,
} from '@gront-lys/core/platform'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { platformHandler, platformInput } from '#/features/access/platform-fn'
import {
  checkOrgNumberAction,
  closeSchoolAction,
  createSchoolAction,
  getSchoolAction,
  inviteLeaderAction,
  listSchoolsAction,
  recordDpaAction,
  renameSchoolAction,
  resendLeaderInviteAction,
  resetLeaderTwoFactorAction,
  setSchoolStatusAction,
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
  .validator(
    platformInput(
      inviteLeaderForm.extend({
        schoolId: z.uuid(),
        delivery: z.enum(['email', 'link']),
      }),
    ),
  )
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
  .validator(
    platformInput(
      z.object({ ...leaderShape, delivery: z.enum(['email', 'link']) }),
    ),
  )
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

export const renameSchool = createServerFn({ method: 'POST' })
  .validator(
    platformInput(
      renameSchoolForm.extend({ schoolId: z.uuid(), version: z.int().min(1) }),
    ),
  )
  .handler(platformHandler('school.rename', renameSchoolAction))

// The spec's `setSchoolStatus`, as two functions so each logs its own action.
export const pauseSchool = createServerFn({ method: 'POST' })
  .validator(platformInput(z.object({ schoolId: z.uuid() })))
  .handler(
    platformHandler('school.pause', setSchoolStatusAction('suspended'), {
      stepUp: true,
    }),
  )

export const resumeSchool = createServerFn({ method: 'POST' })
  .validator(platformInput(z.object({ schoolId: z.uuid() })))
  .handler(
    platformHandler('school.resume', setSchoolStatusAction('active'), {
      stepUp: true,
    }),
  )

export const closeSchool = createServerFn({ method: 'POST' })
  .validator(
    platformInput(
      z.object({ schoolId: z.uuid(), confirmSlug: z.string().max(100) }),
    ),
  )
  .handler(platformHandler('school.close', closeSchoolAction, { stepUp: true }))

// Support's two factor reset of the school's leader (spec 0014, AC-12), behind step up.
export const resetLeaderTwoFactor = createServerFn({ method: 'POST' })
  .validator(platformInput(z.object({ schoolId: z.uuid() })))
  .handler(
    platformHandler(
      'leader.resetTwoFactor',
      async (ctx) =>
        resetLeaderTwoFactorAction(
          ctx,
          (await import('./leader-reset')).leaderResetDeps(),
        ),
      { stepUp: true },
    ),
  )
