import type { NoticeLine } from '@gront-lys/core/notice'
import { osloDay } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Icon } from '@gront-lys/ui/icon'
import { Download } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { dayText } from '#/features/cases/labels'
import { draftKeys } from '#/features/drafts/keys'
import { useDraftReopen } from '#/features/drafts/use-draft-reopen'
import type { PrintNotice } from '#/features/print/notice'
import { PrintForm, printNoticeText } from '#/features/print/print-form'
import type { ChangeNoticeData } from './actions'
import {
  AddEntryDialog,
  DismissDialog,
  SendDialog,
  StartDialog,
} from './notice-dialogs'
import { removeChangeEntry } from './server'
import {
  type LineGroup,
  lineBadge,
  lineGroup,
  lineText,
  nameOf,
  refusalText,
} from './words'

type Wanted =
  | { readonly kind: 'start' }
  | { readonly kind: 'add' }
  | { readonly kind: 'send' }
  | {
      readonly kind: 'dismiss'
      readonly lineKey: string
      readonly words: string
      readonly isStart: boolean
    }

const groups: readonly {
  readonly group: LineGroup
  readonly title: () => string
}[] = [
  { group: 'straks', title: m.notice_group_straks },
  { group: 'staff', title: m.notice_group_staff },
  { group: 'other', title: m.notice_group_other },
]

