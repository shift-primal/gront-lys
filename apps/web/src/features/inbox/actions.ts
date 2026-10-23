import { can } from '@gront-lys/core/access'
import { inboxItems, leadsInbox, nesteCount } from '@gront-lys/core/inbox'
import { listInboxCases } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { planSummaryAction } from '#/features/planning/actions'

// AC-3 to AC-5: the viewer's open cases, and the meetings spec 0020 AC-12 adds, picked, grouped and ranked by `inboxItems`. RLS has
// already left out every case the viewer may not read. `now` goes back with the items, so the
// browser words "i dag" the same as the server did.
export async function myInboxAction({
  tx,
  actor,
}: SchoolHandlerContext<{ readonly slug: string }>) {
  const now = new Date()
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

// AC-7, spec 0032 AC-10: the number beside I dag in the nav, the rows in Neste. It reads the same
// rows and runs the same rules as the page, so the two never disagree: the annual plan's one row
// counts too, for the roles that may read the plan (`plan.read`, as I dag's loader asks).
export async function myInboxCountAction(
  ctx: SchoolHandlerContext<{ readonly slug: string }>,
) {
  // One after the other: both run in the same transaction.
  const inbox = await myInboxAction(ctx)
  const plan = can(ctx.actor, { kind: 'school', key: 'plan.read' }).ok
    ? await planSummaryAction(ctx)
    : undefined
  return {
    ok: true as const,
    value: {
      count: nesteCount(inbox.value.items, plan?.ok ? plan.value : undefined),
    },
  }
}
