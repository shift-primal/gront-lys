import { addClassForm, removeClassForm } from '@gront-lys/core/tenancy'
import type { OfferedClass } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { z } from 'zod'
import { fieldMessage } from '#/features/cases/form-errors'
import { draftKeys } from '#/features/drafts/keys'
import { type DraftState, useDraft } from '#/features/drafts/use-draft'
import { addOfferedClass, removeOfferedClass, setClassTeaDate } from './server'
import { refusalText } from './words'

// The three class dialogs (spec 0011, AC-11 to AC-14). Each stays open on a refusal, with its
// words beside the form, and closes on success after the page reloads.

type DialogProps = {
  readonly schoolSlug: string
  readonly today: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

// The line a dialog that came back with its draft shows (spec 0040, AC-4).
function Restored({ draft }: { readonly draft: DraftState<unknown> }) {
  return (
    <InlineStatus tone="info">
      {draft.restored ? m.draft_restored() : undefined}
    </InlineStatus>
  )
}

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

// Runs one save and answers whether it went through; a refusal's words land in `setFailure`.
// `running` covers a save started outside the form's own submit ("Fjern datoen"), so it can't
// be sent twice (issue 164).
// On a stale answer `onStale` lets a brought back draft save against the newest version next
// (spec 0040, AC-6), and the page takes that version.
function useSubmit(
  onOpenChange: (open: boolean) => void,
  onStale?: () => void,
) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  const [running, setRunning] = useState(false)
  async function run(send: () => Promise<Answer>) {
    setFailure(undefined)
    setRunning(true)
    try {
      const answer = await send().catch(() => undefined)
      if (!answer) {
        setFailure(m.admin_failed())
        return
      }
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        if (answer.error === 'stale' && onStale) {
          onStale()
          await router.invalidate()
        }
        return
      }
      await router.invalidate()
      onOpenChange(false)
    } finally {
      setRunning(false)
    }
  }
  return { failure, run, running }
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

// "Legg til klasse" (AC-11): only classes with no current row.
export function AddClassDialog({
  schoolSlug,
  today,
  open,
  onOpenChange,
  options,
}: DialogProps & {
  readonly options: readonly { readonly code: string; readonly label: string }[]
}) {
  const { failure, run } = useSubmit(onOpenChange)
  const form = useForm({
    defaultValues: { classCode: options[0]?.code ?? '', offeredFrom: today },
    validators: { onSubmit: addClassForm },
    onSubmit: ({ value }) =>
      run(() => addOfferedClass({ data: { ...value, slug: schoolSlug } })),
  })
  // Kept while it is open, so Avbryt or closing drops it (spec 0040).
  const draft = useDraft({
    formKey: draftKeys.classDialog('add'),
    form,
    enabled: open && options.length > 0,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.schoolinfo_add_title()}
      description={m.schoolinfo_add_note()}
      holdsUnsavedInput
    >
      {options.length === 0 ? (
        <InlineStatus tone="info">{m.schoolinfo_add_none_left()}</InlineStatus>
      ) : (
        <DialogForm onSubmit={() => void form.handleSubmit()}>
          <Restored draft={draft} />
          <form.Field name="classCode">
            {(field) => (
              <Field
                label={m.schoolinfo_add_class()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Select
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  {options.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="offeredFrom">
            {(field) => (
              <Field
                label={m.schoolinfo_add_from()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  type="date"
                  name={field.name}
                  max={today}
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
                  {m.schoolinfo_add_submit()}
                </Button>
                <Button
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => onOpenChange(false)}
                >
                  {m.schoolinfo_cancel()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </DialogForm>
      )}
    </Dialog>
  )
}

// "Sett i TEA" (AC-12): the day the leader saw the class on the approved offer. A row that has a
// date can also lose it.
export function TeaDialog({
  schoolSlug,
  today,
  open,
  onOpenChange,
  row,
  keepDraft = true,
}: DialogProps & {
  readonly row: OfferedClass
  readonly keepDraft?: boolean
}) {
  const { failure, run, running } = useSubmit(onOpenChange, () =>
    draft.againstNewest(),
  )
  const form = useForm({
    defaultValues: { confirmedOn: row.teaConfirmedOn ?? today },
    validators: { onSubmit: z.object({ confirmedOn: z.string().min(1) }) },
    onSubmit: ({ value }) =>
      run(() =>
        setClassTeaDate({
          data: {
            slug: schoolSlug,
            id: row.id,
            version: draft.base(),
            confirmedOn: value.confirmedOn,
          },
        }),
      ),
  })
  // Kept while it is open, with the version it was read at (spec 0040). The readiness board's
  // shortcut keeps none: it has no list to open the dialog from again.
  const draft = useDraft<number>({
    formKey: draftKeys.classDialog('tea', row.id),
    form,
    base: row.version,
    enabled: open && keepDraft,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${m.schoolinfo_tea_title()}: ${row.label}`}
      description={m.schoolinfo_tea_note()}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="confirmedOn">
          {(field) => (
            <Field
              label={m.schoolinfo_tea_date()}
              error={fieldMessage(field.state.meta.errors)}
              required
            >
              <Input
                type="date"
                name={field.name}
                max={today}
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
              <Button type="submit" disabled={submitting || running}>
                {m.schoolinfo_tea_save()}
              </Button>
              {row.teaConfirmedOn ? (
                <Button
                  variant="secondary"
                  disabled={submitting || running}
                  onClick={() =>
                    void run(() =>
                      setClassTeaDate({
                        data: {
                          slug: schoolSlug,
                          id: row.id,
                          version: row.version,
                        },
                      }),
                    )
                  }
                >
                  {m.schoolinfo_tea_clear()}
                </Button>
              ) : null}
              <Button
                variant="secondary"
                disabled={submitting || running}
                onClick={() => onOpenChange(false)}
              >
                {m.schoolinfo_cancel()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}

// "Fjern" (AC-13): the row ends from a day between its start and today, with a reason.
export function RemoveDialog({
  schoolSlug,
  today,
  open,
  onOpenChange,
  row,
}: DialogProps & { readonly row: OfferedClass }) {
  const { failure, run } = useSubmit(onOpenChange, () => draft.againstNewest())
  const form = useForm({
    defaultValues: { removedOn: today, reason: '' },
    validators: {
      onSubmit: removeClassForm.pick({ removedOn: true, reason: true }),
    },
    onSubmit: ({ value }) =>
      run(() =>
        removeOfferedClass({
          data: {
            ...value,
            slug: schoolSlug,
            id: row.id,
            version: draft.base(),
          },
        }),
      ),
  })
  // Kept while it is open, with the version it was read at (spec 0040).
  const draft = useDraft<number>({
    formKey: draftKeys.classDialog('remove', row.id),
    form,
    base: row.version,
    enabled: open,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${m.schoolinfo_remove_title()}: ${row.label}`}
      description={m.schoolinfo_remove_note()}
      holdsUnsavedInput
    >
      <DialogForm onSubmit={() => void form.handleSubmit()}>
        <Restored draft={draft} />
        <form.Field name="removedOn">
          {(field) => (
            <Field
              label={m.schoolinfo_remove_from()}
              error={fieldMessage(field.state.meta.errors)}
              required
            >
              <Input
                type="date"
                name={field.name}
                min={row.offeredFrom}
                max={today}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="reason">
          {(field) => (
            <Field
              label={m.schoolinfo_remove_reason()}
              hint={m.schoolinfo_remove_reason_hint()}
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
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={submitting}>
                {m.schoolinfo_remove_submit()}
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                {m.schoolinfo_cancel()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </DialogForm>
    </Dialog>
  )
}
