import type { TodayTone } from '@gront-lys/core/inbox'
import { m } from '@gront-lys/i18n/messages'

// Numbers up to six as words ("To frister er passert"), larger ones as digits.
const numberWords = [
  undefined,
  () => m.number_1(),
  () => m.number_2(),
  () => m.number_3(),
  () => m.number_4(),
  () => m.number_5(),
  () => m.number_6(),
] as const

function count(n: number): string {
  const word = numberWords[n]?.() ?? String(n)
  return word.charAt(0).toUpperCase() + word.slice(1)
}

// The status band's words (spec 0032, AC-9): the state in capitals, one lead sentence chosen by
// `todayStatus`, and the link to the readiness fix when the school's setup has gaps.
export function bandWords(status: {
  readonly tone: TodayTone
  readonly overdue: number
  readonly soon: number
  readonly gapsRed: number
  readonly gapsYellow: number
}): { readonly state: string; readonly lead: string; readonly gaps?: string } {
  // In the board's own words, "må fikses" and "bør sjekkes", so the link and the Klasser tab's
  // count ("Klasser, 3 må fikses") never seem to disagree.
  const { gapsRed: red, gapsYellow: yellow } = status
  const gaps =
    red > 0 && yellow > 0
      ? m.today_gaps_link_both({ red, yellow })
      : red > 0
        ? m.today_gaps_link_red({ count: red })
        : yellow > 0
          ? m.today_gaps_link_yellow({ count: yellow })
          : undefined
  if (status.tone === 'danger') {
    const lead =
      status.overdue > 0
        ? status.overdue === 1
          ? m.today_lead_overdue_one()
          : m.today_lead_overdue({ count: count(status.overdue) })
        : status.gapsRed === 1
          ? m.today_lead_gaps_red_one()
          : m.today_lead_gaps_red({ count: count(status.gapsRed) })
    return { state: m.today_state_danger(), lead, gaps }
  }
  if (status.tone === 'warning') {
    const lead =
      status.soon > 0
        ? status.soon === 1
          ? m.today_lead_soon_one()
          : m.today_lead_soon({ count: count(status.soon) })
        : status.gapsYellow === 1
          ? m.today_lead_gaps_yellow_one()
          : m.today_lead_gaps_yellow({ count: count(status.gapsYellow) })
    return { state: m.today_state_warning(), lead, gaps }
  }
  return { state: m.today_state_ok(), lead: m.today_lead_ok(), gaps }
}
