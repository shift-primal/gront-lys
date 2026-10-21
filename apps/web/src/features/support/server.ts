import { problemReportSchema } from '@gront-lys/core/support'
import { createServerFn } from '@tanstack/react-start'
import { accountHandler, accountInput } from '#/features/access/account-fn'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  createReportThrottle,
  type ReportDeps,
  sendProblemReport,
} from './actions'
import { reportSink } from './sink'

// "Meld fra om et problem" (spec 0031, AC-5): inside a school with the school and role attached,
// elsewhere (Konto, Velg skole, Administrasjon) with the account only.

const throttle = createReportThrottle()

async function deps(): Promise<ReportDeps> {
  const { logger } = (await import('#/features/auth/server')).serverContext()
  return { sink: reportSink(logger), throttle, now: () => new Date() }
}

export const reportProblemInSchool = createServerFn({ method: 'POST' })
  .validator(schoolInput(problemReportSchema))
  .handler(
    schoolHandler('support.report', async ({ tx, userId, scope, data }) =>
      sendProblemReport(await deps(), {
        tx,
        userId,
        report: data,
        school: {
          slug: data.slug,
          schoolId: scope.schoolId,
          memberId: scope.memberId,
          role: scope.role,
        },
      }),
    ),
  )

export const reportProblem = createServerFn({ method: 'POST' })
  .validator(accountInput(problemReportSchema))
  .handler(
    accountHandler(
      async ({ tx, userId, data }) =>
        sendProblemReport(await deps(), { tx, userId, report: data }),
      { requiresTwoFactor: false },
    ),
  )
