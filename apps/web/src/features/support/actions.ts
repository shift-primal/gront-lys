import { scrubText } from '@gront-lys/config/scrub'
import { type ProblemReport, reportAllowed } from '@gront-lys/core/support'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { accountEmail, type Tx } from '@gront-lys/db'

// "Meld fra om et problem" (spec 0031): the body both server functions share. It checks the
// throttle, builds the one feedback event and hands it to the sink. The text goes nowhere else.

// What reaches Sentry's User Feedback (AC-4). `email` only when the person asked for a reply.
export type FeedbackEvent = {
  readonly message: string
  readonly url: string
  readonly email?: string
  readonly tags: Readonly<Record<string, string>>
}

// Sentry in staging and production, a log line of ids in development (AC-8). True once it is sent.
export type ReportSink = {
  readonly send: (event: FeedbackEvent) => Promise<boolean>
}

// The times each account sent, in this process's memory (AC-6).
export type ReportThrottle = {
  readonly take: (userId: string, now: Date) => boolean
}

export function createReportThrottle(): ReportThrottle {
  const sent = new Map<string, readonly Date[]>()
  return {
    take(userId, now) {
      const answer = reportAllowed(sent.get(userId) ?? [], now)
      if (!answer.ok) {
        sent.set(userId, answer.recent)
        return false
      }
      sent.set(userId, [...answer.recent, now])
      return true
    },
  }
}

export type ReportDeps = {
  readonly sink: ReportSink
  readonly throttle: ReportThrottle
  readonly now: () => Date
}

export type ReportAnswer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: 'too_many' | 'unavailable' }

export type ReportSchool = {
  readonly slug: string
  readonly schoolId: string
  readonly memberId: string
  readonly role: MemberRole
}

export async function sendProblemReport(
  deps: ReportDeps,
  input: {
    readonly tx: Tx
    readonly userId: string
    readonly report: ProblemReport
    readonly school?: ReportSchool
  },
): Promise<ReportAnswer> {
  const { tx, userId, report, school } = input
  if (!deps.throttle.take(userId, deps.now())) {
    return { ok: false, error: 'too_many' }
  }
  const email = report.wantsReply
    ? await accountEmail(tx, { userId })
    : undefined
  const tags: Record<string, string> = school
    ? {
        area: 'school',
        account_id: userId,
        school: school.slug,
        school_id: school.schoolId,
        member_id: school.memberId,
        role: school.role,
      }
    : { area: 'account', account_id: userId }
  const sent = await deps.sink.send({
    message: scrubText(report.text),
    url: report.path,
    email,
    tags,
  })
  return sent ? { ok: true } : { ok: false, error: 'unavailable' }
}
