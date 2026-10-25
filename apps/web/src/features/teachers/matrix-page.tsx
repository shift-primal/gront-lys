import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Disclosure } from '@gront-lys/ui/disclosure'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { roleWord } from '#/features/people/words'
import { ruleWords } from '#/features/readiness/words'
import type { AuthorisationView } from './actions'
import { ConfirmDialog } from './authorisation-section'
import type {
  ApprovalsMatrixView,
  MatrixCellView,
  MatrixRowView,
} from './matrix-actions'
import { day, matrixCellWord } from './words'

type Column = ApprovalsMatrixView['columns'][number]

// /s/<slug>/laerere/godkjenninger (spec 0030): every teacher against every class, each cell the
// recorded state, a "no right to teach" line where the board's rule says so (AC-7), and the card's
// confirm dialog on every current row (AC-8). On save the page reloads by router invalidate.
export function ApprovalsMatrix({
  schoolSlug,
  view,
}: {
  readonly schoolSlug: string
  readonly view: ApprovalsMatrixView
}) {
  // A new key per open, so the dialog always starts from the row as loaded.
  const [open, setOpen] = useState<
    { readonly row: AuthorisationView; readonly key: number } | undefined
  >()
  const start = (row: AuthorisationView) =>
    setOpen((o) => ({ row, key: (o?.key ?? 0) + 1 }))
  if (view.rows.length === 0) {
    return (
      <EmptyState
        heading={m.matrix_empty_heading()}
        text={m.matrix_empty()}
        headingLevel={2}
        action={
          <Link
            to="/s/$schoolSlug/personer"
            params={{ schoolSlug }}
            className={cn(
              buttonStyles({ variant: 'secondary' }),
              'no-underline',
            )}
          >
            {m.matrix_empty_link()}
          </Link>
        }
      />
    )
  }
  return (
    <div className="flex flex-col gap-6">
      {view.readOnly ? (
        <InlineStatus tone="info">{m.matrix_read_only()}</InlineStatus>
      ) : null}
      {view.columns.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p>{m.readiness_no_classes()}</p>
          <Link
            to="/s/$schoolSlug/skole"
            params={{ schoolSlug }}
            className={cn(
              buttonStyles({ variant: 'secondary' }),
              'no-underline',
            )}
          >
            {m.readiness_no_classes_link()}
          </Link>
        </div>
      ) : null}
      {/* Which date applies when a class's "Gyldig til" and "Regodkjenning" differ, and where
          B78 is (usertest 2026-10-25). */}
      {view.columns.length > 0 ? (
        <div className="flex max-w-text flex-col gap-2 text-sm text-text-muted">
          <p>{m.matrix_dates_note()}</p>
          {view.b78Offered ? <p>{m.matrix_b78_note()}</p> : null}
        </div>
      ) : null}
      {/* A wide school scrolls sideways from 768px; below that each row is a card (AC-9). */}
      <div className="md:overflow-x-auto">
        <Table caption={m.matrix_caption()}>
          <TableHead>
            <tr>
              <TableHeaderCell>{m.matrix_col_person()}</TableHeaderCell>
              {view.columns.map((c) => (
                <TableHeaderCell key={c.code} nowrap={c.offered}>
                  {columnName(c)}
                </TableHeaderCell>
              ))}
              {/* One long word: it scrolls with the table rather than break inside. */}
              <TableHeaderCell nowrap>{m.matrix_col_period()}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {view.rows.map((row) => (
              <MatrixRow
                key={row.memberId}
                schoolSlug={schoolSlug}
                row={row}
                columns={view.columns}
                readOnly={view.readOnly}
                today={view.today}
                onConfirm={start}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      {open ? (
        <ConfirmDialog
          key={open.key}
          schoolSlug={schoolSlug}
          row={open.row}
          today={view.today}
          onOpenChange={(isOpen) => {
            if (!isOpen) setOpen(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

const columnName = (c: Column) =>
  c.offered ? c.label : m.matrix_not_offered({ klasse: c.label })

function MatrixRow({
  schoolSlug,
  row,
  columns,
  readOnly,
  today,
  onConfirm,
}: {
  readonly schoolSlug: string
  readonly row: MatrixRowView
  readonly columns: readonly Column[]
  readonly readOnly: boolean
  readonly today: string
  readonly onConfirm: (row: AuthorisationView) => void
}) {
  return (
    <TableRow>
      <TableCell label={m.matrix_col_person()} header>
        <span className="flex flex-col">
          <Link
            to="/s/$schoolSlug/laerere/$memberId"
            params={{ schoolSlug, memberId: row.memberId }}
            hash="klassegodkjenninger"
            className="font-semibold"
          >
            {row.name}
          </Link>
          <span className="text-sm text-text-muted">{roleWord(row.role)}</span>
        </span>
      </TableCell>
      {columns.map((c) => {
        const cell = row.cells.find((x) => x.classCode === c.code)
        return (
          <TableCell
            key={c.code}
            label={columnName(c)}
            stack={
              cell !== undefined && (!readOnly || cell.noRight !== undefined)
            }
          >
            {cell ? (
              <Cell
                cell={cell}
                name={row.name}
                classLabel={c.label}
                readOnly={readOnly}
                onConfirm={onConfirm}
              />
            ) : (
              <span className="text-text-muted">{m.matrix_cell_none()}</span>
            )}
          </TableCell>
        )
      })}
      <TableCell label={m.matrix_col_period()}>
        {row.periodEndsOn && row.periodEndsOn < today ? (
          <Badge tone="danger">
            {m.matrix_period_expired({ date: day(row.periodEndsOn) })}
          </Badge>
        ) : row.periodEndsOn ? (
          day(row.periodEndsOn)
        ) : (
          m.matrix_period_none()
        )}
      </TableCell>
    </TableRow>
  )
}

function Cell({
  cell,
  name,
  classLabel,
  readOnly,
  onConfirm,
}: {
  readonly cell: MatrixCellView
  readonly name: string
  readonly classLabel: string
  readonly readOnly: boolean
  readonly onConfirm: (row: AuthorisationView) => void
}) {
  const word = matrixCellWord(cell)
  return (
    <span className="flex flex-col items-start gap-2">
      <Badge tone={word.tone}>{word.text}</Badge>
      {cell.noRight ? (
        <span className="flex flex-col items-start gap-1">
          <Badge tone="danger">{m.matrix_no_right()}</Badge>
          <Disclosure summary={m.readiness_why()}>
            <span className="flex flex-col gap-1">
              <span>{ruleWords[cell.noRight]()}</span>
              <span>{m.matrix_our_reading()}</span>
            </span>
          </Disclosure>
        </span>
      ) : null}
      {readOnly ? null : (
        // A class to confirm, or one running out, asks for it; a valid one keeps it quiet.
        <Button
          variant={cell.state === 'valid' ? 'ghost' : 'secondary'}
          className={cell.state === 'valid' ? '-ms-4' : undefined}
          onClick={() => onConfirm(cell.row)}
        >
          {cell.state === 'waiting' ? m.matrix_confirm() : m.matrix_reconfirm()}
          {/* The name keeps the visible words first (axe's label-content-name-mismatch). */}
          <VisuallyHidden>
            {` ${m.matrix_confirm_for({ klasse: classLabel, name })}`}
          </VisuallyHidden>
        </Button>
      )}
    </span>
  )
}
