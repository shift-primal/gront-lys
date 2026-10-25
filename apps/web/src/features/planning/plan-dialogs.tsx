import {
  type ClosePlanFieldsInput,
  type CreatePlanFieldsInput,
  closePlanFields,
  createPlanFields,
  type ExecutionFieldsInput,
  executionFieldsFor,
  executionMethods,
  fieldsFromPeriod,
  needsGapReason,
  type PeriodChoice,
  type PlanLineFieldsInput,
  type PlanLockFieldsInput,
  type PlanMethodFieldsInput,
  periodChoices,
  periodDates,
  planLineFieldsChecked,
  planLineKinds,
  planLockFields,
  planMethodFields,
  planPurposes,
  planText,
  planTextMax,
  reasonFields,
  reopenPlanFields,
  withdrawPlanExecutionFields,
} from '@gront-lys/core/planning'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { type AnyFormApi, useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { z } from 'zod'
import { stepUpCancelled, useStepUp } from '#/features/account/step-up'
import { draftKeys } from '#/features/drafts/keys'
import { type DraftState, useDraft } from '#/features/drafts/use-draft'
import type {
  PlanExecutionView,
  PlanLineView,
  PlanPageView,
  PlanSuggestionView,
} from './actions'
import {
  addPlanExecution,
  addPlanLine,
  changePlanLine,
  closePlan,
  createPlan,
  movePlanLock,
  planSuggestions,
  redactPlanEvent,
  removePlanLine,
  reopenPlan,
  savePlanMethod,
  withdrawPlanExecution,
} from './server'
import {
  day,
  kindWords,
  methodWords,
  monthName,
  periodChoiceWords,
  periodText,
  planFieldError,
  purposeWords,
  refusalText,
} from './words'

// The plan page's dialogs (spec 0025): "Lag årsplan for <år>" with its suggestions (AC-1, AC-2),
// "Legg til linje" and "Endre linje" (AC-3, AC-4, AC-6), "Fjern linje" (AC-6), "Endre låsedato"
// and the method text (AC-4), "Registrer gjennomført" (AC-7), "Trekk tilbake" (AC-8), "Fjern
// innhold" (AC-5), and "Avslutt året" and "Åpne året igjen" (AC-16). Each
// write that adds makes its id when it opens, so a double submit finds the first write (AC-18),
// and each edit carries the version it was read at. The browser checks what core checks again.

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

// Every free text field carries spec 0018 AC-12's hint, after its own when it has one.
const withHealthHint = (hint?: string) =>
  hint ? `${hint} ${m.case_hint_health()}` : m.case_hint_health()

type PlanDraftBase = { readonly id?: string; readonly version?: number }

// A dialog's draft (spec 0040, AC-4): kept under the year, the dialog and its row, so the page can
// open the same dialog again after a reload. It keeps the id the dialog made when it opened and the
// version it was read at; after a stale answer the next press saves against the newest.
function usePlanDraft(
  form: AnyFormApi,
  {
    formKey,
    base,
    enabled,
    id,
  }: {
    readonly formKey: string
    readonly base: PlanDraftBase
    readonly enabled?: boolean
    readonly id?: { current: string }
  },
): DraftState<PlanDraftBase> {
  return useDraft<PlanDraftBase>({
    formKey,
    form,
    base,
    enabled,
    onRestore: (at) => {
      if (id && typeof at.id === 'string') id.current = at.id
    },
  })
}

function Restored({ draft }: { readonly draft: DraftState<unknown> }) {
  return (
    <InlineStatus tone="info">
      {draft.restored ? m.draft_restored() : undefined}
    </InlineStatus>
  )
}

// Runs one write; on success the page reloads, the dialog closes and a toast says what was saved.
// A refusal stays in the dialog. While the write runs the dialog cannot be closed, so its answer
// always lands somewhere (issue 167).
function useSubmit(
  year: number,
  onOpenChange: (open: boolean) => void,
  saved: () => string,
  // A brought back draft moves past its old version once the page has the newer one.
  onStale?: () => void,
) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  const busy = useRef(false)
  async function run(send: () => Promise<Answer>) {
    setFailure(undefined)
    busy.current = true
    try {
      const answer = await send().catch(() => undefined)
      if (!answer) {
        setFailure(m.admin_failed())
        return
      }
      if (!answer.ok) {
        setFailure(refusalText(answer.error, year))
        // The new values load behind the dialog, for when it is opened again.
        if (
          answer.error === 'stale' ||
          answer.error === 'gap_reason_required'
        ) {
          if (answer.error === 'stale') onStale?.()
          void router.invalidate()
        }
        return
      }
      await router.invalidate()
      busy.current = false
      onOpenChange(false)
      toast({ title: saved() })
    } finally {
      busy.current = false
    }
  }
  const guard = (open: boolean) => {
    if (!open && busy.current) return
    onOpenChange(open)
  }
  return { failure, run, guard }
}

