import { readSchoolName, rememberLastSchool } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'

// The `/s/$schoolSlug` layout opens the school through `withSchool` (spec 0006, AC-13). A
// refusal is `not_found` or `paused`; a closed school opens read only for its faglig leder.
export const openSchool = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('school.open', async ({ tx, userId, scope }) => {
      const displayName = await readSchoolName(tx, {
        schoolId: scope.schoolId,
      })
      // Its own connection: a closed school's transaction is read only. Writes only on a change.
      const { serverContext } = await import('#/features/auth/server')
      await rememberLastSchool(serverContext().db, {
        userId,
        schoolId: scope.schoolId,
      })
      return {
        ok: true as const,
        value: {
          displayName: displayName ?? '',
          role: scope.role,
          access: scope.access,
        },
      }
    }),
  )
