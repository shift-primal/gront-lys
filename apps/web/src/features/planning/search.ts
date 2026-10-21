import {
  type PlanStatusFilter,
  planStatusFilters,
  planYearSchema,
} from '@gront-lys/core/planning'
import { z } from 'zod'

// The plan page's URL (spec 0025, AC-13): `ar` for the year, `laerer` and `status` for the
// filters, and `ny`, the member the readiness board's fix opens "Legg til linje" for (AC-14). A
// default is left out, so the current year's whole plan is a plain /arsplan, and a malformed
// value is dropped, never an error page. Only the year reloads the plan; the filters work on the
// lines already loaded.
export type PlanSearch = {
  readonly ar?: number
  readonly laerer?: string
  readonly status?: Exclude<PlanStatusFilter, 'alle'>
  readonly ny?: string
}

const statusSchema = z.enum(planStatusFilters)

export function planSearch(raw: Record<string, unknown>): PlanSearch {
  const ar = planYearSchema.safeParse(raw.ar)
  const laerer = z.uuid().safeParse(raw.laerer)
  const status = statusSchema.safeParse(raw.status)
  const ny = z.uuid().safeParse(raw.ny)
  return {
    ar: ar.success ? ar.data : undefined,
    laerer: laerer.success ? laerer.data : undefined,
    status: status.success && status.data !== 'alle' ? status.data : undefined,
    ny: ny.success ? ny.data : undefined,
  }
}
