import {
  type AccessError,
  can,
  type MemberActor,
  type SchoolActionKey,
} from '@gront-lys/core/access'
import { type AuditEventKind, isRecordedRead } from '@gront-lys/core/audit'
import { slugSchema } from '@gront-lys/core/tenancy'
import {
  accessActor,
  type Db,
  type SchoolScope,
  type Tx,
  withAuditRead,
  withSchool,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SignedIn } from './account-fn'
import { type StepUpRefusal, stepUpPending } from './step-up-gate'
import {
  type TwoFactorSetupRefusal,
  twoFactorSetupPending,
  twoFactorSetupRefusal,
} from './two-factor-gate'

// Every school server function is built as (spec 0004, AC-1):
//
//   export const fn = createServerFn({ method: 'POST' })
//     .validator(schoolInput(z.object({ … })))
//     .handler(schoolHandler('case.update', async ({ tx, actor, data }) => …))
//
// The Start compiler needs `createServerFn` assigned at module top level, so the wrapper is the
// validator and the handler rather than a factory. A test fails CI when a chain lacks either.

export type SchoolRefusal =
  | {
      readonly ok: false
      readonly error: 'not_found' | 'paused' | AccessError
    }
  | TwoFactorSetupRefusal
  | StepUpRefusal

export type SchoolDeps = {
  readonly db: Db
  // The signed in account and its session, from Better Auth (spec 0006). None answers
  // `not_found`.
  readonly resolveSession: () => Promise<SignedIn | undefined>
  readonly logger: {
    warn: (fields: Record<string, unknown>, message: string) => void
  }
  readonly now?: () => Date
}

export type SchoolHandlerContext<D> = {
  readonly tx: Tx
  readonly userId: string
  readonly actor: MemberActor
  readonly scope: SchoolScope
  readonly data: D
}

type SchoolData = { readonly slug: string }

// The school comes from the `$schoolSlug` route param, carried in every school function's input.
export function schoolInput<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
) {
  return schema.extend({ slug: slugSchema })
}

const refusals: readonly string[] = [
  'not_found',
  'paused',
  'forbidden',
  'read_only',
]

function failed(result: unknown): boolean {
  return (
    typeof result === 'object' &&
    result !== null &&
    (result as { ok?: unknown }).ok === false
  )
}

function refusalOf(result: unknown): string | undefined {
  if (typeof result !== 'object' || result === null) return undefined
  const r = result as { ok?: unknown; error?: unknown }
  return r.ok === false &&
    typeof r.error === 'string' &&
    refusals.includes(r.error)
    ? r.error
    : undefined
}

// Opens the school, runs `can` for the declared school action, then the handler, all in one
// transaction. Every refusal logs one line with ids only, never a name or text.
export async function runSchoolAction<D extends SchoolData, T>(
  deps: SchoolDeps,
  input: {
    readonly action: SchoolActionKey
    readonly data: D
    // The member or case the call is about, for the log and self rules.
    readonly targetId?: string
    // Answer `forbidden` as `not_found`, for features whose very existence is the leader's
    // (spec 0010, AC-2). The log line still says `forbidden`.
    readonly hideForbidden?: boolean
    // A sensitive action: the session must be confirmed in the last 10 minutes (spec 0014, AC-8).
    readonly stepUp?: boolean
    // A read the school log records, once per session (spec 0016, AC-5, AC-6). A teacher card
    // read's subject is `targetId`.
    readonly audit?: AuditEventKind
    readonly handler: (ctx: SchoolHandlerContext<D>) => Promise<T>
  },
): Promise<T | SchoolRefusal> {
  const denied = (
    answer: string,
    scope?: Pick<SchoolScope, 'schoolId' | 'memberId'>,
  ) =>
    deps.logger.warn(
      {
        event: 'permission_denied',
        action: input.action,
        schoolId: scope?.schoolId,
        memberId: scope?.memberId,
        targetId: input.targetId,
        answer,
      },
      'permission_denied',
    )

  const signedIn = await deps.resolveSession()
  // Signed out is not a refused permission: no warn line, so bots hitting school pages do not
  // fill the log.
  if (!signedIn) return { ok: false, error: 'not_found' }
  const { userId, sessionId } = signedIn
  const opened = await withSchool(
    deps.db,
    { userId, slug: input.data.slug },
    async (tx, scope): Promise<T | SchoolRefusal> => {
      // Before the permission check: an account that must use two factor reaches nothing in a
      // school until it is on (spec 0014, AC-4).
      if (await twoFactorSetupPending(tx, userId)) {
        denied(twoFactorSetupRefusal.error, scope)
        return twoFactorSetupRefusal
      }
      const actor = accessActor(scope)
      const allowed = can(actor, {
        kind: 'school',
        key: input.action,
        targetMemberId: input.targetId,
      })
      if (!allowed.ok) {
        denied(allowed.error, scope)
        return input.hideForbidden && allowed.error === 'forbidden'
          ? { ok: false, error: 'not_found' }
          : allowed
      }
      // Asked only of someone allowed to act, so the question never reveals the action.
      if (input.stepUp) {
        const pending = await stepUpPending(tx, {
          sessionId,
          userId,
          now: deps.now?.() ?? new Date(),
        })
        if (pending) return pending
      }
      const body = () =>
        input.handler({
          tx,
          userId,
          actor,
          scope,
          data: input.data,
        })
      // After `can` and the gates, before the body, in the same transaction: the body sees its own
      // record, and a refused or failed read records nothing. A closed school's transaction is
      // read only, and records nothing (AC-5).
      const subject =
        input.audit === 'teacher_card_viewed' ? input.targetId : undefined
      const kind =
        scope.access !== 'read_only' &&
        (input.audit !== 'teacher_card_viewed' || subject !== undefined) &&
        isRecordedRead(scope.memberId, subject)
          ? input.audit
          : undefined
      const result = kind
        ? await withAuditRead(
            tx,
            {
              schoolId: scope.schoolId,
              actorMemberId: scope.memberId,
              kind,
              subjectMemberId: subject,
              sessionId,
            },
            body,
            failed,
          )
        : await body()
      const refusal = refusalOf(result)
      if (refusal) denied(refusal, scope)
      return result
    },
  )
  if (!opened.ok) {
    denied(opened.error)
    return opened
  }
  return opened.value
}

let configured: SchoolDeps | undefined

// For tests. The app builds its deps from the server context on first use (spec 0006).
export function configureSchoolFns(deps: SchoolDeps | undefined): void {
  configured = deps
}

export function schoolHandler<D extends SchoolData, T>(
  action: SchoolActionKey,
  handler: (ctx: SchoolHandlerContext<D>) => Promise<T>,
  options: {
    readonly target?: (data: D) => string | undefined
    readonly hideForbidden?: boolean
    // True, or a test of the input for an action that is sensitive only sometimes.
    readonly stepUp?: boolean | ((data: D) => boolean)
    // The read the school log records (spec 0016), and when, if only for some inputs.
    readonly audit?: {
      readonly kind: AuditEventKind
      readonly when?: (data: D) => boolean
    }
  } = {},
) {
  return async ({ data }: { data: D }): Promise<T | SchoolRefusal> => {
    const deps =
      configured ??
      (await import('#/features/auth/server')).serverContext().school
    return runSchoolAction(deps, {
      action,
      data,
      targetId: options.target?.(data),
      hideForbidden: options.hideForbidden,
      stepUp:
        typeof options.stepUp === 'function'
          ? options.stepUp(data)
          : options.stepUp,
      audit:
        options.audit && (options.audit.when?.(data) ?? true)
          ? options.audit.kind
          : undefined,
      handler,
    })
  }
}
