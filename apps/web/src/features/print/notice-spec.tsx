import {
  type NoticePrintForm,
  noticePrintForm,
  noticeState,
} from '@gront-lys/core/notice'
import { osloDay } from '@gront-lys/core/oslo'
import { printFileName } from '@gront-lys/core/print'
import {
  activeClassesOf,
  listOfferedClasses,
  memberNames,
  readChangeNoticeFacts,
  readSentChangeNotice,
} from '@gront-lys/db'
import { lineMembers } from '#/features/change-notice/actions'
import { NoticeDocument } from './notice-document'
import { noticePrint } from './notice-print'
import type { PrintSpec } from './route'

// `/s/<slug>/utskrift/endringsmelding` (spec 0038, AC-18 to AC-20): the active faglig leder's
// change notice letter under `school.viewInfo`. With `linesKey` it prints the pending lines, or
// `stale` when they changed since the page loaded; with `melding` a sent letter's stored lines.
// No pending line, or an id that is not a sent row of this school, is not found.
export const noticePrintSpec: PrintSpec<NoticePrintForm> = {
  kind: 'notice',
  action: 'school.viewInfo',
  form: noticePrintForm,
  // A reprint comes back with `kopi=1`, so a refusal shows by the history it was pressed in.
  page: (slug, form) =>
    'melding' in form
      ? `/s/${slug}/skole/endringsmelding?kopi=1`
      : `/s/${slug}/skole/endringsmelding`,
  build: async (ctx, frame, now) => {
    const { tx, scope, data } = ctx
    const today = osloDay(now)
    const read = await readChangeNoticeFacts(tx, {
      schoolId: scope.schoolId,
      today,
    })
    if (!read.started) return undefined
    const letter =
      'linesKey' in data
        ? read.pending.length === 0
          ? undefined
          : read.linesKey !== data.linesKey
            ? 'stale'
            : { lines: read.pending, sentAt: undefined, noticeId: undefined }
        : await readSentChangeNotice(tx, data.melding).then((sent) =>
            sent
              ? {
                  lines: sent.lines,
                  sentAt: sent.createdAt,
                  noticeId: data.melding,
                }
              : undefined,
          )
    if (letter === undefined || letter === 'stale') return letter
    // One after another: a transaction is one connection, which runs one query at a time.
    const names = await memberNames(tx, letter.lines.flatMap(lineMembers))
    const classes = await listOfferedClasses(tx)
    const starters = letter.lines.flatMap((l) =>
      l.kind === 'staff_started' ? [l.memberId] : [],
    )
    const held = await activeClassesOf(tx, starters, today)
    const state = noticeState(read.facts)
    return {
      fileName: printFileName({ kind: 'notice', slug: data.slug }, now),
      document: (
        <NoticeDocument
          print={noticePrint({
            lines: letter.lines,
            names: Object.fromEntries(names),
            classLabels: Object.fromEntries(
              classes.map((c) => [c.code, c.label]),
            ),
            classes: held,
            school: {
              name: frame.schoolName,
              orgNumber: frame.orgNumber,
              place: state.placeOfBusiness,
            },
            sentAt: letter.sentAt,
          })}
          facts={frame}
          now={now}
        />
      ),
      printed: { kind: 'change_notice_printed', noticeId: letter.noticeId },
    }
  },
}
