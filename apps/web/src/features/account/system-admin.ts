import { isSystemAdmin } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'
import { platformDeps } from '#/features/access/platform-fn'

// Whether the signed in account is a system admin (spec 0008, AC-2, AC-16), read on the platform
// connection. Signed out answers `unauthenticated`, which callers treat as no. It lives outside
// features/admin so the app shell, which asks it for the menu link, carries no admin code.
export const amISystemAdmin = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ userId }) => ({
        ok: true as const,
        value: await isSystemAdmin((await platformDeps()).db, { userId }),
      }),
      { requiresTwoFactor: false },
    ),
  )
