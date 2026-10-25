import { can } from '@gront-lys/core/access'
import { inboxItems, leadsInbox, nesteCount } from '@gront-lys/core/inbox'
import { listInboxCases } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { planSummaryAction } from '#/features/planning/actions'
import { readinessSummaryAction } from '#/features/readiness/actions'
import { myApprovalTodayAction } from '#/features/teachers/my-approval'
import { ownsApproval, todayExtras } from './today-rows'

// AC-3 to AC-5: the viewer's open cases, and the meetings spec 0020 AC-12 adds, picked, grouped and ranked by `inboxItems`. RLS has
// already left out every case the viewer may not read. `now` goes back with the items, so the
// browser words "i dag" the same as the server did.
export async function myInboxAction(
  { tx, actor }: SchoolHandlerContext<{ readonly slug: string }>,
  now = new Date(),
) {
  const cases = await listInboxCases(tx, {
    memberId: actor.memberId,
    includeNewUnowned: leadsInbox(actor.role),
    fagligLeder: actor.role === 'faglig_leder',
    now,
  })
  return {
    ok: true as const,
    value: { items: inboxItems(cases, { viewer: actor, now }), now },
  }
}

// AC-7, spec 0032 AC-10, spec 0034 AC-6: the number beside I dag in the nav, the rows in Neste. It
// reads the same rows and runs the same rules as the page (`todayExtras`), so the two never
// disagree: the annual plan's row for the roles that may read the plan (`plan.read`), the faglig
// leder's red readiness rows and missing plan, and a teacher's or deputy's own approval rows (issue
// 238). Each extra read runs in its own savepoint, so a failed one is left out, as `loadToday`
// leaves it out, instead of failing the count (it reports it there).
export async function myInboxCountAction(
  ctx: SchoolHandlerContext<{ readonly slug: string }>,
  now = new Date(),
) {
  // One after the other: all run in the same transaction.
  const inbox = await myInboxAction(ctx, now)
  const plan = can(ctx.actor, { kind: 'school', key: 'plan.read' }).ok
    ? await leftOutOnError(ctx, (c) => planSummaryAction(c, now))
    : undefined
  const readiness = can(ctx.actor, { kind: 'school', key: 'readiness.view' }).ok
    ? await leftOutOnError(ctx, (c) => readinessSummaryAction(c, now))
    : undefined
  const own = ownsApproval(ctx.actor.role)
    ? await leftOutOnError(ctx, (c) => myApprovalTodayAction(c, now))
    : undefined
  const extras = todayExtras(
    plan?.ok ? plan.value : undefined,
    readiness?.ok ? readiness.value : undefined,
    own?.ok ? own.value : undefined,
  )
  return {
    ok: true as const,
    value: { count: nesteCount(inbox.value.items, extras, inbox.value.now) },
  }
}

async function leftOutOnError<D, T>(
  ctx: SchoolHandlerContext<D>,
  run: (ctx: SchoolHandlerContext<D>) => Promise<T>,
): Promise<T | undefined> {
  try {
    return await ctx.tx.transaction((sp) => run({ ...ctx, tx: sp }))
  } catch {
    return undefined
  }
}
