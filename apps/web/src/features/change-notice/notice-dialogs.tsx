import {
  addChangeEntryForm,
  changeEntryTopics,
  dismissLineForm,
  entryDateRange,
} from '@gront-lys/core/notice'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { type ReactNode, useRef, useState } from 'react'
import { z } from 'zod'
import { fieldMessage } from '#/features/cases/form-errors'
import { draftKeys } from '#/features/drafts/keys'
import { type DraftState, useDraft } from '#/features/drafts/use-draft'
import {
  addChangeEntry,
  dismissChangeLine,
  markChangeNoticeSent,
  startChangeNotice,
} from './server'
import { refusalText, topicWords } from './words'

// The change notice's dialogs (spec 0038, AC-2, AC-8 to AC-10). Each stays open on a refusal, with
// its words beside the form, and closes once the page has reloaded.

type DialogProps = {
  readonly schoolSlug: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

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
      // The lines changed under the page: load them again, so the next try sends what it shows.
      if (answer.error === 'stale') await router.invalidate()
      return
    }
    await router.invalidate()
    onOpenChange(false)
  }
  return { failure, run }
}

// The line a dialog that came back with its draft shows (spec 0040, AC-4).
function Restored({ draft }: { readonly draft: DraftState<unknown> }) {
  return (
    <InlineStatus tone="info">
      {draft.restored ? m.draft_restored() : undefined}
    </InlineStatus>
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

function Actions({
  submit,
  submitting,
  onCancel,
}: {
  readonly submit: string
  readonly submitting: boolean
  readonly onCancel: () => void
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Button type="submit" disabled={submitting}>
        {submit}
      </Button>
      <Button variant="secondary" disabled={submitting} onClick={onCancel}>
        {m.notice_cancel()}
      </Button>
    </div>
  )
}

// AC-2: "Bekreft utgangspunkt", with the list of what is copied.
export function StartDialog({ schoolSlug, open, onOpenChange }: DialogProps) {
  const { failure, run } = useSubmit(onOpenChange)
  const form = useForm({
    defaultValues: {},
    onSubmit: () =>
      run(() => startChangeNotice({ data: { slug: schoolSlug } })),
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.notice_start_title()}
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <div className="flex flex-col gap-2">
          <p>{m.notice_start_body()}</p>
          <ul className="list-disc ps-6">
            <li>{m.notice_start_item_identity()}</li>
            <li>{m.notice_start_item_place()}</li>
            <li>{m.notice_start_item_classes()}</li>
            <li>{m.notice_start_item_leaders()}</li>
            <li>{m.notice_start_item_staff()}</li>
          </ul>
        </div>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submit={m.notice_start_confirm()}
              submitting={submitting}
              onCancel={() => onOpenChange(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// AC-8: "Skal ikke meldes", with a reason. A start line says what that means for the leave.
export function DismissDialog({
  schoolSlug,
  open,
  onOpenChange,
  lineKey,
  lineWords,
  isStart,
}: DialogProps & {
  readonly lineKey: string
  readonly lineWords: string
  readonly isStart: boolean
}) {
  const { failure, run } = useSubmit(onOpenChange)
  const form = useForm({
    defaultValues: { reason: '' },
    validators: { onSubmit: dismissLineForm.pick({ reason: true }) },
    onSubmit: ({ value }) =>
      run(() =>
        dismissChangeLine({
          data: { slug: schoolSlug, lineKey, reason: value.reason },
        }),
      ),
  })
  // Kept while it is open, so Avbryt or closing drops it (spec 0040).
  const draft = useDraft({
    formKey: draftKeys.noticeDialog('dismiss', lineKey),
    form,
    enabled: open,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.notice_dismiss_title()}
      description={lineWords}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        {isStart ? (
          <InlineStatus tone="info">
            {m.notice_dismiss_start_note()}
          </InlineStatus>
        ) : null}
        <form.Field name="reason">
          {(field) => (
            <Field
              label={m.notice_dismiss_reason()}
              hint={m.notice_text_hint()}
              error={fieldMessage(field.state.meta.errors)}
              required
            >
              <Textarea
                name={field.name}
                rows={3}
                maxLength={500}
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
              submit={m.notice_dismiss_submit()}
              submitting={submitting}
              onCancel={() => onOpenChange(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// AC-9: "Legg til annen endring".
export function AddEntryDialog({
  schoolSlug,
  open,
  onOpenChange,
  today,
}: DialogProps & { readonly today: string }) {
  const { failure, run } = useSubmit(onOpenChange)
  const range = entryDateRange(today)
  const form = useForm({
    defaultValues: {
      topic: changeEntryTopics[0] as (typeof changeEntryTopics)[number],
      happenedOn: today,
      text: '',
    },
    validators: { onSubmit: addChangeEntryForm },
    onSubmit: ({ value }) =>
      run(() => addChangeEntry({ data: { ...value, slug: schoolSlug } })),
  })
  // Kept while it is open, so Avbryt or closing drops it (spec 0040).
  const draft = useDraft({
    formKey: draftKeys.noticeDialog('add'),
    form,
    enabled: open,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.notice_add_title()}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="topic">
          {(field) => (
            <Field
              label={m.notice_add_topic()}
              error={fieldMessage(field.state.meta.errors)}
              required
            >
              <Select
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  const topic = changeEntryTopics.find(
                    (t) => t === e.target.value,
                  )
                  if (topic) field.handleChange(topic)
                }}
              >
                {changeEntryTopics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topicWords[topic]()}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        <form.Field name="happenedOn">
          {(field) => (
            <Field
              label={m.notice_add_date()}
              error={fieldMessage(field.state.meta.errors)}
              required
            >
              <Input
                type="date"
                name={field.name}
                min={range.min}
                max={range.max}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="text">
          {(field) => (
            <Field
              label={m.notice_add_text()}
              hint={m.notice_text_hint()}
              error={fieldMessage(field.state.meta.errors)}
              required
            >
              <Textarea
                name={field.name}
                rows={3}
                maxLength={500}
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
              submit={m.notice_add_submit()}
              submitting={submitting}
              onCancel={() => onOpenChange(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// AC-10: "Merk som sendt", always today, once the box is ticked.
export function SendDialog({
  schoolSlug,
  open,
  onOpenChange,
  linesKey,
}: DialogProps & { readonly linesKey: string }) {
  const { failure, run } = useSubmit(onOpenChange)
  // The key as last loaded: a stale answer reloads the page, and the next try sends the new one.
  const key = useRef(linesKey)
  key.current = linesKey
  const form = useForm({
    defaultValues: { confirmed: false },
    validators: {
      onSubmit: z.object({
        confirmed: z.literal(true),
      }),
    },
    onSubmit: () =>
      run(() =>
        markChangeNoticeSent({
          data: { slug: schoolSlug, linesKey: key.current, confirmed: true },
        }),
      ),
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.notice_send_title()}
      description={m.notice_send_body()}
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <form.Field name="confirmed">
          {(field) => (
            <Field
              label={m.notice_send_confirm()}
              layout="inline"
              error={
                field.state.meta.errors.length > 0
                  ? m.notice_send_confirm_error()
                  : undefined
              }
              required
            >
              <Checkbox
                name={field.name}
                checked={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.checked)}
              />
            </Field>
          )}
        </form.Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Actions
              submit={m.notice_send_submit()}
              submitting={submitting}
              onCancel={() => onOpenChange(false)}
            />
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}
