import {
  approvalPeriodFields,
  type ContinuingEducationPart,
  cardDaySchema,
  continuingEducationFields,
  continuingEducationParts,
  earliestCardDay,
  type PeriodWarning,
  periodStart,
  periodWarnings,
  type RequirementState,
} from '@gront-lys/core/people'
import type { ContinuingEducationRecord } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Badge, type BadgeTone } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { useDraftReopen } from '#/features/drafts/use-draft-reopen'
import { EditableSection } from '#/features/shell/editable-section'
import type { ApprovalView, TeacherCardView } from './actions'
import { DateField, ReadCard, useSave } from './card-sections'
import {
  addContinuingEducation,
  removeContinuingEducation,
  saveApprovalPeriod,
} from './server'
import {
  day,
  partWord,
  refusalText,
  sectionResult,
  teacherFieldError,
} from './words'

// "Godkjenning og etterutdanning" (spec 0023, AC-1 to AC-5, AC-19, AC-20): the period the leader
// types from Statens vegvesen, its start prefilled from the end, when the health certificate is
// due, and each etterutdanning part owed with the completion that counts for this period, or why
// none is owed. Shown only to the leader and the person (AC-14).

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

type SectionProps = {
  readonly schoolSlug: string
  readonly card: TeacherCardView
}

type Open =
  | { readonly kind: 'add' }
  | { readonly kind: 'remove'; readonly row: ContinuingEducationRecord }
  | { readonly kind: 'clear' }

const periodWarningWords: Readonly<Record<PeriodWarning, () => string>> = {
  end_not_new_years_eve: m.teachers_approval_not_new_years_eve,
  start_not_new_year: m.teachers_approval_not_new_year,
  start_before_2025: m.teachers_approval_before_2025,
  unusual_length: m.teachers_approval_unusual_length,
}

// A typed date the warnings and the prefill may read: a whole, real day.
const typedDay = (value: string) =>
  cardDaySchema.safeParse(value).success ? value : undefined

