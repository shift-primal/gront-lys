import type { MemberRole } from '@gront-lys/core/tenancy'
import { notFound } from '@tanstack/react-router'
import { planSummary } from '#/features/planning/server'
import { readinessSummary } from '#/features/readiness/server'
import { myInbox } from './server'

// What I dag loads, on its own page and beside an open record (spec 0032, AC-9, AC-16). The faglig
// leder's readiness counts feed the band (spec 0022, AC-10); nobody else asks for them. The annual
// plan's row (spec 0025, AC-15) for everyone but office. Each is optional: a failure leaves it out
// instead of failing I dag, so an error never turns the band red.
export async function loadToday(slug: string, role: MemberRole) {
  const data = { slug }
  const [inbox, readiness, plan] = await Promise.all([
    myInbox({ data }),
    role === 'faglig_leder'
      ? readinessSummary({ data }).catch(() => undefined)
      : undefined,
    role !== 'office'
      ? planSummary({ data }).catch(() => undefined)
      : undefined,
  ])
  if (!inbox.ok) throw notFound()
  return {
    ...inbox.value,
    readiness: readiness?.ok ? readiness.value : undefined,
    plan: plan?.ok ? plan.value : undefined,
  }
}

export type TodayData = Awaited<ReturnType<typeof loadToday>>
