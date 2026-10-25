import {
  type TeaDeadlineView,
  teaDeadlineView,
  teaNotRegistered,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import type { CasePageData } from '#/features/cases/actions'
import { weekdayDayText } from '#/features/cases/labels'

// The four day deadline of a TEA deviation as the case page and its printout show it (issue 237):
// kept after the fix, with whether it was met, so a corrected case never reads as if its deadline
// was removed. Built from the sections the viewer reads, so it never says more than the page.

export function pageTeaDeadline(
  page: Pick<CasePageData, 'type' | 'category' | 'teaReport' | 'teaCorrection'>,
): TeaDeadlineView | undefined {
  if (page.type !== 'tea_deviation') return undefined
  return teaDeadlineView({
    category: page.category,
    sections: {
      report: page.teaReport?.content,
      correction: page.teaCorrection?.content,
    },
  })
}

export type TeaDeadlineFact = {
  // The deadline, "lørdag 3. oktober 2026"; none where the regulation sets none.
  readonly day?: string
  // Whether it was met, that the fix was registered, or why there is none.
  readonly status?: string
  // A short word for the header, "Holdt" or "Ikke holdt", and which, once the fix is registered.
  readonly short?: string
  readonly met?: boolean
  // The deadline is still the case's due date, "Beregnet fra opplæringsdatoen".
  readonly derived: boolean
  // Whether the help text on the cautious four day reading applies.
  readonly cautious: boolean
}

// `dueOn` covers a viewer who reads the report but not the correction: with a deadline and no due
// date, the fix was registered, though they cannot see when.
export function teaDeadlineFact(
  page: Pick<
    CasePageData,
    'type' | 'category' | 'teaReport' | 'teaCorrection' | 'dueOn'
  >,
): TeaDeadlineFact {
  const view = pageTeaDeadline(page)
  if (view === undefined) {
    return page.dueOn
      ? { day: weekdayDayText(page.dueOn), derived: true, cautious: true }
      : { derived: false, cautious: true }
  }
  switch (view.kind) {
    case 'none':
      return { status: m.tea_deadline_none(), derived: false, cautious: false }
    case 'open':
      return page.dueOn
        ? { day: weekdayDayText(view.on), derived: true, cautious: true }
        : {
            day: weekdayDayText(view.on),
            status: m.tea_deadline_registered(),
            derived: false,
            cautious: true,
          }
    case 'met':
      return {
        day: weekdayDayText(view.on),
        status: m.tea_deadline_met({ date: weekdayDayText(view.registeredOn) }),
        short: m.tea_deadline_met_short(),
        met: true,
        derived: false,
        cautious: true,
      }
    case 'missed':
      return {
        day: weekdayDayText(view.on),
        status: m.tea_deadline_missed({
          date: weekdayDayText(view.registeredOn),
        }),
        short: m.tea_deadline_missed_short(),
        met: false,
        derived: false,
        cautious: true,
      }
  }
}

// The deadline as one printed value: the day, or "Ingen frist", and its status.
export function teaDeadlinePrint(fact: TeaDeadlineFact): string {
  const date = fact.day ?? m.case_fact_due_none()
  return fact.status ? m.tea_deadline_print({ date, note: fact.status }) : date
}

// The help under "Retting i TSK" (spec 0021, AC-6; issue 237): what "Rettet" is measured against,
// worded for why the four days hold, or that a fix of content has no deadline.
export function teaCorrectionHint(
  category: string | undefined,
  view: TeaDeadlineView | undefined,
): string {
  if (view?.kind === 'none') return m.tea_hint_correction_timing()
  if (category === teaNotRegistered) {
    return m.tea_hint_correction_timing_not_registered()
  }
  if (category === 'wrong_student') return m.tea_hint_correction_timing_legal()
  return view === undefined
    ? m.tea_hint_correction_timing()
    : m.tea_hint_correction_timing_no_tsk_date()
}