export function ApprovalSection({ schoolSlug, card }: SectionProps) {
  const approval = card.approval
  const router = useRouter()
  const editable = card.editable.approval
  const [open, setOpen] = useState<Open | undefined>()
  // A new key per opening, so a dialog starts empty.
  const [key, setKey] = useState(0)
  const start = (next: Open) => {
    setKey((k) => k + 1)
    setOpen(next)
  }
  const close = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined)
  }
  // "Legg til etterutdanning" with a draft opens again after a reload (spec 0040, AC-4).
  useDraftReopen(
    `${draftKeys.teacherDialogs(card.memberId)}approval:`,
    ([row]) => {
      if (row !== 'add' || !approval) return false
      start({ kind: 'add' })
      return true
    },
    editable,
  )
  const startOf = (view: ApprovalView | undefined) => ({
    periodStartsOn: view?.period?.start ?? '',
    periodEndsOn: view?.period?.end ?? '',
  })
  const form = useForm({
    defaultValues: startOf(approval),
    validators: { onSubmit: approvalPeriodFields },
    onSubmit: async ({ value }) => {
      const sent = await saveApprovalPeriod({
        data: {
          slug: schoolSlug,
          memberId: card.memberId,
          version: draft.base(),
          periodStartsOn: value.periodStartsOn,
          periodEndsOn: value.periodEndsOn,
        },
      }).catch(() => undefined)
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const { answer, save } = useSave(form)
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const draft = useDraft<number | undefined>({
    formKey: draftKeys.teacherSection(card.memberId, 'approval'),
    form,
    base: approval?.version,
    enabled: editable && approval !== undefined,
  })
  const warnings = useStore(form.store, (s) =>
    periodWarnings(
      typedDay(s.values.periodStartsOn),
      typedDay(s.values.periodEndsOn),
    ),
  )
  if (!approval) return null
  const period = approval.period

  const read = () => (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <DescriptionList
          items={[
            {
              term: m.teachers_field_period_ends(),
              detail: period ? (
                <span className="flex flex-col gap-1">
                  {day(period.end)}
                  <span className="text-sm text-text-muted">
                    {m.teachers_approval_period({
                      from: day(period.start),
                      to: day(period.end),
                    })}
                  </span>
                </span>
              ) : (
                m.teachers_approval_none()
              ),
            },
          ]}
        />
        <p className="text-sm text-text-muted">{m.teachers_approval_note()}</p>
        {editable && period ? (
          <div>
            <Button
              variant="secondary"
              onClick={() => start({ kind: 'clear' })}
            >
              {m.teachers_approval_remove()}
            </Button>
          </div>
        ) : null}
      </div>
      <Health approval={approval} />
      <ContinuingEducation
        approval={approval}
        editable={editable}
        onAdd={() => start({ kind: 'add' })}
        onRemove={(row) => start({ kind: 'remove', row })}
      />
    </div>
  )

  return (
    <>
      {editable ? (
        <EditableSection
          id="godkjenning"
          title={m.teachers_approval_heading()}
          isDirty={dirty}
          labels={{ edit: m.teachers_edit() }}
          renderRead={read}
          renderEdit={() => (
            <div className="flex flex-col gap-4">
              <form.Field
                name="periodEndsOn"
                listeners={{
                  // AC-1: an end typed while the start is empty prefills the start, and never
                  // overwrites one the leader typed.
                  onChange: ({ value }) => {
                    const end = typedDay(value)
                    if (end && form.getFieldValue('periodStartsOn') === '') {
                      form.setFieldValue('periodStartsOn', periodStart(end))
                    }
                  },
                }}
              >
                {(field) => (
                  <DateField
                    field={field}
                    label={m.teachers_field_period_ends()}
                    required
                    today={card.today}
                  />
                )}
              </form.Field>
              <form.Field name="periodStartsOn">
                {(field) => (
                  <DateField
                    field={field}
                    label={m.teachers_field_period_starts()}
                    required
                    today={card.today}
                  />
                )}
              </form.Field>
              {warnings.map((warning) => (
                <InlineStatus key={warning} tone="warning">
                  {periodWarningWords[warning]()}
                </InlineStatus>
              ))}
              <p className="text-sm text-text-muted">
                {m.teachers_approval_note()}
              </p>
            </div>
          )}
          restored={draft.restored}
          onSave={save}
          onKeepMine={() => {
            draft.againstNewest()
            return save()
          }}
          onCancel={() => form.reset(startOf(approval))}
        />
      ) : (
        <ReadCard id="godkjenning" title={m.teachers_approval_heading()}>
          {read()}
        </ReadCard>
      )}
      {editable && open?.kind === 'add' ? (
        <AddPartDialog
          key={key}
          schoolSlug={schoolSlug}
          card={card}
          approval={approval}
          onOpenChange={close}
        />
      ) : null}
      {editable && open?.kind === 'remove' ? (
        <RemovePartDialog
          key={key}
          schoolSlug={schoolSlug}
          memberId={card.memberId}
          row={open.row}
          onOpenChange={close}
        />
      ) : null}
      {editable && open?.kind === 'clear' ? (
        <ClearPeriodDialog
          key={key}
          schoolSlug={schoolSlug}
          memberId={card.memberId}
          version={approval.version}
          onOpenChange={close}
          onRemoved={() => form.reset({ periodStartsOn: '', periodEndsOn: '' })}
        />
      ) : null}
    </>
  )
}

// AC-3: when the health certificate is due, and how to get it in on time. Nothing about the
// certificate itself is stored.
function Health({ approval }: { readonly approval: ApprovalView }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">{m.teachers_health_heading()}</h3>
      {approval.period ? (
        <p>
          {m.teachers_health_window({
            from: day(approval.period.healthWindowStart),
            to: day(approval.period.end),
          })}
        </p>
      ) : null}
      <p className="text-sm text-text-muted">
        {approval.period
          ? m.teachers_health_note_year({
              year: approval.period.end.slice(0, 4),
            })
          : m.teachers_health_note()}
      </p>
    </div>
  )
}

// A part's state as a badge beside it: the deadline while it is due, "Mangler" once the period
// has ended without it (AC-8, AC-9), "Gjelder ut perioden" for a new approval and "Satt på vent"
// while the general part is missing (AC-19, AC-20); nothing before the warning starts or once
// done.
function stateBadge(
  state: RequirementState | undefined,
  end: string | undefined,
): { readonly text: string; readonly tone: BadgeTone } | undefined {
  if (state === 'due' && end) {
    return { text: m.teachers_ce_due({ date: day(end) }), tone: 'warning' }
  }
  if (state === 'missing') {
    return { text: m.teachers_ce_missing(), tone: 'danger' }
  }
  if (state === 'covered') {
    return { text: m.teachers_ce_covered(), tone: 'ok' }
  }
  if (state === 'on_hold') {
    return { text: m.teachers_ce_on_hold(), tone: 'warning' }
  }
  return undefined
}

function ContinuingEducation({
  approval,
  editable,
  onAdd,
  onRemove,
}: {
  readonly approval: ApprovalView
  readonly editable: boolean
  readonly onAdd: () => void
  readonly onRemove: (row: ContinuingEducationRecord) => void
}) {
  const end = approval.period?.end
  const remove = (row: ContinuingEducationRecord) =>
    editable ? (
      <Button
        variant="secondary"
        aria-label={m.teachers_ce_remove_label({
          part: partWord(row.part),
          date: day(row.completedOn),
        })}
        onClick={() => onRemove(row)}
      >
        {m.teachers_ce_remove()}
      </Button>
    ) : null
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{m.teachers_ce_heading()}</h3>
        {editable ? (
          <Button variant="secondary" onClick={onAdd}>
            {m.teachers_ce_add()}
          </Button>
        ) : null}
      </div>
      {approval.period ? null : (
        <p className="text-sm text-text-muted">{m.teachers_ce_no_period()}</p>
      )}
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {approval.parts.map(({ part, row, state }) => {
          const badge = stateBadge(state, end)
          const newApproval = state === 'covered' || state === 'on_hold'
          return (
            <li
              key={part}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-medium">{partWord(part)}</p>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  {row
                    ? m.teachers_ce_done({ date: day(row.completedOn) })
                    : newApproval
                      ? m.teachers_ce_covered_note()
                      : m.teachers_ce_none()}
                  {badge ? <Badge tone={badge.tone}>{badge.text}</Badge> : null}
                </p>
              </div>
              {row ? <div className="shrink-0">{remove(row)}</div> : null}
            </li>
          )
        })}
      </ul>
      {approval.otherRows.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h4 className="font-semibold">{m.teachers_ce_other()}</h4>
          <ul className="flex flex-col divide-y divide-border border-y border-border">
            {approval.otherRows.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="font-medium">{partWord(row.part)}</p>
                  <p className="text-sm">
                    {m.teachers_ce_done({ date: day(row.completedOn) })}
                  </p>
                </div>
                <div className="shrink-0">{remove(row)}</div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-sm text-text-muted">{m.teachers_ce_note()}</p>
    </div>
  )
}

// Runs one write and closes on success after the page reloads; a refusal stays in the dialog.
function useSubmit(onOpenChange: (open: boolean) => void) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  async function run(send: () => Promise<Answer>) {
    setFailure(undefined)
    const answer = await send().catch(() => undefined)
    if (!answer) {
      setFailure(m.admin_failed())
      return
    }
    if (!answer.ok) {
      setFailure(refusalText(answer.error))
      return
    }
    await router.invalidate()
    onOpenChange(false)
  }
  return { failure, run }
}