// /s/<slug>/skole/endringsmelding (spec 0038): the starting point, the lines for the next letter
// in three groups, what is not to be reported, and the letters sent. For the active faglig leder
// only (AC-1); a closed school reads it without buttons, and downloads still work. `notice` is a
// refused PDF, shown above the letter's button (AC-18) or above the history for a reprint (AC-19).
export function ChangeNoticePage({
  schoolSlug,
  data,
  notice,
}: {
  readonly schoolSlug: string
  readonly data: ChangeNoticeData
  readonly notice:
    | { readonly notice: PrintNotice; readonly reprint: boolean }
    | undefined
}) {
  const router = useRouter()
  // A new key per opening, so a dialog starts fresh without a flash while it closes.
  const [dialog, setDialog] = useState<
    (Wanted & { readonly key: number }) | undefined
  >()
  const [open, setOpen] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const [removing, setRemoving] = useState(false)
  const words = (line: NoticeLine) =>
    lineText(line, data.names, data.classLabels)
  const canEdit = !data.readOnly

  function show(next: Wanted) {
    setDialog({ ...next, key: (dialog?.key ?? 0) + 1 })
    setOpen(true)
  }

  // A dialog with a draft opens again after a reload (spec 0040, AC-4).
  useDraftReopen(
    draftKeys.noticeDialogs(),
    ([kind, ...rest]) => {
      if (kind === 'add') {
        show({ kind: 'add' })
        return true
      }
      const line = data.lines.find((l) => l.key === rest.join(':'))
      if (kind !== 'dismiss' || !line || line.kind === 'manual') return false
      show({
        kind: 'dismiss',
        lineKey: line.key,
        words: words(line),
        isStart: line.kind === 'staff_started',
      })
      return true
    },
    canEdit,
  )

  // "Angre" and "Fjern" (AC-8, AC-9): delete the pending entry, then reload.
  async function remove(entryId: string) {
    setFailure(undefined)
    setRemoving(true)
    try {
      const answer = await removeChangeEntry({
        data: { slug: schoolSlug, entryId },
      }).catch(() => undefined)
      if (!answer) setFailure(m.admin_failed())
      else if (!answer.ok) setFailure(refusalText(answer.error))
      else await router.invalidate()
    } finally {
      setRemoving(false)
    }
  }

  const last = data.history[0]
  const printAction = `/s/${schoolSlug}/utskrift/endringsmelding`
  const letterForm = data.lines.length > 0 && data.linesKey !== undefined
  // A refused reprint shows above the history; so does any refusal once the letter's own button
  // is gone (its lines were sent meanwhile).
  const reprintNotice =
    notice && (notice.reprint || !letterForm) ? notice.notice : undefined
  const sentRows = data.history.filter((row) => row.kind === 'sent')

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.notice_title()} lead={m.notice_lead()} />
      {!data.started ? (
        <EmptyState
          heading={m.notice_not_started_heading()}
          text={m.notice_not_started_body()}
          action={
            canEdit ? (
              <Button onClick={() => show({ kind: 'start' })}>
                {m.notice_start()}
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col">
          <SectionBlock title={m.notice_pending_heading()}>
            <div className="flex flex-col gap-6 pb-4">
              {data.lines.length === 0 ? (
                <div className="flex flex-col gap-1">
                  <p>{m.notice_none()}</p>
                  {last ? (
                    <p className="text-sm text-text-muted">
                      {last.kind === 'sent'
                        ? m.notice_last_sent({
                            date: dayText(osloDay(last.createdAt), true),
                          })
                        : m.notice_baseline_on({
                            date: dayText(osloDay(last.createdAt), true),
                          })}
                    </p>
                  ) : null}
                </div>
              ) : (
                groups.map(({ group, title }) => {
                  const lines = data.lines.filter((l) => lineGroup(l) === group)
                  if (lines.length === 0) return null
                  return (
                    <div key={group} className="flex flex-col gap-2">
                      <h3 className="font-semibold">{title()}</h3>
                      <ul className="flex flex-col divide-y divide-border border-y border-border">
                        {lines.map((line) => (
                          <LineRow
                            key={line.key}
                            line={line}
                            words={words(line)}
                            today={data.today}
                            disabled={removing}
                            onAction={
                              !canEdit
                                ? undefined
                                : line.kind === 'manual'
                                  ? () => void remove(line.entryId)
                                  : () =>
                                      show({
                                        kind: 'dismiss',
                                        lineKey: line.key,
                                        words: words(line),
                                        isStart: line.kind === 'staff_started',
                                      })
                            }
                          />
                        ))}
                      </ul>
                    </div>
                  )
                })
              )}
              {letterForm ? (
                <PrintForm
                  action={printAction}
                  fields={{ linesKey: data.linesKey ?? '' }}
                  notice={notice?.reprint ? undefined : notice?.notice}
                  label={m.notice_print_download()}
                />
              ) : null}
              <InlineStatus tone="danger">{failure}</InlineStatus>
              {canEdit ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Button
                    disabled={data.lines.length === 0}
                    onClick={() => show({ kind: 'send' })}
                  >
                    {m.notice_send()}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => show({ kind: 'add' })}
                  >
                    {m.notice_add()}
                  </Button>
                </div>
              ) : null}
              {data.lines.length > 0 ? (
                <p className="text-sm text-text-muted">
                  {m.notice_send_note()}
                </p>
              ) : null}
            </div>
          </SectionBlock>
          {data.dismissed.length > 0 ? (
            <SectionBlock title={m.notice_dismissed_heading()}>
              <ul className="mb-4 flex flex-col divide-y divide-border border-y border-border">
                {data.dismissed.map((entry) => {
                  const text = words(entry.line)
                  return (
                    <li
                      key={entry.id}
                      className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <span>{text}</span>
                        <span className="text-sm text-text-muted">
                          {m.notice_dismissed_reason({ reason: entry.reason })}
                        </span>
                      </div>
                      {canEdit ? (
                        <Button
                          variant="secondary"
                          disabled={removing}
                          aria-label={m.notice_restore_for({ line: text })}
                          onClick={() => void remove(entry.id)}
                        >
                          {m.notice_restore()}
                        </Button>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </SectionBlock>
          ) : null}
          {data.notOnLetter.length > 0 ? (
            <SectionBlock title={m.notice_not_on_letter_heading()}>
              <ul className="mb-4 flex flex-col gap-2">
                {data.notOnLetter.map((code) => (
                  <li key={code}>
                    {m.notice_not_on_letter_class({
                      klasse: data.classLabels[code] ?? code,
                    })}
                  </li>
                ))}
              </ul>
            </SectionBlock>
          ) : null}
          <SectionBlock title={m.notice_history_heading()}>
            {sentRows.length > 0 && (reprintNotice || !letterForm) ? (
              <div className="flex flex-col gap-2 pb-3">
                {reprintNotice ? (
                  <InlineStatus tone="danger">
                    {printNoticeText(reprintNotice)}
                  </InlineStatus>
                ) : null}
                {/* Beside the letter's own button already when that shows. */}
                {letterForm ? null : (
                  <p className="text-sm text-text-muted">
                    {m.print_privacy_hint()}
                  </p>
                )}
              </div>
            ) : null}
            <ul className="mb-4 flex flex-col divide-y divide-border border-y border-border">
              {data.history.map((row) => {
                const date = dayText(osloDay(row.createdAt), true)
                const name = nameOf(data.names, row.actorMemberId)
                return (
                  <li key={row.id} className="flex flex-col gap-2 py-3">
                    <span>
                      {row.kind === 'baseline'
                        ? m.notice_history_baseline({ date, name })
                        : row.lineCount === 1
                          ? m.notice_history_sent_one({ date, name })
                          : m.notice_history_sent_many({
                              date,
                              name,
                              count: String(row.lineCount),
                            })}
                    </span>
                    {row.dismissed.map((entry) => (
                      <span key={entry.id} className="text-sm text-text-muted">
                        {m.notice_history_dismissed({
                          line: words(entry.line),
                          reason: entry.reason,
                        })}
                      </span>
                    ))}
                    {row.kind === 'sent' ? (
                      // AC-19: the sent letter again, as a native form post like the letter's.
                      <form method="post" action={printAction}>
                        <input type="hidden" name="melding" value={row.id} />
                        <Button
                          type="submit"
                          variant="secondary"
                          aria-label={m.notice_print_again_for({ date })}
                        >
                          <Icon icon={Download} />
                          {m.notice_print_again()}
                        </Button>
                      </form>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </SectionBlock>
        </div>
      )}
      {!canEdit || !dialog ? null : dialog.kind === 'start' ? (
        <StartDialog
          key={dialog.key}
          schoolSlug={schoolSlug}
          open={open}
          onOpenChange={setOpen}
        />
      ) : dialog.kind === 'add' ? (
        <AddEntryDialog
          key={dialog.key}
          schoolSlug={schoolSlug}
          open={open}
          onOpenChange={setOpen}
          today={data.today}
        />
      ) : dialog.kind === 'send' ? (
        <SendDialog
          key={dialog.key}
          schoolSlug={schoolSlug}
          open={open}
          onOpenChange={setOpen}
          linesKey={data.linesKey ?? ''}
        />
      ) : (
        <DismissDialog
          key={dialog.key}
          schoolSlug={schoolSlug}
          open={open}
          onOpenChange={setOpen}
          lineKey={dialog.lineKey}
          lineWords={dialog.words}
          isStart={dialog.isStart}
        />
      )}
    </div>
  )
}

// One line for the letter (AC-7): its words, date and deadline badge, and its one action.
function LineRow({
  line,
  words,
  today,
  disabled,
  onAction,
}: {
  readonly line: NoticeLine
  readonly words: string
  readonly today: string
  readonly disabled: boolean
  readonly onAction: (() => void) | undefined
}) {
  const badge = lineBadge(line, today)
  const manual = line.kind === 'manual'
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <span>{words}</span>
        <span className="text-sm text-text-muted">
          {m.notice_line_date({ date: dayText(line.date, true) })}
        </span>
        <span>
          <Badge tone={badge.tone}>{badge.text}</Badge>
        </span>
        {line.kind === 'staff_started' && line.withdrawnInvite ? (
          <span className="text-sm text-text-muted">
            {m.notice_line_withdrawn_hint()}
          </span>
        ) : null}
      </div>
      {onAction ? (
        <Button
          variant="secondary"
          disabled={disabled}
          aria-label={
            manual
              ? m.notice_remove_for({ line: words })
              : m.notice_dismiss_for({ line: words })
          }
          onClick={onAction}
        >
          {manual ? m.notice_remove() : m.notice_dismiss()}
        </Button>
      ) : null}
    </li>
  )
}
