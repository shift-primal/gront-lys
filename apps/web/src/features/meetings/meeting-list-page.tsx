import type { MeetingListCursor, MeetingListRow } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Icon } from '@gront-lys/ui/icon'
import { Plus } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { categoryLabel, dayText, stepLabel } from '#/features/cases/labels'
import { nameText, stageTones } from '#/features/cases/list-words'
import type { MeetingList } from './actions'
import { listMeetings } from './server'

type More = {
  readonly from: MeetingList
  readonly rows: readonly MeetingListRow[]
  readonly next: MeetingListCursor | undefined
}

// /s/<slug>/moter (spec 0020, AC-14): "Kommende", every open meeting the viewer may see, the
// earliest date first, 50 a page with "Vis flere". An open meeting dated before today shows
// "Referat mangler". "Nytt møte" only for those who may create one. At 390px each row is a card.
export function MeetingListPage({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: MeetingList
}) {
  const [more, setMore] = useState<More | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [focusRef, setFocusRef] = useState<string | undefined>(undefined)
  const current = more?.from === list ? more : undefined
  const rows = current ? [...list.rows, ...current.rows] : list.rows
  const next = current ? current.next : list.next

  // After "Vis flere", focus moves to the first new row.
  useEffect(() => {
    if (!focusRef) return
    document.getElementById(rowLinkId(focusRef))?.focus()
    setFocusRef(undefined)
  }, [focusRef])

  const showMore = async () => {
    if (next === undefined) return
    setLoading(true)
    setFailed(false)
    try {
      const answer = await listMeetings({
        data: { slug: schoolSlug, after: next },
      })
      if (!answer.ok) {
        setFailed(true)
        return
      }
      setMore({
        from: list,
        rows: [...(current?.rows ?? []), ...answer.value.rows],
        next: answer.value.next,
      })
      setFocusRef(answer.value.rows[0]?.reference)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const create = (variant: 'primary' | 'secondary') =>
    list.canCreate ? (
      <Link
        to="/s/$schoolSlug/moter/ny"
        params={{ schoolSlug }}
        className={cn(buttonStyles({ variant }), 'no-underline')}
      >
        <Icon icon={Plus} />
        {m.meeting_new()}
      </Link>
    ) : undefined

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.meetings_title()}
        lead={m.meetings_lead()}
        actions={rows.length === 0 ? undefined : create('secondary')}
      />
      <section aria-labelledby="moter-kommende" className="flex flex-col gap-4">
        <h2 id="moter-kommende" className="text-xl">
          {m.meetings_upcoming()}
        </h2>
        {rows.length === 0 ? (
          <EmptyState
            heading={m.meetings_empty_heading()}
            text={
              list.canCreate ? m.meetings_empty() : m.meetings_empty_member()
            }
            action={
              create('primary') ?? (
                <Link
                  to="/s/$schoolSlug/innboks"
                  params={{ schoolSlug }}
                  className={cn(
                    buttonStyles({ variant: 'secondary' }),
                    'no-underline',
                  )}
                >
                  {m.nav_inbox()}
                </Link>
              )
            }
          />
        ) : (
          <Table caption={m.meetings_caption()}>
            <TableHead>
              <tr>
                <TableHeaderCell>{m.meetings_col_when()}</TableHeaderCell>
                <TableHeaderCell>{m.meetings_col_kind()}</TableHeaderCell>
                <TableHeaderCell>{m.meetings_col_title()}</TableHeaderCell>
                <TableHeaderCell>
                  {m.meetings_col_participants()}
                </TableHeaderCell>
                <TableHeaderCell>{m.meetings_col_status()}</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <Row
                  key={row.reference}
                  schoolSlug={schoolSlug}
                  row={row}
                  today={list.today}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </section>
      {next === undefined ? null : (
        <div className="flex flex-col items-start gap-3">
          <Button
            variant="secondary"
            disabled={loading}
            onClick={() => void showMore()}
          >
            {m.deviations_more()}
          </Button>
          <InlineStatus tone="danger">
            {failed ? m.meetings_more_failed() : null}
          </InlineStatus>
        </div>
      )}
    </div>
  )
}

function rowLinkId(reference: string): string {
  return `mote-${reference}`
}

function whenText(row: MeetingListRow, today: string): string {
  if (!row.dueOn) return m.meeting_plan_none()
  const date = dayText(row.dueOn, row.dueOn.slice(0, 4) !== today.slice(0, 4))
  return row.startsAt ? m.meetings_when({ date, time: row.startsAt }) : date
}

// "Deltakere": the first two names, then "+n" (said as "og n til").
function Participants({ row }: { readonly row: MeetingListRow }) {
  const participants = row.participants
  if (!participants) return null
  const names = participants.names.map(nameText).join(', ')
  if (participants.more === 0) return <span>{names}</span>
  return (
    <span>
      {names}{' '}
      <span aria-hidden="true">
        {m.meetings_participants_more({ count: participants.more })}
      </span>
      <span className="sr-only">
        {m.meetings_participants_more_label({ count: participants.more })}
      </span>
    </span>
  )
}

function Row({
  schoolSlug,
  row,
  today,
}: {
  readonly schoolSlug: string
  readonly row: MeetingListRow
  readonly today: string
}) {
  return (
    <TableRow>
      <TableCell label={m.meetings_col_when()} header>
        <Link
          id={rowLinkId(row.reference)}
          to="/s/$schoolSlug/sak/$reference"
          params={{ schoolSlug, reference: row.reference }}
          className="font-semibold text-text underline underline-offset-2 visited:text-text"
        >
          {whenText(row, today)}
        </Link>
      </TableCell>
      <TableCell label={m.meetings_col_kind()}>
        {categoryLabel('meeting', row.category)}
      </TableCell>
      <TableCell label={m.meetings_col_title()}>
        <span className="break-words">{row.title}</span>
      </TableCell>
      <TableCell label={m.meetings_col_participants()}>
        <Participants row={row} />
      </TableCell>
      <TableCell label={m.meetings_col_status()}>
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={stageTones[row.stage]}>
            {stepLabel('meeting', row.step)}
          </Badge>
          {row.minutesMissing ? (
            <Badge tone="warning">{m.meeting_minutes_missing()}</Badge>
          ) : null}
        </span>
      </TableCell>
    </TableRow>
  )
}
