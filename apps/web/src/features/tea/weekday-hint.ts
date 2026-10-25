import { m } from '@gront-lys/i18n/messages'
import { weekdayText } from '#/features/cases/labels'

const isoDay = /^\d{4}-\d{2}-\d{2}$/

// "Ukedag: lørdag." under a TEA date field once it holds a whole date (issue 237), so a typed date
// that does not match the week ("kurset på lørdag" on a Monday) shows before it is saved.
export function weekdayHint(value: string): string | undefined {
  if (!isoDay.test(value)) return undefined
  const day = new Date(`${value}T00:00:00Z`)
  // A day that does not exist ("2026-02-31") would roll over to another one.
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) {
    return undefined
  }
  return m.tea_day_weekday({ weekday: weekdayText(value) })
}
