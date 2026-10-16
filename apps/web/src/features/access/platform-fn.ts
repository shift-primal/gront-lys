import type { PlatformAction } from '@gront-lys/core/platform'
import {
  type Db,
  isSystemAdmin,
  type Tx,
  twoFactorEnabled,
} from '@gront-lys/db'
import type { z } from 'zod'
import {
  type TwoFactorSetupRefusal,
  twoFactorSetupRefusal,
} from './two-factor-gate'

// Every admin server function is built as (spec 0008, AC-3):
//
//   export const fn = createServerFn({ method: 'POST' })
//     .validator(platformInput(z.object({ … })))
//     .handler(platformHandler('school.create', async ({ tx, userId, data, now }) => …))
//
// The handler resolves the session, checks `system_admin` on the platform connection, and runs
// the work in one transaction on the platform role (`gront_lys_platform`), whose grants and
// policies cap what even a bug here can do. Anyone else gets `not_found`, signed in or not, the
// same answer as an unknown page (AC-2).

export type PlatformRefusal =
  | {
      readonly ok: false
      readonly error: 'not_found'
    }
  | TwoFactorSetupRefusal

export type PlatformDeps = {
  // The platform role connection (DATABASE_URL_PLATFORM).
  readonly db: Db
  // The signed in account, from the Better Auth session (spec 0006).
  readonly resolveUserId: () => Promise<string | undefined>
  readonly logger: {
    warn: (fields: Record<string, unknown>, message: string) => void
  }
  readonly now?: () => Date
}

export type PlatformHandlerContext<D> = {
  readonly tx: Tx
  readonly userId: string
  readonly data: D
  // Time comes from the edge, once per call.
  readonly now: Date
}

// Validates with Zod, like `schoolInput`, without a school slug.
export function platformInput<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
) {
  return schema
}

const notFound = { ok: false, error: 'not_found' } as const

export async function runPlatformAction<D, T>(
  deps: PlatformDeps,
  input: {
    readonly action: PlatformAction
    readonly data: D
    readonly handler: (ctx: PlatformHandlerContext<D>) => Promise<T>
  },
): Promise<T | PlatformRefusal> {
  const userId = await deps.resolveUserId()
  // Signed out is no refused permission: no warn line, like the school pair.
  if (!userId) return notFound
  const now = deps.now?.() ?? new Date()
  return deps.db.transaction(async (tx): Promise<T | PlatformRefusal> => {
    if (!(await isSystemAdmin(tx, { userId }))) {
      deps.logger.warn(
        {
          event: 'permission_denied',
          action: input.action,
          answer: 'not_found',
        },
        'permission_denied',
      )
      return notFound
    }
    // A system admin always needs two factor (spec 0014, AC-4).
    if (!(await twoFactorEnabled(tx, { userId }))) {
      deps.logger.warn(
        {
          event: 'permission_denied',
          action: input.action,
          answer: twoFactorSetupRefusal.error,
        },
        'permission_denied',
      )
      return twoFactorSetupRefusal
    }
    return input.handler({ tx, userId, data: input.data, now })
  })
}

let configured: PlatformDeps | undefined

// For tests. The app builds its deps from the server context on first use.
export function configurePlatformFns(deps: PlatformDeps | undefined): void {
  configured = deps
}

export async function platformDeps(): Promise<PlatformDeps> {
  return (
    configured ??
    (await import('#/features/auth/server')).serverContext().platform
  )
}

export function platformHandler<D, T>(
  action: PlatformAction,
  handler: (ctx: PlatformHandlerContext<D>) => Promise<T>,
) {
  return async ({ data }: { data: D }): Promise<T | PlatformRefusal> =>
    runPlatformAction(await platformDeps(), { action, data, handler })
}
