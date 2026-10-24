import { z } from 'zod'
import { addDays } from '../oslo.ts'
import { changeEntryTopicSchema } from './notice.ts'

// The change notice page's inputs (spec 0038). Words live at the edge.

const requiredText = (max: number) => z.string().trim().min(1).max(max)
const day = z.iso.date()

// AC-8: "Skal ikke meldes", with a reason.
export const dismissLineForm = z.object({
  lineKey: z.string().min(1).max(120),
  reason: requiredText(500),
})

// AC-8 and AC-9: "Angre" or "Fjern" on a pending entry.
export const changeEntryIdForm = z.object({ entryId: z.uuid() })

// AC-9: a change added by hand.
export const addChangeEntryForm = z.object({
  topic: changeEntryTopicSchema,
  happenedOn: day,
  text: requiredText(500),
})
export type AddChangeEntryForm = z.infer<typeof addChangeEntryForm>

// AC-9: the date runs from two years back to one year ahead of `today`.
export function entryDateRange(today: string): {
  readonly min: string
  readonly max: string
} {
  return { min: addDays(today, -730), max: addDays(today, 365) }
}

export function entryDateAllowed(happenedOn: string, today: string): boolean {
  const { min, max } = entryDateRange(today)
  return happenedOn >= min && happenedOn <= max
}

// AC-10: the lines the page showed, and the ticked "Brevet er sendt til Statens vegvesen".
export const markSentForm = z.object({
  linesKey: z.string().regex(/^[0-9a-f]{16}$/),
  confirmed: z.literal(true),
})
