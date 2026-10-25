import { memberNames, readSchoolName, rememberLastSchool } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'

// The `/s/$schoolSlug` layout opens the school through `withSchool` (spec 0006, AC-13). A
// refusal is `not_found` or `paused`; a closed school opens read only for its faglig leder. The
// school log records the open once per session (spec 0016, AC-5). A hover preload only reads:
// it neither remembers the school nor records the open, since the person may never go there
// (issue 164).
export const openSchool = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ preload: z.boolean().optional() })))
  .handler(
    schoolHandler(
      'school.open',
      async ({ tx, userId, scope, data }) => {
        const displayName = await readSchoolName(tx, {
          schoolId: scope.schoolId,
        })
        // The member's own name, for the account button's initials and its menu (spec 0032, AC-5).
        const names = await memberNames(tx, [scope.memberId])
        // Writes only on a change. Through this transaction, so the layout never holds one
        // connection while it waits for a second; only a closed school's read only transaction
        // needs its own connection for the write.
        const remember = { userId, schoolId: scope.schoolId }
        if (!data.preload && scope.access === 'read_only') {
          const { serverContext } = await import('#/features/auth/server')
          await rememberLastSchool(serverContext().db, remember)
        } else if (!data.preload) {
          await rememberLastSchool(tx, remember)
        }
        return {
          ok: true as const,
          value: {
            displayName: displayName ?? '',
            memberName: names.get(scope.memberId),
            // Whose drafts this browser keeps for the school (spec 0040, AC-7).
            memberId: scope.memberId,
            role: scope.role,
            access: scope.access,
          },
        }
      },
      { audit: { kind: 'school_opened', when: (data) => !data.preload } },
    ),
  )
