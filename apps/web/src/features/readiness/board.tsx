import type {
  ClassGapKind,
  PersonGapKind,
  SchoolGapKind,
} from '@gront-lys/core/readiness'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Disclosure } from '@gront-lys/ui/disclosure'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { SectionLabel } from '@gront-lys/ui/panel'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { roleWord } from '#/features/people/words'
import { TeaDialog } from '#/features/school-info/class-dialogs'
import { ConfirmDialog } from '#/features/teachers/authorisation-section'
import { day } from '#/features/teachers/words'
import type {
  ClassRowView,
  ReadinessFixView,
  ReadinessGapView,
  ReadinessView,
} from './actions'
import { gapText, ruleWords, statusWord } from './words'

type Gap = ReadinessGapView<ClassGapKind | PersonGapKind | SchoolGapKind>
type Dialog = Extract<ReadinessFixView, { kind: 'confirm' | 'tea' }>

// /s/<slug>/laerere/klasser (spec 0022): the school's own row when it has a gap (the change
// notice, spec 0038), every offered class with its cover, TEA and status, then the people with
// gaps. A fix that is a dialog opens here; on save the board reloads (AC-7).
export function ReadinessBoard({
  schoolSlug,
  view,
}: {
  readonly schoolSlug: string
  readonly view: ReadinessView
}) {
  // A new key per open, so a dialog always starts from the row as loaded.
  const [open, setOpen] = useState<
    { readonly fix: Dialog; readonly key: number } | undefined
  >()
  const start = (fix: Dialog) =>
    setOpen((o) => ({ fix, key: (o?.key ?? 0) + 1 }))
  const close = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined)
  }
  const gapProps = { schoolSlug, readOnly: view.readOnly, onOpen: start }
  return (
    <div className="flex flex-col gap-6">
      <p className="text-text-muted">{m.readiness_scope_note()}</p>
      {view.readOnly ? (
        <InlineStatus tone="info">{m.readiness_read_only()}</InlineStatus>
      ) : null}
      {view.school.gaps.length > 0 ? (
        <section
          aria-labelledby="readiness-school"
          className="flex flex-col gap-3"
        >
          <SectionLabel id="readiness-school" stacked>
            {m.readiness_school_heading()}
          </SectionLabel>
          <div className="-mx-gutter flex flex-col gap-3 border-y border-border bg-surface px-gutter py-4">
            <span>
              <Badge
                tone={view.school.tone === 'danger' ? 'danger' : 'warning'}
              >
                {statusWord(view.school.tone)}
              </Badge>
            </span>
            <GapList gaps={view.school.gaps} {...gapProps} />
          </div>
        </section>
      ) : null}
      <section
        aria-labelledby="readiness-classes"
        className="flex flex-col gap-3"
      >
        <SectionLabel id="readiness-classes" stacked>
          {m.readiness_classes_heading()}
        </SectionLabel>
        {view.classes.length === 0 ? (
          <EmptyState
            heading={m.readiness_no_classes_heading()}
            text={m.readiness_no_classes()}
            headingLevel={3}
            action={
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
            }
          />
        ) : (
          <Table caption={m.readiness_classes_caption()}>
            <TableHead>
              <tr>
                <TableHeaderCell>{m.readiness_col_class()}</TableHeaderCell>
                <TableHeaderCell>{m.readiness_col_cover()}</TableHeaderCell>
                <TableHeaderCell>{m.readiness_col_tea()}</TableHeaderCell>
                <TableHeaderCell>{m.readiness_col_teachers()}</TableHeaderCell>
                <TableHeaderCell>{m.readiness_col_status()}</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {view.classes.map((row) => (
                <ClassRow key={row.code} row={row} {...gapProps} />
              ))}
            </TableBody>
          </Table>
        )}
      </section>
      <section
        aria-labelledby="readiness-people"
        className="flex flex-col gap-3"
      >
        <SectionLabel id="readiness-people" stacked>
          {m.readiness_people_heading()}
        </SectionLabel>
        {view.people.length === 0 ? (
          <p>{m.readiness_people_none()}</p>
        ) : (
          <ul className="-mx-gutter divide-y divide-border border-y border-border bg-surface">
            {view.people.map((person) => (
              <li key={person.memberId}>
                <div className="flex flex-col gap-3 px-gutter py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">
                      <Link
                        to="/s/$schoolSlug/laerere/$memberId"
                        params={{ schoolSlug, memberId: person.memberId }}
                      >
                        {person.name}
                      </Link>
                    </h3>
                    <Badge
                      tone={person.tone === 'danger' ? 'danger' : 'warning'}
                    >
                      {statusWord(person.tone)}
                    </Badge>
                  </div>
                  {person.role ? (
                    <p className="text-text-muted">{roleWord(person.role)}</p>
                  ) : null}
                  <GapList gaps={person.gaps} {...gapProps} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {open?.fix.kind === 'confirm' ? (
        <ConfirmDialog
          key={open.key}
          schoolSlug={schoolSlug}
          row={open.fix.row}
          today={view.today}
          onOpenChange={close}
        />
      ) : null}
      {open?.fix.kind === 'tea' ? (
        <TeaDialog
          key={open.key}
          schoolSlug={schoolSlug}
          today={view.today}
          open
          onOpenChange={close}
          row={open.fix.row}
          keepDraft={false}
        />
      ) : null}
    </div>
  )
}

type GapProps = {
  readonly schoolSlug: string
  readonly readOnly: boolean
  readonly onOpen: (fix: Dialog) => void
}

function ClassRow({
  row,
  ...gapProps
}: GapProps & { readonly row: ClassRowView }) {
  return (
    <TableRow>
      <TableCell label={m.readiness_col_class()} header>
        {row.label}
      </TableCell>
      <TableCell label={m.readiness_col_cover()}>{coverText(row)}</TableCell>
      <TableCell label={m.readiness_col_tea()}>
        {row.teaConfirmedOn
          ? m.readiness_tea_confirmed({ date: day(row.teaConfirmedOn) })
          : m.readiness_tea_missing()}
      </TableCell>
      <TableCell label={m.readiness_col_teachers()}>
        {row.teacherCount}
      </TableCell>
      <TableCell label={m.readiness_col_status()}>
        <div className="flex flex-col items-start gap-2">
          <Badge
            tone={
              row.tone === 'ok'
                ? 'ok'
                : row.tone === 'danger'
                  ? 'danger'
                  : 'warning'
            }
          >
            {statusWord(row.tone)}
          </Badge>
          <GapList gaps={row.gaps} {...gapProps} />
        </div>
      </TableCell>
    </TableRow>
  )
}

function coverText(row: ClassRowView): string {
  switch (row.cover.by) {
    case 'leader':
      return row.cover.name
    case 'deputy':
      return m.readiness_cover_deputy({ name: row.cover.name })
    case 'not_required':
      return m.readiness_cover_not_required()
    case 'none':
      return m.readiness_cover_none()
  }
}

function GapList({
  gaps,
  ...props
}: GapProps & { readonly gaps: readonly Gap[] }) {
  if (gaps.length === 0) return null
  return (
    <ul className="flex flex-col gap-3">
      {gaps.map((gap) => (
        <li key={`${gap.kind}-${gap.classLabel ?? ''}-${gap.date ?? ''}`}>
          <GapLine gap={gap} {...props} />
        </li>
      ))}
    </ul>
  )
}

// One gap: its words, the fix, and "Hvorfor?" with the rule (AC-8).
function GapLine({
  gap,
  schoolSlug,
  readOnly,
  onOpen,
}: GapProps & { readonly gap: Gap }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <p>
        <span className="sr-only">{statusWord(gap.tone)}: </span>
        {gapText(gap)}
      </p>
      {gap.fix ? (
        <Fix
          fix={gap.fix}
          schoolSlug={schoolSlug}
          readOnly={readOnly}
          onOpen={onOpen}
        />
      ) : null}
      <Disclosure summary={m.readiness_why()}>
        <p>{ruleWords[gap.rule]()}</p>
      </Disclosure>
    </div>
  )
}

function Fix({
  fix,
  schoolSlug,
  readOnly,
  onOpen,
}: GapProps & {
  readonly fix: ReadinessFixView
}) {
  switch (fix.kind) {
    case 'confirm':
      return readOnly ? null : (
        <Button variant="secondary" onClick={() => onOpen(fix)}>
          {m.readiness_fix_confirm({ klasse: fix.row.classLabel })}
        </Button>
      )
    case 'tea':
      return readOnly ? null : (
        <Button variant="secondary" onClick={() => onOpen(fix)}>
          {m.readiness_fix_tea()}
        </Button>
      )
    case 'card':
      return (
        <Link
          to="/s/$schoolSlug/laerere/$memberId"
          params={{ schoolSlug, memberId: fix.memberId }}
          hash={fix.section}
        >
          {m.readiness_fix_card({ name: fix.name })}
        </Link>
      )
    case 'people':
      return (
        <Link to="/s/$schoolSlug/personer" params={{ schoolSlug }}>
          {m.readiness_fix_people()}
        </Link>
      )
    case 'teachers':
      return (
        <Link to="/s/$schoolSlug/laerere" params={{ schoolSlug }} search={{}}>
          {m.readiness_fix_teachers()}
        </Link>
      )
    case 'change_notice':
      return (
        <Link to="/s/$schoolSlug/skole/endringsmelding" params={{ schoolSlug }}>
          {m.readiness_fix_change_notice()}
        </Link>
      )
    case 'plan':
      return readOnly ? null : (
        <Link
          to="/s/$schoolSlug/arsplan"
          params={{ schoolSlug }}
          search={{ ny: fix.memberId }}
        >
          {m.readiness_fix_plan({ name: fix.name })}
        </Link>
      )
  }
}
