import {
  type CreatePlanFieldsInput,
  createPlanFields,
  type ExecutionFieldsInput,
  executionFieldsFor,
  executionMethods,
  type PeriodChoice,
  type PlanLineFieldsInput,
  periodChoices,
  planLineFieldsChecked,
  planLineKinds,
  planPurposes,
} from '@gront-lys/core/planning'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { type ReactNode, useRef, useState } from 'react'
import type { PlanLineView, PlanPageView } from './actions'
import { addPlanExecution, addPlanLine, createPlan } from './server'
import {
  kindWords,
  methodWords,
  monthName,
  periodChoiceWords,
  planFieldError,
  purposeWords,
  refusalText,
} from './words'

// The plan page's dialogs (spec 0025): "Lag årsplan for <år>" (AC-1), "Legg til linje" (AC-3,
// AC-4) and "Registrer gjennomført" (AC-7). Each makes its id when it opens, so a double submit
// finds the first write (AC-18), and checks in the browser what core checks again on the server.

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

// Every free text field carries spec 0018 AC-12's hint, after its own when it has one.
const withHealthHint = (hint?: string) =>
  hint ? `${hint} ${m.case_hint_health()}` : m.case_hint_health()

// Runs one write and closes on success after the page reloads; a refusal stays in the dialog.
function useSubmit(year: number, onOpenChange: (open: boolean) => void) {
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
      setFailure(refusalText(answer.error, year))
      return
    }
    await router.invalidate()
    onOpenChange(false)
  }
  return { failure, run }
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
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      {children}
    </form>
  )
}

// "Lag årsplan for <år>" (AC-1): the lock date, from the later of 15 January and a month from
// today, and the optional method text.
export function CreatePlanDialog({
  schoolSlug,
  year,
  lockOn,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly lockOn: string
  readonly onOpenChange: (open: boolean) => void
  // Runs once the dialog has closed and focus has returned.
  readonly onClosed?: () => void
}) {
  const id = useRef(crypto.randomUUID())
  const { failure, run } = useSubmit(year, onOpenChange)
  const defaultValues: CreatePlanFieldsInput = { lockOn, method: '' }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: createPlanFields },
    onSubmit: ({ value }) =>
      run(() =>
        createPlan({
          data: { ...value, slug: schoolSlug, id: id.current, year },
        }),
      ),
  })
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      onClosed={onClosed}
      title={m.plan_create({ year })}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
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
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting}
              save={m.plan_create_save()}
              onCancel={() => onOpenChange(false)}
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

// "Legg til linje" (AC-3): the teacher (prefilled from "Uten linje"), what, class, topic, when,
// purpose and a comment; after the lock date also "Hvorfor endres planen?" (AC-4).
export function LineDialog({
  schoolSlug,
  view,
  planId,
  locked,
  memberId,
  onOpenChange,
  onClosed,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly planId: string
  readonly locked: boolean
  readonly memberId: string | undefined
  readonly onOpenChange: (open: boolean) => void
  // Runs once the dialog has closed and focus has returned.
  readonly onClosed?: () => void
}) {
  const id = useRef(crypto.randomUUID())
  const { year } = view
  const { failure, run } = useSubmit(year, onOpenChange)
  // The month a new line starts in: this month in this year's plan, else January.
  const thisMonth =
    view.today.slice(0, 4) === String(year)
      ? String(Number(view.today.slice(5, 7)))
      : '1'
  const defaultValues: PlanLineFieldsInput = {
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
    validators: { onSubmit: planLineFieldsChecked },
    onSubmit: ({ value }) =>
      run(() =>
        addPlanLine({
          data: {
            ...value,
            reason: locked ? value.reason : '',
            slug: schoolSlug,
            id: id.current,
            planId,
          },
        }),
      ),
  })
  const when = useStore(form.store, (s) => s.values.when)
  const error = (errors: readonly unknown[]) => planFieldError(errors, year)
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      onClosed={onClosed}
      title={m.plan_add_line()}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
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
                {view.classes.map((c) => (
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
                maxLength={200}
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
          <div className="grid gap-5 sm:grid-cols-2">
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
              <Field
                label={m.plan_field_reason()}
                hint={withHealthHint(m.plan_hint_reason())}
                required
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
        ) : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submitting={submitting}
              save={m.plan_add_line()}
              onCancel={() => onOpenChange(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// "Registrer gjennomført" (AC-7): the date (not after today), how, what was done, and the
// medansvarlig present, offered only when the line's class area has a holder.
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
  const { failure, run } = useSubmit(year, onOpenChange)
  const inYear = today.slice(0, 4) === String(year)
  const defaultValues: ExecutionFieldsInput = {
    doneOn: inYear ? today : '',
    method: '',
    note: '',
    coPresentMemberId: '',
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
  const error = (errors: readonly unknown[]) => planFieldError(errors, year)
  const last = `${year}-12-31`
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      onClosed={onClosed}
      title={m.plan_record_title()}
      description={line.topic}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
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
              onCancel={() => onOpenChange(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}
