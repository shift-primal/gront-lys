import { landingTarget } from '@gront-lys/core/tenancy'
import { isSystemAdmin, readLastSchoolId, readMySchools } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'
import { platformDeps } from '#/features/access/platform-fn'
import { twoFactorSetupPending } from '#/features/access/two-factor-gate'

// Where a signed in person lands: their school, the picker, the admin area for a system admin
// with no school (spec 0008, AC-16), the two factor setup when the account's roles require it and
// it is off (spec 0014, AC-4), or no school (spec 0002 AC-8, spec 0006 AC-1). The admin row is
// read on the platform connection, and only when there is no school to open.
// `unauthenticated` means signed out, and the caller sends them to /logg-inn.
export const accountLanding = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ tx, userId }) => {
        const lastSchoolId = await readLastSchoolId(tx, { userId })
        const schools = await readMySchools(tx, { userId })
        const admin = schools.length === 0 && (await readIsAdmin(userId))
        return {
          ok: true as const,
          value: landingTarget({
            lastSchoolId,
            schools,
            isSystemAdmin: admin,
            twoFactorSetupPending: await twoFactorSetupPending(tx, userId),
          }),
        }
      },
      { requiresTwoFactor: false },
    ),
  )

// A failing platform connection lands the person on /ingen-skole, like any account with no
// school, instead of an error page; an admin can sign in again once it is back (issue 161).
async function readIsAdmin(userId: string): Promise<boolean> {
  const platform = await platformDeps()
  try {
    return await isSystemAdmin(platform.db, { userId })
  } catch {
    platform.logger.warn(
      { event: 'platform_read_failed', action: 'account_landing' },
      'platform_read_failed',
    )
    return false
  }
}

// The schools for /velg-skole: name, role, and whether it opens in full, paused or read only.
export const mySchools = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ tx, userId }) => ({
        ok: true as const,
        value: (await readMySchools(tx, { userId })).map((s) => ({
          slug: s.slug,
          displayName: s.displayName,
          role: s.role,
          access: s.access,
        })),
      }),
      { requiresTwoFactor: true },
    ),
  )
