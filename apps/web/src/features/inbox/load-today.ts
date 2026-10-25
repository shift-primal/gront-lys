import type { MemberRole } from '@gront-lys/core/tenancy'
import * as Sentry from '@sentry/tanstackstart-react'
import { notFound } from '@tanstack/react-router'
import { planSummary } from '#/features/planning/server'
import { readinessSummary } from '#/features/readiness/server'
import { myApprovalToday } from '#/features/teachers/server'
import { myInbox } from './server'
import { ownsApproval } from './today-rows'

// What I dag loads, on its own page and beside an open record (spec 0032, AC-9, AC-16). The faglig
// leder's readiness counts feed the band (spec 0022, AC-10); nobody else asks for them. The annual
// plan's row (spec 0025, AC-15) for everyone but office. Each is optional: a failure leaves it out
// instead of failing I dag, so an error never turns the band red. It still goes to Sentry (a stack
// trace only, `scrubSentry`), so a read that keeps failing is seen. A teacher's or deputy's own
// approval rows come the same way (issue 238).
export async function loadToday(slug: string, role: MemberRole) {
  const data = { slug }
  const [inbox, readiness, plan, own] = await Promise.all([
    myInbox({ data }),
    role === 'faglig_leder'
      ? readinessSummary({ data }).catch(leftOut)
      : undefined,
    role !== 'office' ? planSummary({ data }).catch(leftOut) : undefined,
    ownsApproval(role) ? myApprovalToday({ data }).catch(leftOut) : undefined,
  ])
  if (!inbox.ok) throw notFound()
  return {
    ...inbox.value,
    readiness: readiness?.ok ? readiness.value : undefined,
    plan: plan?.ok ? plan.value : undefined,
    own: own?.ok ? own.value : undefined,
  }
}

function leftOut(error: unknown): undefined {
  Sentry.captureException(error)
  return undefined
}

export type TodayData = Awaited<ReturnType<typeof loadToday>>
