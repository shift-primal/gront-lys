import { z } from 'zod'

// "Meld fra om et problem" (spec 0031). One schema for the dialog and the server validator; it
// carries no words, the web app maps each issue to a message.

export const reportTextMax = 2000

export const problemReportSchema = z.object({
  text: z.string().trim().min(1).max(reportTextMax),
  // The page path only (AC-4): a query string or fragment could carry filters or an invite token.
  path: z
    .string()
    .max(500)
    .regex(/^\/[^?#]*$/),
  wantsReply: z.boolean(),
})

export type ProblemReport = z.infer<typeof problemReportSchema>

// At most `reportLimit` reports per account in any `reportWindowMs` (AC-6).
export const reportLimit = 5
export const reportWindowMs = 10 * 60 * 1000

// Given the times this account sent before, whether one more may go now, and the times still
// inside the window (the edge keeps those, plus `now` when it sends).
export function reportAllowed(
  sent: readonly Date[],
  now: Date,
): { readonly ok: boolean; readonly recent: readonly Date[] } {
  const recent = sent.filter(
    (at) => now.getTime() - at.getTime() < reportWindowMs,
  )
  return { ok: recent.length < reportLimit, recent }
}
