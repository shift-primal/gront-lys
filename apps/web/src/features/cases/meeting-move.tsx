import {
  type MeetingPlan,
  type MoveMeetingForm,
  meetingDuration,
  moveMeetingFormFor,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import type { CasePageData, DocumentData } from './actions'
import { caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'
import { useCaseDialogDraft } from './section-draft'
import { moveMeeting } from './server'

const text = (value: unknown) =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? `${value}`
      : ''

function formOf(
  page: CasePageData,
  plan: MeetingPlan | undefined,
): MoveMeetingForm {
  return {
    dueOn: page.dueOn ?? '',
    startsAt: plan?.startsAt ?? '',
    durationMinutes: plan?.durationMinutes ?? '',
    place: plan?.place ?? '',
    purpose: plan?.purpose ?? '',
    reason: '',
  }
}

// "Flytt møtet" (spec 0020, AC-7): the date, the time, the length, the place and the purpose in
// one save, through core's `meetingMove`. A new date asks why ("Hvorfor flyttes møtet?"), and
// shows on the timeline as a moved date; the rest needs no reason and shows as a "Tid og sted"
// save. While the meeting is held a date after today is refused (`meeting_in_future`). Offered by
// `CasePageData.canMoveMeeting`, the same check the server runs.
export function MoveMeetingButton({
  page,
  schoolSlug,
  doc,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly doc: DocumentData<MeetingPlan>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const schema = moveMeetingFormFor({
    dueOn: page.dueOn,
    held: page.step === 'held',
    today: page.today,
  })
  const form = useForm({
    defaultValues: formOf(page, doc.content),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const parsed = schema.parse(value)
      try {
        const answer = await moveMeeting({
          data: {
            slug: schoolSlug,
            caseId: page.caseId,
            seenEventId: page.seenEventId,
            expectedVersion: draft.base().version,
            expectedPlanVersion: draft.base().planVersion,
            dueOn: parsed.dueOn,
            plan: {
              startsAt: parsed.startsAt,
              durationMinutes: parsed.durationMinutes,
              place: parsed.place,
              purpose: parsed.purpose,
            },
            reason: parsed.dueOn === page.dueOn ? undefined : parsed.reason,
          },
        })
        if (!answer.ok) {
          setFailure(
            answer.error === 'reason_required'
              ? m.form_error_required()
              : caseErrorText(answer.error),
          )
          if (answer.error === 'stale') {
            draft.againstNewest()
            await router.invalidate()
          }
          return
        }
        // Reload first, so the page behind the dialog has the new version when it closes and the
        // next write (a move) does not go out against the old one.
        await router.invalidate()
        setOpen(false)
        toast({ title: m.meeting_move_done() })
      } catch {
        setFailure(m.case_error_failed())
      }
    },
  })

  // What was typed survives a reload, with the versions it was typed against (spec 0040).
  const draft = useCaseDialogDraft<{
    readonly version: number
    readonly planVersion: number | undefined
  }>({
    page,
    dialog: 'moveMeeting',
    form,
    open,
    onOpen: () => setOpen(true),
    base: { version: page.version, planVersion: doc.version },
  })

  function openDialog() {
    form.reset(formOf(page, doc.content))
    setFailure(undefined)
    setOpen(true)
  }

  return (
    <>
      <div>
        <Button variant="secondary" onClick={openDialog}>
          {m.meeting_move()}
        </Button>
      </div>
      <form.Subscribe
        selector={(s) =>
          [s.isSubmitting, !s.isDefaultValue, s.values.dueOn] as const
        }
      >
        {([busy, dirty, dueOn]) => (
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={m.meeting_move()}
            description={m.meeting_move_lead()}
            holdsUnsavedInput={dirty}
            footer={
              <>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {m.ui_cancel()}
                </Button>
                <Button
                  onClick={() => void form.handleSubmit()}
                  disabled={busy}
                >
                  {busy ? m.meeting_move_busy() : m.meeting_move_submit()}
                </Button>
              </>
            }
          >
            <form
              noValidate
              aria-label={m.meeting_move()}
              className="flex flex-col gap-6"
              onSubmit={(event) => {
                event.preventDefault()
                void form.handleSubmit()
              }}
            >
              <InlineStatus tone="info">
                {draft.restored ? m.draft_restored() : undefined}
              </InlineStatus>
              <form.Field name="dueOn">
                {(field) => (
                  <Field
                    label={m.meeting_field_date()}
                    error={fieldMessage(field.state.meta.errors)}
                    required
                  >
                    <Input
                      type="date"
                      name={field.name}
                      value={text(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
              <div className="grid gap-6 sm:grid-cols-2">
                <form.Field name="startsAt">
                  {(field) => (
                    <Field
                      label={m.meeting_field_time()}
                      hint={m.meeting_hint_time()}
                      error={fieldMessage(field.state.meta.errors)}
                      required
                    >
                      <Input
                        type="time"
                        name={field.name}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="durationMinutes">
                  {(field) => (
                    <Field
                      label={m.meeting_field_duration()}
                      hint={m.meeting_hint_duration()}
                      error={fieldMessage(field.state.meta.errors)}
                      required
                    >
                      <Input
                        type="number"
                        inputMode="numeric"
                        name={field.name}
                        min={meetingDuration.min}
                        max={meetingDuration.max}
                        step={15}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
              </div>
              <form.Field name="place">
                {(field) => (
                  <Field
                    label={m.meeting_field_place()}
                    error={fieldMessage(field.state.meta.errors)}
                  >
                    <Input
                      name={field.name}
                      autoComplete="off"
                      maxLength={200}
                      value={text(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="purpose">
                {(field) => (
                  <Field
                    label={m.meeting_field_purpose()}
                    hint={m.case_hint_health()}
                    error={fieldMessage(field.state.meta.errors)}
                  >
                    <Textarea
                      name={field.name}
                      rows={3}
                      maxLength={500}
                      value={text(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
              {dueOn !== (page.dueOn ?? '') ? (
                <form.Field name="reason">
                  {(field) => (
                    <Field
                      label={m.meeting_move_reason()}
                      hint={m.case_field_reason_hint()}
                      error={fieldMessage(field.state.meta.errors)}
                      required
                    >
                      <Textarea
                        name={field.name}
                        rows={3}
                        maxLength={1000}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
              ) : null}
            </form>
            <InlineStatus tone="danger">{failure}</InlineStatus>
          </Dialog>
        )}
      </form.Subscribe>
    </>
  )
}
