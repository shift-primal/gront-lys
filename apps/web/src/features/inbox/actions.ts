import { inboxItems, leadsInbox } from '@gront-lys/core/inbox'
import { countInboxCases, listInboxCases } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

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

// AC-7: the count for the nav pill and the tab dot, on the same rules as the list, without
// reading the rows.
export async function myInboxCountAction({
  tx,
  actor,
}: SchoolHandlerContext<{ readonly slug: string }>) {
  const count = await countInboxCases(tx, {
    memberId: actor.memberId,
    includeNewUnowned: leadsInbox(actor.role),
    fagligLeder: actor.role === 'faglig_leder',
    now: new Date(),
  })
  return { ok: true as const, value: { count } }
}
