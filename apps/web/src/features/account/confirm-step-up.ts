import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'

// "Bekreft at det er deg" (spec 0014, AC-7). The body lives in step-up-action.ts, server only,
// so the browser bundle carries none of it.
export const stepUpAnswer = z.object({
  password: z.string().min(1).max(128).optional(),
  code: z.string().trim().min(1).max(32).optional(),
})

// Open to every signed in account: the step up guards actions, and an account still setting up
// two factor has none it could reach.
export const confirmStepUp = createServerFn({ method: 'POST' })
  .validator(accountInput(stepUpAnswer))
  .handler(
    accountHandler(
      async (ctx) => {
        const { confirmStepUpAction, stepUpDeps } = await import(
          './step-up-action'
        )
        return confirmStepUpAction(ctx, await stepUpDeps())
      },
      { requiresTwoFactor: false },
    ),
  )
