import type { SchoolActionKey } from '@gront-lys/core/access'
import {
  throttleKeyPrefixes,
  throttleVerdict,
  throttleWindowsMs,
} from '@gront-lys/core/auth'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  countThrottle,
  type PrintedAuditEvent,
  type PrintFrameFacts,
  printFrameFacts,
  recordPrintedAuditEvent,
  withSchool,
} from '@gront-lys/db'
import { type DocumentProps, renderToBuffer } from '@react-pdf/renderer'
import type { ReactElement } from 'react'
import type { z } from 'zod'
import {
  runSchoolAction,
  type SchoolDeps,
  type SchoolHandlerContext,
} from '#/features/access/school-fn'
import type { PrintNotice } from './notice'
import type { RenderQueue } from './render-queue'

// Every printout route goes through `printRoute` (spec 0036, AC-1, AC-2): the `Origin` check, the
// form through Zod, then `runSchoolAction` with the route's school action before anything is
// read. Inside the school transaction come the throttle, the reads and the print model; the PDF
// renders after the commit, one at a time (AC-4). Then the Logg row, in its own short
// transaction, before the first byte goes out in one response (AC-15). A PDF is never stored
// (AC-17), and the log gets ids, the kind, the size and the time only.

export type PrintKind = 'plan' | 'case' | 'approvals' | 'notice'

export type PrintDeps = SchoolDeps & {
  // The app's own origin, from BETTER_AUTH_URL: a form posted from anywhere else is not found.
  readonly origin: string
  readonly queue: RenderQueue
  readonly logger: SchoolDeps['logger'] & {
    info: (fields: Record<string, unknown>, message: string) => void
  }
  // A render error goes to Sentry as a stack trace only (AC-17).
  readonly reportError: (error: unknown) => void
}

// What a route's reads hand on: the file's name, the document, built but not yet rendered, and
// what the Logg row names.
export type PrintJob = {
  readonly fileName: string
  readonly document: ReactElement<DocumentProps>
  readonly printed: PrintedAuditEvent
}

export type PrintSpec<F extends Record<string, unknown>> = {
  readonly kind: PrintKind
  readonly action: SchoolActionKey
  readonly form: z.ZodType<F>
  // The page the form sits on: the return after sign in, and where a refusal is shown.
  readonly page: (slug: string, form: F) => string
  // The reads and the print model, in the school transaction after `can` and the throttle. None
  // answers not found: a year without a plan, a case the reader may not print. `stale` sends the
  // reader back to reload: the change notice's lines changed since the page loaded (spec 0038).
  readonly build: (
    ctx: SchoolHandlerContext<F & { readonly slug: string }>,
    frame: PrintFrameFacts,
    now: Date,
  ) => Promise<PrintJob | 'stale' | undefined>
}

const seeOther = (location: string) =>
  new Response(null, { status: 303, headers: { location } })

// The page with `?utskrift=for-mange` or `feil`, which shows the refusal above the button.
function withNotice(page: string, notice: PrintNotice): string {
  const url = new URL(page, 'https://gront-lys.invalid')
  url.searchParams.set('utskrift', notice)
  return `${url.pathname}${url.search}`
}

async function formOf(request: Request): Promise<Record<string, unknown>> {
  try {
    return Object.fromEntries(await request.formData())
  } catch {
    return {}
  }
}

type Built = {
  readonly job: PrintJob
  readonly schoolId: string
  readonly memberId: string
  // A closed school records nothing (spec 0016, AC-5); the download still works.
  readonly recorded: boolean
}

// The answer, or 'not_found' for the route to fall through to the app's not found page.
export async function printRoute<F extends Record<string, unknown>>(
  deps: PrintDeps,
  request: Request,
  slug: string,
  spec: PrintSpec<F>,
): Promise<Response | 'not_found'> {
  const now = deps.now?.() ?? new Date()
  if (request.headers.get('origin') !== deps.origin) return 'not_found'
  const parsed = spec.form.safeParse(await formOf(request))
  if (!parsed.success) return 'not_found'
  const page = spec.page(slug, parsed.data)
  const signedIn = await deps.resolveSession()
  if (!signedIn) {
    return seeOther(`/logg-inn?til=${encodeURIComponent(page)}`)
  }
  const answer = await runSchoolAction(
    { ...deps, resolveSession: async () => signedIn, now: () => now },
    {
      action: spec.action,
      data: { ...parsed.data, slug },
      hideForbidden: true,
      handler: async (
        ctx,
      ): Promise<Result<Built, 'throttled' | 'stale' | 'not_found'>> => {
        const { scope } = ctx
        // Only an allowed request counts (AC-3). A closed school's transaction is read only, so
        // its last leader's count is written beside it.
        const at = now.getTime()
        const counted = await countThrottle(
          scope.access === 'read_only' ? deps.db : ctx.tx,
          {
            key: `${throttleKeyPrefixes.print}${scope.memberId}`,
            windowMs: throttleWindowsMs.print,
            now: at,
          },
        )
        if (throttleVerdict('print', counted, at).refused) {
          return err('throttled')
        }
        const frame = await printFrameFacts(ctx.tx, {
          schoolId: scope.schoolId,
          memberId: scope.memberId,
        })
        const job = frame ? await spec.build(ctx, frame, now) : undefined
        if (job === 'stale') return err('stale')
        if (!job) return err('not_found')
        return ok({
          job,
          schoolId: scope.schoolId,
          memberId: scope.memberId,
          recorded: scope.access !== 'read_only',
        })
      },
    },
  )
  if (!answer.ok) {
    if (answer.error === 'throttled') {
      return seeOther(withNotice(page, 'for-mange'))
    }
    if (answer.error === 'stale') return seeOther(withNotice(page, 'endret'))
    if (answer.error === 'two_factor_setup_required') {
      return seeOther('/konto/to-trinn')
    }
    return 'not_found'
  }
  const { job, schoolId, memberId, recorded } = answer.value
  const log = { kind: spec.kind, schoolId, memberId }
  const started = Date.now()
  try {
    const rendered = await deps.queue(() => renderToBuffer(job.document))
    const ms = Date.now() - started
    if (!rendered.ok) {
      deps.logger.warn(
        { event: 'print_refused', ...log, reason: rendered.error, ms },
        'print_refused',
      )
      return seeOther(withNotice(page, 'feil'))
    }
    const bytes = new Uint8Array(rendered.value)
    // No row, no download: a disclosure the Logg cannot show is refused as a failed render.
    if (recorded) {
      const logged = await withSchool(
        deps.db,
        { userId: signedIn.userId, slug },
        (tx) =>
          recordPrintedAuditEvent(tx, {
            schoolId,
            actorMemberId: memberId,
            sessionId: signedIn.sessionId,
            printed: job.printed,
          }),
      )
      if (!logged.ok) {
        deps.logger.warn(
          { event: 'print_refused', ...log, reason: logged.error, ms },
          'print_refused',
        )
        return seeOther(withNotice(page, 'feil'))
      }
    }
    deps.logger.info(
      { event: 'print_rendered', ...log, bytes: bytes.byteLength, ms },
      'print_rendered',
    )
    return new Response(bytes, {
      status: 200,
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${job.fileName}"`,
        'content-length': String(bytes.byteLength),
        'cache-control': 'no-store',
      },
    })
  } catch (error) {
    deps.reportError(error)
    deps.logger.warn(
      { event: 'print_failed', ...log, ms: Date.now() - started },
      'print_failed',
    )
    return seeOther(withNotice(page, 'feil'))
  }
}
