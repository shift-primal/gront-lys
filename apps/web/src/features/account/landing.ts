import { landingTarget } from '@gront-lys/core/tenancy'
import { readLastSchoolId, readMySchools } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'

// Where a signed in person lands: their school, the picker, or no school (spec 0002 AC-8,
// spec 0006 AC-1). `unauthenticated` means signed out, and the caller sends them to /logg-inn.
export const accountLanding = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(async ({ tx, userId }) => {
      const lastSchoolId = await readLastSchoolId(tx, { userId })
      const schools = await readMySchools(tx, { userId })
      return {
        ok: true as const,
        value: landingTarget({ lastSchoolId, schools }),
      }
    }),
  )

// The schools for /velg-skole: name, role, and whether it opens in full, paused or read only.
export const mySchools = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(async ({ tx, userId }) => ({
      ok: true as const,
      value: (await readMySchools(tx, { userId })).map((s) => ({
        slug: s.slug,
        displayName: s.displayName,
        role: s.role,
        access: s.access,
      })),
    })),
  )
