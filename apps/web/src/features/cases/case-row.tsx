import {
  type CaseStage,
  type CountdownView,
  caseTypeOf,
  countdownView,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Countdown } from '@gront-lys/ui/countdown'
import type { CaseKind } from '@gront-lys/ui/kind-badge'

// The kind badge's colour for each case type (spec 0032, AC-12). A new case type adds its kind here.
const kinds: Readonly<Record<string, CaseKind>> = {
  deviation: 'avv',
  tea_deviation: 'tea',
  follow_up: 'til',
  hospitering: 'hos',
  meeting: 'mot',
}

export function kindOf(type: string): CaseKind {
  return kinds[type] ?? 'avv'
}

// The badge shows the reference with a space, like a line number ("TEA 3"); everywhere else it
// keeps its stored form ("TEA-3").
export function badgeCode(reference: string): string {
  return reference.replace('-', ' ')
}

// A meeting or hospitering in its writing step has taken place, so its date being past is not late
// (core's `countdownView` `held`).
export function heldEvent(type: string, stage: CaseStage): boolean {
  return caseTypeOf(type).dateKind === 'date' && stage === 'in_progress'
}

// "frist" before a deadline, "dato" before the day a meeting or a hospitering happens.
type DateKind = 'deadline' | 'date'

function prefixFor(dateKind: DateKind): string {
  return dateKind === 'date' ? m.countdown_date() : m.countdown_deadline()
}

function prefixOf(type: string): string {
  return prefixFor(caseTypeOf(type).dateKind === 'date' ? 'date' : 'deadline')
}

// "14. nov.": the short date a countdown shows from 14 days out (and a closed row its closing day), read as UTC so the day never shifts.
const shortDate = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})

export function dateText(day: string): string {
  return shortDate.format(new Date(`${day}T00:00:00Z`))
}

type CountdownProps = {
  readonly tone: CountdownView['tone']
  readonly prefix?: string
  readonly value: string
  readonly unit?: string
}

function parts(view: CountdownView, prefix: string): CountdownProps {
  const { tone } = view
  switch (view.kind) {
    case 'over': {
      const days = view.days ?? 0
      return {
        tone,
        prefix,
        value: String(days),
        unit: days === 1 ? m.countdown_over_one() : m.countdown_over(),
      }
    }
    case 'today':
      return { tone, prefix, value: m.countdown_today() }
    case 'tomorrow':
      return { tone, prefix, value: m.countdown_tomorrow() }
    case 'days':
      return {
        tone,
        prefix: m.countdown_in(),
        value: String(view.days ?? 0),
        unit: m.countdown_days(),
      }
    case 'date':
      return { tone, prefix, value: dateText(view.date ?? '') }
    case 'none':
      return { tone, value: m.countdown_none() }
    case 'closed':
      return { tone, value: m.countdown_closed() }
    case 'cancelled':
      return { tone, value: m.countdown_cancelled() }
    case 'backfill':
      return { tone, value: m.countdown_backfill() }
    case 'minutes_missing':
      return { tone, value: m.countdown_minutes_missing() }
  }
}

// The words of a countdown on one line, for the row's accessible name ("frist om 2 dager").
function countdownText(view: CountdownView, prefix: string): string {
  const p = parts(view, prefix)
  const head = view.kind === 'days' ? `${prefix} ${p.prefix}` : p.prefix
  return [head, p.value, p.unit].filter(Boolean).join(' ')
}

// A row's countdown (spec 0032, AC-13): core's `countdownView` in words. "om" sits above the
// number for 2 to 13 days, the prefix ("frist", "dato") above everything else that has a date.
export function CaseCountdown({
  view,
  type,
}: {
  readonly view: CountdownView
  readonly type: string
}) {
  return (
    <Countdown
      {...parts(view, prefixOf(type))}
      text={countdownText(view, prefixOf(type))}
    />
  )
}

// A dated row that is not a case, on I dag (spec 0034, AC-4): its day as the same countdown.
export function DayCountdown({
  dueOn,
  now,
  dateKind = 'deadline',
}: {
  readonly dueOn: string
  readonly now: Date
  readonly dateKind?: DateKind
}) {
  const view = countdownView({ dueOn, stage: 'in_progress' }, now)
  return (
    <Countdown
      {...parts(view, prefixFor(dateKind))}
      text={countdownText(view, prefixFor(dateKind))}
    />
  )
}

// The countdown's words without the prefix ("om 2 dager", "3 dager over", "i dag", "14. nov."),
// for the record's Frist cell, whose label already says "Frist" or "Dato" (spec 0032, AC-17).
export function countdownValue(view: CountdownView): string {
  const p = parts(view, '')
  return [view.kind === 'days' ? p.prefix : undefined, p.value, p.unit]
    .filter(Boolean)
    .join(' ')
}

// "Frist" or "Dato" for a kind, as the facts strip labels its first cell.
export function dateLabel(type: string): string {
  return caseTypeOf(type).dateKind === 'date'
    ? m.case_fact_date()
    : m.case_fact_due()
}