// After the lock date a plan change asks "Hvorfor endres planen?" (AC-4): required then.
function withReason<T extends z.ZodType<{ readonly reason?: string }>>(
  schema: T,
  locked: boolean,
) {
  return locked
    ? schema.superRefine((value, ctx) => {
        if (!value.reason) {
          ctx.addIssue({
            code: 'custom',
            path: ['reason'],
            message: 'required',
          })
        }
      })
    : schema
}

function ReasonField({
  name,
  value,
  error,
  onBlur,
  onChange,
}: {
  readonly name: string
  readonly value: string
  readonly error: string | undefined
  readonly onBlur: () => void
  readonly onChange: (value: string) => void
}) {
  return (
    <Field
      label={m.plan_field_reason()}
      hint={withHealthHint(m.plan_hint_reason())}
      required
      error={error}
    >
      <Textarea
        name={name}
        rows={3}
        value={value}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  )
}

function Actions({
  submitting,
  save,
  onCancel,
}: {
  readonly submitting: boolean
  readonly save: string
  readonly onCancel: () => void
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button type="submit" disabled={submitting}>
        {save}
      </Button>
      <Button variant="secondary" disabled={submitting} onClick={onCancel}>
        {m.plan_cancel()}
      </Button>
    </div>
  )
}

function DialogForm({
  onSubmit,
  children,
}: {
  readonly onSubmit: () => void
  readonly children: ReactNode
}) {
  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      {children}
    </form>
  )
}

type Suggestions =
  | { readonly state: 'loading' }
  | { readonly state: 'failed' }
  | { readonly state: 'ready'; readonly lines: readonly PlanSuggestionView[] }

// "Forslag til linjer" (AC-2): every suggestion ticked; unticking one leaves it out.
function SuggestionList({
  suggestions,
  unticked,
  onToggle,
}: {
  readonly suggestions: Suggestions
  readonly unticked: ReadonlySet<string>
  readonly onToggle: (key: string, keep: boolean) => void
}) {
  const hintId = useId()
  if (suggestions.state === 'loading') {
    return (
      <p className="text-sm text-text-muted" role="status">
        {m.plan_suggest_loading()}
      </p>
    )
  }
  if (suggestions.state === 'failed') {
    return <InlineStatus tone="warning">{m.plan_suggest_failed()}</InlineStatus>
  }
  if (suggestions.lines.length === 0) {
    return <p className="text-sm text-text-muted">{m.plan_suggest_none()}</p>
  }
  return (
    <fieldset aria-describedby={hintId} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 font-medium">{m.plan_suggest_heading()}</legend>
      <p id={hintId} className="text-sm text-text-muted">
        {m.plan_suggest_hint()}
      </p>
      {suggestions.lines.map((line) => {
        const label = m.plan_suggest_line({
          name: line.name,
          topic: line.topic,
          period: periodText(line.period),
        })
        return (
          <Field
            key={line.key}
            label={
              line.fromLastYear
                ? `${label} (${m.plan_suggest_source_last_year()})`
                : label
            }
            layout="inline"
          >
            <Checkbox
              name={`keep-${line.key}`}
              checked={!unticked.has(line.key)}
              onChange={(e) => onToggle(line.key, e.target.checked)}
            />
          </Field>
        )
      })}
    </fieldset>
  )
}

// "Se et eksempel" under the method text (spec 0033, AC-9): a folded example from the faglig
// leder agent's reading of Statens vegvesen's guidance, and "Bruk eksempelet" while the field is
// empty. Nothing is copied unless asked.
function MethodExample({
  empty,
  onUse,
}: {
  readonly empty: boolean
  readonly onUse: () => void
}) {
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">
        {m.plan_method_example_toggle()}
      </summary>
      <p className="whitespace-pre-line text-text-muted">
        {m.plan_method_example()}
      </p>
      {empty ? (
        <Button variant="ghost" className="-ms-4" onClick={onUse}>
          {m.plan_method_example_use()}
        </Button>
      ) : null}
    </details>
  )
}