// "Registrer fullført del" (AC-5): every part, the owed ones first, the first one still owed
// chosen; a day not after today.
function AddPartDialog({
  schoolSlug,
  card,
  approval,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly card: TeacherCardView
  readonly approval: ApprovalView
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, run } = useSubmit(onOpenChange)
  const owed = approval.parts.map((p) => p.part)
  const choices: readonly ContinuingEducationPart[] = [
    ...owed,
    ...continuingEducationParts.filter((p) => !owed.includes(p)),
  ]
  const form = useForm({
    defaultValues: {
      part:
        approval.parts.find((p) => p.row === undefined && p.state !== 'covered')
          ?.part ??
        choices[0] ??
        'general',
      completedOn: '',
    },
    validators: { onSubmit: continuingEducationFields },
    onSubmit: ({ value }) =>
      run(() =>
        addContinuingEducation({
          data: { ...value, slug: schoolSlug, memberId: card.memberId },
        }),
      ),
  })
  // Kept while it is open (spec 0040).
  const draft = useDraft({
    formKey: draftKeys.teacherDialog(card.memberId, 'approval', 'add'),
    form,
  })
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_ce_add()}
      holdsUnsavedInput
    >
      <InlineStatus tone="info">
        {draft.restored ? m.draft_restored() : undefined}
      </InlineStatus>
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="part">
          {(field) => (
            <Field label={m.teachers_field_part()} required>
              <Select
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) =>
                  field.handleChange(e.target.value as ContinuingEducationPart)
                }
              >
                {choices.map((part) => (
                  <option key={part} value={part}>
                    {partWord(part)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        <form.Field name="completedOn">
          {(field) => (
            <Field
              label={m.teachers_field_completed_on()}
              required
              error={teacherFieldError(field.name, field.state.meta.errors)}
            >
              <Input
                type="date"
                name={field.name}
                min={earliestCardDay}
                max={card.today}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={submitting}>
                {m.teachers_ce_save()}
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                {m.teachers_cancel()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
    </Dialog>
  )
}

// "Fjern" on a part row typed by mistake (AC-5), after a confirm.
function RemovePartDialog({
  schoolSlug,
  memberId,
  row,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly memberId: string
  readonly row: ContinuingEducationRecord
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, run } = useSubmit(onOpenChange)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_ce_remove_title()}
      description={m.teachers_ce_remove_body()}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {m.teachers_cancel()}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await run(() =>
                removeContinuingEducation({
                  data: { slug: schoolSlug, memberId, id: row.id },
                }),
              )
              setBusy(false)
            }}
          >
            {m.teachers_ce_remove()}
          </Button>
        </>
      }
    >
      <p className="font-medium">
        {partWord(row.part)},{' '}
        {m.teachers_ce_done({ date: day(row.completedOn) })}
      </p>
      <InlineStatus tone="danger">{failure}</InlineStatus>
    </Dialog>
  )
}

// "Fjern perioden" (AC-1), after a confirm.
function ClearPeriodDialog({
  schoolSlug,
  memberId,
  version,
  onOpenChange,
  onRemoved,
}: {
  readonly schoolSlug: string
  readonly memberId: string
  readonly version: number | undefined
  readonly onOpenChange: (open: boolean) => void
  // Called only once the dates are gone, so a cancelled confirm leaves the form as it was.
  readonly onRemoved: () => void
}) {
  const { failure, run } = useSubmit((open) => {
    if (!open) onRemoved()
    onOpenChange(open)
  })
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_approval_remove_title()}
      description={m.teachers_approval_remove_body()}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {m.teachers_cancel()}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await run(() =>
                saveApprovalPeriod({
                  data: { slug: schoolSlug, memberId, version },
                }),
              )
              setBusy(false)
            }}
          >
            {m.teachers_approval_remove()}
          </Button>
        </>
      }
    >
      <InlineStatus tone="danger">{failure}</InlineStatus>
    </Dialog>
  )
}
