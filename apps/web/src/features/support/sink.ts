import * as Sentry from '@sentry/tanstackstart-react'
import type { ReportSink } from './actions'

// How long the server waits for Sentry to take the report before answering `unavailable` (AC-7).
const flushMs = 5000

// Sentry's User Feedback, sent from the server (spec 0031). Feedback events skip `beforeSend`, so
// the body scrubs the text itself; `sentryDataCollection` still keeps headers and cookies out.
export function sentrySink(): ReportSink {
  return {
    async send(event) {
      Sentry.captureFeedback({
        message: event.message,
        url: event.url,
        email: event.email,
        source: 'report_a_problem',
        tags: event.tags,
      })
      return Sentry.flush(flushMs)
    },
  }
}

// Development without a Sentry DSN (AC-8): one line of ids, never the text, the page or the address.
export function logSink(logger: {
  info: (fields: Record<string, unknown>, message: string) => void
}): ReportSink {
  return {
    async send(event) {
      logger.info(
        {
          event: 'problem_report',
          area: event.tags.area,
          schoolId: event.tags.school_id,
          memberId: event.tags.member_id,
          role: event.tags.role,
          length: event.message.length,
          wantsReply: event.email !== undefined,
        },
        'problem_report',
      )
      return true
    },
  }
}

// Sentry when its client is set up (required outside development, spec 0012), else the log line.
export function reportSink(logger: Parameters<typeof logSink>[0]): ReportSink {
  return Sentry.getClient() ? sentrySink() : logSink(logger)
}
