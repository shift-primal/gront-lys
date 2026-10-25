import { planYearSchema } from '@gront-lys/core/planning'
import { printFileName } from '@gront-lys/core/print'
import { readPlan, roleChangesAfter } from '@gront-lys/db'
import { z } from 'zod'
import { planPageView } from '#/features/planning/actions'
import { PlanDocument } from './plan-document'
import { changeActorIds, planPrint, roleAtText } from './plan-print'
import type { PrintSpec } from './route'

// `/s/<slug>/utskrift/arsplan` (spec 0036, AC-5): the faglig leder's plan for the year in `ar`,
// read as the leader's page reads it. A year without a plan is not found. The plan alone by
// default; `gjennomforinger=med` adds the executions (issue 236).
export const planPrintSpec: PrintSpec<{
  readonly ar: number
  readonly gjennomforinger?: 'med'
}> = {
  kind: 'plan',
  action: 'plan.view',
  form: z.object({
    ar: planYearSchema,
    gjennomforinger: z.literal('med').optional(),
  }),
  page: (slug, { ar }) => `/s/${slug}/arsplan?ar=${ar}`,
  build: async ({ tx, scope, data }, frame, now) => {
    const read = await readPlan(tx, { year: data.ar })
    if (!read.plan) return undefined
    const view = await planPageView(
      tx,
      { year: data.ar, read },
      scope.access === 'read_only',
      now,
    )
    const actors = changeActorIds(read.plan.lockOn, read)
    // Role changes after the plan's lock date cover every change printed (AC-7).
    const roleChanges =
      actors.length === 0
        ? new Map()
        : await roleChangesAfter(
            tx,
            actors,
            roleAtText(new Date(`${read.plan.lockOn}T00:00:00Z`)),
          )
    const executions = data.gjennomforinger === 'med'
    const print = planPrint(view, read, roleChanges, { executions })
    if (!print) return undefined
    return {
      fileName: printFileName(
        { kind: 'plan', slug: data.slug, year: data.ar },
        now,
      ),
      document: <PlanDocument print={print} facts={frame} now={now} />,
      printed: {
        kind: 'plan_printed',
        planId: read.plan.id,
        withExecutions: executions,
      },
    }
  },
}
