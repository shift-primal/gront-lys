import type { NoticeLine, NoticePlace } from '@gront-lys/core/notice'
import { osloDay } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'
import { dayText } from '#/features/cases/labels'
import {
  lineGroup,
  lineText,
  type Names,
  nameOf,
} from '#/features/change-notice/words'

// The change notice letter as words (spec 0038, AC-18, AC-19): the lines in the page's three
// groups and in the page's words, a block per starter or leaver with a blank for the fødselsnummer
// (never stored), and a reprint's send day. Names and classes are read on the print day.

export type NoticePrintLine = { readonly text: string; readonly date: string }

export type NoticePrintStaff = {
  readonly key: string
  readonly name: string
  // "Begynner 3. november 2026" or "Slutter …".
  readonly change: string
  // A starter's classes today; none for a leaver.
  readonly classes?: string
}

export type NoticePrint = {
  readonly title: string
  // A sent letter printed again: "Sendt <dato>" and the note on names and classes.
  readonly sent?: { readonly on: string; readonly note: string }
  readonly to: string
  readonly from: string
  readonly straks: readonly NoticePrintLine[]
  readonly staff: readonly NoticePrintStaff[]
  readonly other: readonly NoticePrintLine[]
}

const longDay = (day: string) => dayText(day, true)

function placeText(place: NoticePlace): string {
  return `${place.street}, ${place.postcode} ${place.city}`
}

export function noticePrint(input: {
  readonly lines: readonly NoticeLine[]
  readonly names: Names
  readonly classLabels: Readonly<Record<string, string>>
  // Each starter's active classes today, by class order.
  readonly classes: ReadonlyMap<string, readonly string[]>
  readonly school: {
    readonly name: string
    readonly orgNumber: string
    readonly place: NoticePlace | undefined
  }
  readonly sentAt?: Date
}): NoticePrint {
  const { lines, names, classLabels, school } = input
  const dated = (line: NoticeLine): NoticePrintLine => ({
    text: lineText(line, names, classLabels),
    date: m.notice_line_date({ date: longDay(line.date) }),
  })
  return {
    title: m.notice_print_title(),
    sent: input.sentAt
      ? {
          on: m.notice_print_sent({ date: longDay(osloDay(input.sentAt)) }),
          note: m.notice_print_reprint_note(),
        }
      : undefined,
    to: m.notice_print_to(),
    from: school.place
      ? m.notice_print_from({
          name: school.name,
          number: school.orgNumber,
          place: placeText(school.place),
        })
      : m.notice_print_from_no_place({
          name: school.name,
          number: school.orgNumber,
        }),
    straks: lines.filter((l) => lineGroup(l) === 'straks').map(dated),
    staff: lines.flatMap((l) => {
      if (l.kind === 'staff_started') {
        const codes = input.classes.get(l.memberId) ?? []
        return [
          {
            key: l.key,
            name: nameOf(names, l.memberId),
            change: m.notice_print_starts({ date: longDay(l.date) }),
            classes:
              codes.length > 0
                ? m.notice_print_classes({ classes: codes.join(', ') })
                : m.notice_print_no_classes(),
          },
        ]
      }
      if (l.kind === 'staff_left') {
        return [
          {
            key: l.key,
            name: nameOf(names, l.memberId),
            change: m.notice_print_leaves({ date: longDay(l.date) }),
          },
        ]
      }
      return []
    }),
    other: lines.filter((l) => lineGroup(l) === 'other').map(dated),
  }
}
