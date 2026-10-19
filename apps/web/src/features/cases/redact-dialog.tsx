import { reasonForm } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { stepUpCancelled, useStepUp } from '#/features/account/step-up'
import type { CasePageData, RedactionData } from './actions'
import { actorName, caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'
import { whenText } from './labels'
import { redactCaseEvent } from './server'

// "Fjern innhold" (spec 0024, AC-2): the faglig leder removes the text of one line in
// "Historikk" or one entry, with a reason. It cannot be undone, so the dialog says so, and the
// call steps up first on a session not confirmed in the last 10 minutes (spec 0014, AC-8).
export function RedactDialog({
  eventId,
  onClose,
  onRedacted,
  page,
  schoolSlug,
}: {
  // The event to redact; the dialog is open while one is set.
  readonly eventId: string | undefined
  readonly onClose: () => void
  // After the write, before the page reloads: for lines the page holds outside its own data.
  readonly onRedacted?: () => void
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const router = useRouter()
  const stepUp = useStepUp()
  const [failure, setFailure] = useState<string | undefined>()

  const form = useForm({
    defaultValues: { reason: '' },
    validators: { onSubmit: reasonForm },
    onSubmit: async ({ value }) => {
      if (!eventId) return
      setFailure(undefined)
      try {
        const answer = await stepUp.withStepUp(() =>
          redactCaseEvent({
            data: {
              slug: schoolSlug,
              caseId: page.caseId,
              eventId,
              reason: reasonForm.parse(value).reason,
            },
          }),
        )
        if (answer === stepUpCancelled) return
        if (!answer.ok) {
          setFailure(caseErrorText(answer.error))
          return
        }
        close()
        onRedacted?.()
        toast({ title: m.case_redact_done() })
        await router.invalidate()
      } catch {
        setFailure(m.case_error_failed())
      }
    },
  })

  // Every way out forgets the reason and any refusal, so the next line starts empty.
  function close() {
    form.reset()
    setFailure(undefined)
    onClose()
  }

  return (
    <form.Subscribe
      selector={(s) => [s.isSubmitting, s.values.reason.trim() !== ''] as const}
    >
      {([busy, dirty]) => (
        <Dialog
          open={eventId !== undefined}
          onOpenChange={(next) => {
            if (!next) close()
          }}
          title={m.case_redact_title()}
          description={m.case_redact_warning()}
          holdsUnsavedInput={dirty}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                {m.ui_cancel()}
              </Button>
              <Button
                variant="danger"
                onClick={() => void form.handleSubmit()}
                disabled={busy}
              >
                {busy ? m.case_redact_busy() : m.case_redact()}
              </Button>
            </>
          }
        >
          <form.Field name="reason">
            {(field) => (
              <Field
                label={m.case_field_reason()}
                hint={m.case_redact_reason_hint()}
                error={fieldMessage(field.state.meta.errors)}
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

// "Fjernet av <who> <when>. Grunn: <reason>" under a line or entry whose text was removed.
export function RedactedNote({
  redaction,
  page,
  names,
}: {
  readonly redaction: RedactionData
  readonly page: CasePageData
  readonly names: CasePageData['names']
}) {
  const who = actorName(
    { kind: 'member', memberId: redaction.byMemberId },
    names,
  )
  const when = whenText(redaction.at, page.now)
  return (
    <p className="text-sm text-text-muted">
      {redaction.reason === undefined
        ? m.case_redacted_by_hidden({ who, when })
        : m.case_redacted_by({ who, when, reason: redaction.reason })}
    </p>
  )
}