// "Lag årsplan for <år>" (AC-1, AC-2): the lock date, from the later of 15 January and a month
// from today, the optional method text, and the suggested lines, all kept unless unticked.
export function CreatePlanDialog({
  schoolSlug,
  year,
  lockOn,
  fromMonth,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly lockOn: string
  // The first month a plan made now plans (spec 0033, AC-5); none for a whole year.
  readonly fromMonth: number | undefined
  readonly onOpenChange: (open: boolean) => void
  // Runs once the dialog has closed and focus has returned.
  readonly onClosed?: () => void
}) {
  const id = useRef(crypto.randomUUID())
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_plan,
    () => draft.againstNewest(),
  )
  const [suggestions, setSuggestions] = useState<Suggestions>({
    state: 'loading',
  })
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    let live = true
    planSuggestions({ data: { slug: schoolSlug, year } })
      .then((answer) => {
        if (!live) return
        setSuggestions(
          answer.ok
            ? { state: 'ready', lines: answer.value }
            : { state: 'failed' },
        )
      })
      .catch(() => {
        if (live) setSuggestions({ state: 'failed' })
      })
    return () => {
      live = false
    }
  }, [schoolSlug, year])
  const keep =
    suggestions.state === 'ready'
      ? suggestions.lines.map((l) => l.key).filter((k) => !unticked.has(k))
      : []
  const defaultValues: CreatePlanFieldsInput = { lockOn, method: '' }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: createPlanFields },
    onSubmit: ({ value }) =>
      run(() =>
        createPlan({
          data: { ...value, slug: schoolSlug, id: id.current, year, keep },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'create', 'new'),
    base: { id: id.current },
    id,
  })
  return (
    <Dialog
      open
      onOpenChange={guard}
      onClosed={onClosed}
      title={m.plan_create({ year })}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <p className="text-sm">
          {fromMonth === undefined
            ? m.plan_create_whole_year({ year })
            : m.plan_create_rest_of_year({
                year,
                month: monthName(fromMonth),
              })}
        </p>
        <form.Field name="lockOn">
          {(field) => (
            <Field
              label={m.plan_field_lock_on()}
              hint={m.plan_hint_lock_on()}
              required
              error={planFieldError(field.state.meta.errors, year)}
            >
              <Input
                type="date"
                name={field.name}
                min={`${year}-01-01`}
                max={`${year}-12-31`}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="method">
          {(field) => (
            <Field
              label={m.plan_field_method()}
              hint={withHealthHint(m.plan_hint_method())}
              error={planFieldError(field.state.meta.errors, year)}
            >
              <Textarea
                name={field.name}
                rows={5}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="method">
          {(field) => (
            <MethodExample
              empty={String(field.state.value ?? '').trim() === ''}
              onUse={() => field.handleChange(m.plan_method_example())}
            />
          )}
        </form.Field>
        <SuggestionList
          suggestions={suggestions}
          unticked={unticked}
          onToggle={(key, keepIt) =>
            setUnticked((current) => {
              const next = new Set(current)
              if (keepIt) next.delete(key)
              else next.add(key)
              return next
            })
          }
        />
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting || suggestions.state === 'loading'}
              save={m.plan_create_save()}
              onCancel={() => guard(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

const months = Array.from({ length: 12 }, (_, i) => i + 1)

function MonthSelect({
  name,
  value,
  onBlur,
  onChange,
}: {
  readonly name: string
  readonly value: string
  readonly onBlur: () => void
  readonly onChange: (value: string) => void
}) {
  return (
    <Select
      name={name}
      value={value}
      onBlur={onBlur}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{m.plan_choose()}</option>
      {months.map((month) => (
        <option key={month} value={String(month)}>
          {monthName(month)}
        </option>
      ))}
    </Select>
  )
}

// The form's values for a line as saved, to start "Endre linje" from.
function lineValues(line: PlanLineView): PlanLineFieldsInput {
  const when = fieldsFromPeriod(line.period)
  return {
    memberId: line.memberId,
    kind: line.kind,
    classCode: line.classCode ?? '',
    topic: line.topic,
    when: when.when,
    fromMonth: String(when.fromMonth),
    toMonth: when.toMonth === undefined ? '' : String(when.toMonth),
    purpose: line.purpose,
    comment: line.comment ?? '',
    reason: '',
  }
}

// "Legg til linje" (AC-3): the teacher (prefilled from "Uten linje"), what, class, topic, when,
// purpose and a comment. With `line` it is "Endre linje" (AC-6): every field but the teacher,
// which never changes. After the lock date both also ask "Hvorfor endres planen?" (AC-4).
export function LineDialog({
  schoolSlug,
  view,
  planId,
  locked,
  memberId,
  line,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly planId: string
  readonly locked: boolean
  readonly memberId: string | undefined
  readonly line?: PlanLineView
  readonly onOpenChange: (open: boolean) => void
  // Runs once the dialog has closed and focus has returned.
  readonly onClosed?: () => void
}) {
  const id = useRef(crypto.randomUUID())
  const { year } = view
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    line ? m.plan_saved_change : m.plan_saved_line,
    () => draft.againstNewest(),
  )
  // The month a new line starts in: this month in this year's plan, else January.
  const thisMonth =
    view.today.slice(0, 4) === String(year)
      ? String(Number(view.today.slice(5, 7)))
      : '1'
  const defaultValues: PlanLineFieldsInput = line
    ? lineValues(line)
    : {
        memberId: memberId ?? '',
        kind: '',
        classCode: '',
        topic: '',
        when: 'month',
        fromMonth: thisMonth,
        toMonth: '',
        purpose: '',
        comment: '',
        reason: '',
      }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: withReason(planLineFieldsChecked, locked) },
    onSubmit: ({ value }) => {
      const reason = locked ? value.reason : ''
      return run(() =>
        line
          ? changePlanLine({
              data: {
                kind: value.kind,
                classCode: value.classCode,
                topic: value.topic,
                when: value.when,
                fromMonth: value.fromMonth,
                toMonth: value.toMonth,
                purpose: value.purpose,
                comment: value.comment,
                reason,
                slug: schoolSlug,
                lineId: line.id,
                expectedVersion: draft.base().version ?? line.version,
              },
            })
          : addPlanLine({
              data: {
                ...value,
                reason,
                slug: schoolSlug,
                id: id.current,
                planId,
              },
            }),
      )
    },
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(
      year,
      line ? 'change' : 'line',
      line?.id ?? memberId ?? 'none',
    ),
    base: { id: id.current, version: line?.version },
    id,
  })
  const when = useStore(form.store, (s) => s.values.when)
  const error = (errors: readonly unknown[]) => planFieldError(errors, year)
  // A class no longer offered stays choosable on the line that has it.
  const classes =
    line?.classCode && !view.classes.some((c) => c.code === line.classCode)
      ? [
          ...view.classes,
          { code: line.classCode, label: line.classLabel ?? line.classCode },
        ]
      : view.classes
  const teacher = line ? view.names[line.memberId] : undefined
  return (
    <Dialog
      open
      onOpenChange={guard}
      onClosed={onClosed}
      title={line ? m.plan_change_line() : m.plan_add_line()}
      description={
        line ? m.plan_change_teacher({ name: teacher ?? '' }) : undefined
      }
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        {line ? null : (
          <form.Field name="memberId">
            {(field) => (
              <Field
                label={m.plan_field_teacher()}
                required
                error={error(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.plan_choose()}</option>
                  {view.members.map((p) => (
                    <option key={p.memberId} value={p.memberId}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
        )}
        <form.Field name="kind">
          {(field) => (
            <Field
              label={m.plan_field_kind()}
              required
              error={error(field.state.meta.errors)}
            >
              <Select
                name={field.name}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              >
                <option value="">{m.plan_choose()}</option>
                {planLineKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {kindWords[kind]()}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        <form.Field name="classCode">
          {(field) => (
            <Field
              label={m.plan_field_class()}
              error={error(field.state.meta.errors)}
            >
              <Select
                name={field.name}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              >
                <option value="">{m.plan_class_none()}</option>
                {classes.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        <form.Field name="topic">
          {(field) => (
            <Field
              label={m.plan_field_topic()}
              hint={withHealthHint(m.plan_hint_topic())}
              required
              error={error(field.state.meta.errors)}
            >
              <Input
                name={field.name}
                value={String(field.state.value ?? '')}
                maxLength={planTextMax.topic}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="when">
          {(field) => (
            <Field
              label={m.plan_field_when()}
              required
              error={error(field.state.meta.errors)}
            >
              <Select
                name={field.name}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  const next = e.target.value as PeriodChoice
                  field.handleChange(next)
                  // A half year names its own months.
                  if (next === 'first_half')
                    form.setFieldValue('fromMonth', '1')
                  if (next === 'second_half') {
                    form.setFieldValue('fromMonth', '7')
                  }
                }}
              >
                {periodChoices.map((choice) => (
                  <option key={choice} value={choice}>
                    {periodChoiceWords[choice]()}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        {when === 'month' || when === 'months' ? (
          <div className="grid gap-6 sm:grid-cols-2">
            <form.Field name="fromMonth">
              {(field) => (
                <Field
                  label={
                    when === 'month'
                      ? m.plan_field_month()
                      : m.plan_field_from_month()
                  }
                  required
                  error={error(field.state.meta.errors)}
                >
                  <MonthSelect
                    name={field.name}
                    value={String(field.state.value ?? '')}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                  />
                </Field>
              )}
            </form.Field>
            {when === 'months' ? (
              <form.Field name="toMonth">
                {(field) => (
                  <Field
                    label={m.plan_field_to_month()}
                    required
                    error={error(field.state.meta.errors)}
                  >
                    <MonthSelect
                      name={field.name}
                      value={String(field.state.value ?? '')}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                    />
                  </Field>
                )}
              </form.Field>
            ) : null}
          </div>
        ) : null}
        <form.Field name="purpose">
          {(field) => (
            <Field
              label={m.plan_field_purpose()}
              required
              error={error(field.state.meta.errors)}
            >
              <Select
                name={field.name}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              >
                <option value="">{m.plan_choose()}</option>
                {planPurposes.map((purpose) => (
                  <option key={purpose} value={purpose}>
                    {purposeWords[purpose]()}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        <form.Field name="comment">
          {(field) => (
            <Field
              label={m.plan_field_comment()}
              hint={withHealthHint()}
              error={error(field.state.meta.errors)}
            >
              <Textarea
                name={field.name}
                rows={3}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        {locked ? (
          <form.Field name="reason">
            {(field) => (
              <ReasonField
                name={field.name}
                value={String(field.state.value ?? '')}
                error={error(field.state.meta.errors)}
                onBlur={field.handleBlur}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
        ) : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting}
              save={line ? m.plan_change_save() : m.plan_add_line()}
              onCancel={() => guard(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// "Fjern linje" (AC-6): the line moves to "Fjernede linjer" for good; after the lock date with a
// reason (AC-4).
export function RemoveLineDialog({
  schoolSlug,
  year,
  locked,
  line,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly locked: boolean
  readonly line: PlanLineView
  readonly onOpenChange: (open: boolean) => void
  readonly onClosed?: () => void
}) {
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_remove,
    () => draft.againstNewest(),
  )
  const defaultValues: z.input<typeof reasonFields> = { reason: '' }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: withReason(reasonFields, locked) },
    onSubmit: ({ value }) =>
      run(() =>
        removePlanLine({
          data: {
            reason: locked ? value.reason : '',
            slug: schoolSlug,
            lineId: line.id,
            expectedVersion: draft.base().version ?? line.version,
          },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'remove', line.id),
    base: { version: line.version },
  })
  const error = (errors: readonly unknown[]) => planFieldError(errors, year)
  return (
    <Dialog
      open
      onOpenChange={guard}
      onClosed={onClosed}
      title={m.plan_remove_title()}
      description={`${line.topic}. ${m.plan_remove_warning()}`}
      holdsUnsavedInput={locked}
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        {locked ? (
          <form.Field name="reason">
            {(field) => (
              <ReasonField
                name={field.name}
                value={String(field.state.value ?? '')}
                error={error(field.state.meta.errors)}
                onBlur={field.handleBlur}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
        ) : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="danger" disabled={submitting}>
                {m.plan_remove_save()}
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => guard(false)}
              >
                {m.plan_cancel()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// "Trekk tilbake" (AC-8): the execution stays on the line, struck through with the reason, and no
// longer counts. Always with a reason, against the version it was read at.
export function WithdrawExecutionDialog({
  schoolSlug,
  year,
  execution,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly execution: PlanExecutionView
  readonly onOpenChange: (open: boolean) => void
  readonly onClosed?: () => void
}) {
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_withdraw,
    () => draft.againstNewest(),
  )
  const defaultValues: z.input<typeof withdrawPlanExecutionFields> = {
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: withdrawPlanExecutionFields },
    onSubmit: ({ value }) =>
      run(() =>
        withdrawPlanExecution({
          data: {
            reason: value.reason,
            slug: schoolSlug,
            executionId: execution.id,
            expectedVersion: draft.base().version ?? execution.version,
          },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'withdraw', execution.id),
    base: { version: execution.version },
  })
  const dirty = useStore(form.store, (s) => s.values.reason.trim() !== '')
  return (
    <Dialog
      open
      onOpenChange={guard}
      onClosed={onClosed}
      title={m.plan_withdraw_title()}
      description={`${day(execution.doneOn)}, ${methodWords[execution.method]()}. ${m.plan_withdraw_warning()}`}
      holdsUnsavedInput={dirty}
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="reason">
          {(field) => (
            <Field
              label={m.plan_field_withdraw_reason()}
              hint={withHealthHint()}
              required
              error={planFieldError(field.state.meta.errors, year)}
            >
              <Textarea
                name={field.name}
                rows={3}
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
              <Button type="submit" variant="danger" disabled={submitting}>
                {m.plan_withdraw_save()}
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => guard(false)}
              >
                {m.plan_cancel()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

type PlanHead = NonNullable<PlanPageView['plan']>

// "Endre låsedato" (AC-4): offered only before the lock date has passed.
export function LockDialog({
  schoolSlug,
  year,
  today,
  plan,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly today: string
  readonly plan: PlanHead
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_lock,
    () => draft.againstNewest(),
  )
  const defaultValues: PlanLockFieldsInput = { lockOn: plan.lockOn }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: planLockFields },
    onSubmit: ({ value }) =>
      run(() =>
        movePlanLock({
          data: {
            ...planLockFields.parse(value),
            slug: schoolSlug,
            planId: plan.id,
            expectedVersion: draft.base().version ?? plan.version,
          },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'lock', 'plan'),
    base: { version: plan.version },
  })
  const first = `${year}-01-01`
  return (
    <Dialog open onOpenChange={guard} title={m.plan_lock_title()}>
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="lockOn">
          {(field) => (
            <Field
              label={m.plan_field_lock_on()}
              hint={m.plan_lock_hint()}
              required
              error={planFieldError(field.state.meta.errors, year)}
            >
              <Input
                type="date"
                name={field.name}
                min={today > first ? today : first}
                max={`${year}-12-31`}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting}
              save={m.plan_lock_save()}
              onCancel={() => guard(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// "Slik gjennomføres veiledning og kontroll" (AC-4): part of the plan, so after the lock date it
// asks why, like a line.
export function MethodDialog({
  schoolSlug,
  year,
  plan,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly plan: PlanHead
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_method,
    () => draft.againstNewest(),
  )
  const locked = plan.locked
  const defaultValues: PlanMethodFieldsInput = {
    method: plan.method ?? '',
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: withReason(planMethodFields, locked) },
    onSubmit: ({ value }) =>
      run(() =>
        savePlanMethod({
          data: {
            method: value.method,
            reason: locked ? value.reason : '',
            slug: schoolSlug,
            planId: plan.id,
            expectedVersion: draft.base().version ?? plan.version,
          },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'method', 'plan'),
    base: { version: plan.version },
  })
  const error = (errors: readonly unknown[]) => planFieldError(errors, year)
  return (
    <Dialog
      open
      onOpenChange={guard}
      title={m.plan_method_title()}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="method">
          {(field) => (
            <Field
              label={m.plan_field_method()}
              hint={withHealthHint(m.plan_hint_method())}
              required
              error={error(field.state.meta.errors)}
            >
              <Textarea
                name={field.name}
                rows={6}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="method">
          {(field) => (
            <MethodExample
              empty={String(field.state.value ?? '').trim() === ''}
              onUse={() => field.handleChange(m.plan_method_example())}
            />
          )}
        </form.Field>
        {locked ? (
          <form.Field name="reason">
            {(field) => (
              <ReasonField
                name={field.name}
                value={String(field.state.value ?? '')}
                error={error(field.state.meta.errors)}
                onBlur={field.handleBlur}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
        ) : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting}
              save={m.plan_method_save()}
              onCancel={() => guard(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// "Registrer gjennomført" (AC-7): the date (not after today), how, what was done, and the
// medansvarlig present, offered only when the line's class area has a holder, and why it was late
// for a date after the line's period (issue 236).
export function ExecutionDialog({
  schoolSlug,
  year,
  today,
  line,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly today: string
  readonly line: PlanLineView
  readonly onOpenChange: (open: boolean) => void
  // Runs once the dialog has closed and focus has returned.
  readonly onClosed?: () => void
}) {
  const id = useRef(crypto.randomUUID())
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_execution,
    () => draft.againstNewest(),
  )
  const inYear = today.slice(0, 4) === String(year)
  const defaultValues: ExecutionFieldsInput = {
    doneOn: inYear ? today : '',
    method: '',
    note: '',
    coPresentMemberId: '',
    lateReason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: executionFieldsFor(today) },
    onSubmit: ({ value }) =>
      run(() =>
        addPlanExecution({
          data: {
            ...value,
            slug: schoolSlug,
            id: id.current,
            lineId: line.id,
          },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'execution', line.id),
    base: { id: id.current },
    id,
  })
  const error = (errors: readonly unknown[]) => planFieldError(errors, year)
  // The line's last day, unless the line was added after it (a record, never late).
  const periodEnd = line.addedLate
    ? undefined
    : periodDates(year, line.period)?.end
  const last = `${year}-12-31`
  return (
    <Dialog
      open
      onOpenChange={guard}
      onClosed={onClosed}
      title={m.plan_record_title()}
      description={line.topic}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="doneOn">
          {(field) => (
            <Field
              label={m.plan_field_done_on()}
              required
              error={error(field.state.meta.errors)}
            >
              <Input
                type="date"
                name={field.name}
                min={`${year}-01-01`}
                max={today < last ? today : last}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        {/* A date after the line's period asks why (issue 236); kept as the line's reason. */}
        <form.Subscribe selector={(s) => String(s.values.doneOn ?? '')}>
          {(doneOn) =>
            periodEnd !== undefined && doneOn > periodEnd ? (
              <form.Field name="lateReason">
                {(field) => (
                  <Field
                    label={m.plan_field_late_reason()}
                    hint={withHealthHint(m.plan_hint_late_reason())}
                    error={error(field.state.meta.errors)}
                  >
                    <Textarea
                      name={field.name}
                      rows={2}
                      value={String(field.state.value ?? '')}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
            ) : null
          }
        </form.Subscribe>
        <form.Field name="method">
          {(field) => (
            <Field
              label={m.plan_field_how()}
              required
              error={error(field.state.meta.errors)}
            >
              <Select
                name={field.name}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              >
                <option value="">{m.plan_choose()}</option>
                {executionMethods.map((method) => (
                  <option key={method} value={method}>
                    {methodWords[method]()}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        <form.Field name="note">
          {(field) => (
            <Field
              label={m.plan_field_note()}
              hint={withHealthHint(m.plan_hint_note())}
              required
              error={error(field.state.meta.errors)}
            >
              <Textarea
                name={field.name}
                rows={5}
                value={String(field.state.value ?? '')}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        {line.coPresentOption ? (
          <form.Field name="coPresentMemberId">
            {(field) => (
              <Field
                label={m.plan_field_co_present()}
                error={error(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.plan_co_present_none()}</option>
                  <option value={line.coPresentOption?.memberId}>
                    {line.coPresentOption?.name}
                  </option>
                </Select>
              </Field>
            )}
          </form.Field>
        ) : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting}
              save={m.plan_record_save()}
              onCancel={() => guard(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

const redactForm = z.object({ reason: planText(planTextMax.reason) })

// "Fjern innhold" on a plan history line (AC-5): the faglig leder removes the text of one event,
// with a reason, and the same text where it still stands on the line or the plan. It cannot be
// undone, so the dialog says so, and the call steps up first on a session not confirmed in the
// last 10 minutes (spec 0014, AC-8).
export function RedactPlanDialog({
  schoolSlug,
  year,
  eventId,
  onClose,
}: {
  readonly schoolSlug: string
  readonly year: number
  // The event to redact; the dialog is open while one is set.
  readonly eventId: string | undefined
  readonly onClose: () => void
}) {
  const router = useRouter()
  const stepUp = useStepUp()
  const [failure, setFailure] = useState<string | undefined>()
  const busy = useRef(false)
  const form = useForm({
    defaultValues: { reason: '' },
    validators: { onSubmit: redactForm },
    onSubmit: async ({ value }) => {
      if (!eventId) return
      setFailure(undefined)
      busy.current = true
      try {
        const answer = await stepUp.withStepUp(() =>
          redactPlanEvent({
            data: {
              slug: schoolSlug,
              eventId,
              reason: redactForm.parse(value).reason,
            },
          }),
        )
        if (answer === stepUpCancelled) return
        if (!answer.ok) {
          setFailure(refusalText(answer.error, year))
          return
        }
        busy.current = false
        close()
        toast({ title: m.plan_redact_done() })
        await router.invalidate()
      } catch {
        setFailure(m.admin_failed())
      } finally {
        busy.current = false
      }
    },
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'redact', eventId ?? 'none'),
    base: {},
    enabled: eventId !== undefined,
  })

  // Every way out forgets the reason and any refusal, so the next line starts empty.
  function close() {
    if (busy.current) return
    form.reset()
    setFailure(undefined)
    onClose()
  }

  return (
    <form.Subscribe
      selector={(s) => [s.isSubmitting, s.values.reason.trim() !== ''] as const}
    >
      {([submitting, dirty]) => (
        <Dialog
          open={eventId !== undefined}
          onOpenChange={(next) => {
            if (!next) close()
          }}
          title={m.plan_redact_title()}
          description={m.plan_redact_warning()}
          holdsUnsavedInput={dirty}
          footer={
            <>
              <Button variant="secondary" onClick={close} disabled={submitting}>
                {m.plan_cancel()}
              </Button>
              <Button
                variant="danger"
                onClick={() => void form.handleSubmit()}
                disabled={submitting}
              >
                {submitting ? m.plan_redact_busy() : m.plan_redact()}
              </Button>
            </>
          }
        >
          <Restored draft={draft} />
          <form.Field name="reason">
            {(field) => (
              <Field
                label={m.plan_redact_reason()}
                hint={m.plan_redact_reason_hint()}
                error={planFieldError(field.state.meta.errors, year)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={3}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          {stepUp.dialog}
        </Dialog>
      )}
    </form.Subscribe>
  )
}

// "Avslutt året" (AC-16): "Hvorfor ble den ikke gjennomført?" for each line still planned or
// overdue, starting from the reason an earlier close kept; lines of a teacher who left and removed
// lines are listed with no field. Each line is a group named by its teacher, topic and period.
export function ClosePlanDialog({
  schoolSlug,
  view,
  plan,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly plan: PlanHead
  readonly onOpenChange: (open: boolean) => void
  readonly onClosed?: () => void
}) {
  const year = view.year
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_close,
    () => draft.againstNewest(),
  )
  // The lines as they were when the dialog opened: a refusal reloads the page behind it, and the
  // fields must stay on the lines they were written for. A line added since is answered with
  // `gap_reason_required`, and opening the dialog again lists it.
  const [{ open, info }] = useState(() => {
    const named = (teachers: PlanPageView['teachers']) =>
      teachers.flatMap((t) => t.lines.map((line) => ({ line, name: t.name })))
    const kept = named(view.teachers)
    return {
      open: kept.filter(({ line }) => needsGapReason(line.status)),
      info: [
        ...kept.filter(({ line }) => line.status === 'left'),
        ...named(view.removed),
      ],
    }
  })
  const defaultValues: ClosePlanFieldsInput = {
    gapReasons: open.map(({ line }) => ({
      lineId: line.id,
      reason: line.gapReason ?? '',
    })),
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: closePlanFields },
    onSubmit: ({ value }) =>
      run(() =>
        closePlan({
          data: {
            ...closePlanFields.parse(value),
            slug: schoolSlug,
            planId: plan.id,
            expectedVersion: draft.base().version ?? plan.version,
          },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'close', 'plan'),
    base: { version: plan.version },
  })
  const dirty = useStore(form.store, (s) =>
    s.values.gapReasons.some(
      (g, i) => g.reason !== defaultValues.gapReasons[i]?.reason,
    ),
  )
  const lineLabel = (line: PlanLineView, name: string) =>
    m.plan_suggest_line({
      name,
      topic: line.topic,
      period: periodText(line.period),
    })
  return (
    <Dialog
      open
      onOpenChange={guard}
      onClosed={onClosed}
      title={m.plan_close_title({ year })}
      description={m.plan_close_warning()}
      holdsUnsavedInput={dirty}
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <section className="flex flex-col gap-4">
          <h3 className="text-lg">{m.plan_close_open_heading()}</h3>
          {open.length === 0 ? (
            <p className="text-text-muted">{m.plan_close_none()}</p>
          ) : (
            <>
              <p className="text-sm text-text-muted">
                {m.plan_close_open_lead()}
              </p>
              {open.map(({ line, name }, i) => (
                <fieldset key={line.id} className="flex min-w-0 flex-col gap-2">
                  <legend className="mb-1 font-medium break-words">
                    {lineLabel(line, name)}
                  </legend>
                  <form.Field name={`gapReasons[${i}].reason`}>
                    {(field) => (
                      <Field
                        label={m.plan_field_gap_reason()}
                        hint={withHealthHint()}
                        required
                        error={planFieldError(field.state.meta.errors, year)}
                      >
                        <Textarea
                          name={field.name}
                          rows={2}
                          value={String(field.state.value ?? '')}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                        />
                      </Field>
                    )}
                  </form.Field>
                </fieldset>
              ))}
            </>
          )}
        </section>
        {info.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-lg">{m.plan_close_info_heading()}</h3>
            <p className="text-sm text-text-muted">
              {m.plan_close_info_lead()}
            </p>
            <ul className="flex flex-col gap-1 text-sm">
              {info.map(({ line, name }) => (
                <li key={line.id} className="break-words">
                  {lineLabel(line, name)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting}
              save={m.plan_close_save()}
              onCancel={() => guard(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// "Åpne året igjen" (AC-16): always with a reason, which the plan's history keeps.
export function ReopenPlanDialog({
  schoolSlug,
  year,
  plan,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly plan: PlanHead
  readonly onOpenChange: (open: boolean) => void
  readonly onClosed?: () => void
}) {
  const { failure, run, guard } = useSubmit(
    year,
    onOpenChange,
    m.plan_saved_reopen,
    () => draft.againstNewest(),
  )
  const defaultValues: z.input<typeof reopenPlanFields> = { reason: '' }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: reopenPlanFields },
    onSubmit: ({ value }) =>
      run(() =>
        reopenPlan({
          data: {
            reason: value.reason,
            slug: schoolSlug,
            planId: plan.id,
            expectedVersion: draft.base().version ?? plan.version,
          },
        }),
      ),
  })
  const draft = usePlanDraft(form, {
    formKey: draftKeys.planDialog(year, 'reopen', 'plan'),
    base: { version: plan.version },
  })
  const dirty = useStore(form.store, (s) => s.values.reason.trim() !== '')
  return (
    <Dialog
      open
      onOpenChange={guard}
      onClosed={onClosed}
      title={m.plan_reopen_title({ year })}
      description={m.plan_reopen_warning()}
      holdsUnsavedInput={dirty}
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="reason">
          {(field) => (
            <Field
              label={m.plan_field_reopen_reason()}
              hint={withHealthHint()}
              required
              error={planFieldError(field.state.meta.errors, year)}
            >
              <Textarea
                name={field.name}
                rows={3}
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
            <Actions
              submitting={submitting}
              save={m.plan_reopen_save()}
              onCancel={() => guard(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}
