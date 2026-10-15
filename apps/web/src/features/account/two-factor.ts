import { twoFactorRequired } from '@gront-lys/core/auth'
import { accountSecurityFacts } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'

// /konto/to-trinn's state (spec 0014, AC-1, AC-2, AC-4): whether two factor is on, whether the
// account's roles require it, and how many recovery codes are still unused. The codes are read
// through Better Auth's server only `viewBackupCodes` and only counted; none leaves the server.
// Open to an account that still has to set it up, since this is where it does so.
export const myTwoFactor = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ tx, userId }) => {
        const facts = await accountSecurityFacts(tx, { userId })
        return {
          ok: true as const,
          value: {
            enabled: facts.twoFactorEnabled,
            required: twoFactorRequired(facts),
            unusedCodes: facts.twoFactorEnabled
              ? await unusedCodes(userId)
              : undefined,
          },
        }
      },
      { requiresTwoFactor: false },
    ),
  )

async function unusedCodes(userId: string): Promise<number | undefined> {
  const { auth } = (await import('#/features/auth/server')).serverContext()
  try {
    const answer = await auth.api.viewBackupCodes({ body: { userId } })
    return answer.backupCodes.length
  } catch {
    // No row or unreadable codes: the page says nothing about them.
    return undefined
  }
}
