import { timelineActor } from '@gront-lys/core/access'
import { redact } from '@gront-lys/core/cases'
import { redactEvent } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

export type RedactData = {
  readonly slug: string
  readonly caseId: string
  readonly eventId: string
  readonly reason: string
}

// `redactCaseEvent` (spec 0024, AC-1): "Fjern innhold" removes one event's text and leaves
// "Innhold fjernet" with who, when and why (spec 0003, AC-8). `redactEvent` runs `can`'s
// `redact` (the faglig leder only) after loading the case and before the write; a hidden case
// or an event of another case is `not_found`.
export async function redactCaseEventAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<RedactData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await redactEvent(tx, {
    caseId: data.caseId,
    eventId: data.eventId,
    actor,
    act: (event) => redact(event, { reason: data.reason }, ctx),
  })
  if (!result.ok) return { ok: false as const, error: result.error }
  return { ok: true as const }
}
