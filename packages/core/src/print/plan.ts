import { osloDay } from '../oslo.ts'
import type { PlanEventKind } from '../planning/values.ts'

// The annual plan's printout (spec 0036): what the appendix "Endringer etter låsedatoen" lists.

// The kinds that change the plan (AC-7). Executions, confirmations and withdrawals are the plan's
// record, not changes to it, and the lock date's own moves are left out.
export const planChangeKinds = [
  'line_added',
  'line_changed',
  'line_removed',
  'method_saved',
  'gap_reason_set',
  'plan_closed',
  'plan_reopened',
] as const satisfies readonly PlanEventKind[]

// Every event that changed the plan on an Oslo day after its lock date (the same test as spec 0025
// AC-4), oldest first by id: the ids are uuidv7, so they follow the order the plan's lock wrote
// them in.
export function changesAfterLock<
  E extends {
    readonly id: string
    readonly kind: PlanEventKind
    readonly createdAt: Date
  },
>(lockOn: string, events: readonly E[]): E[] {
  return events
    .filter(
      (e) =>
        (planChangeKinds as readonly PlanEventKind[]).includes(e.kind) &&
        osloDay(e.createdAt) > lockOn,
    )
    .toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
