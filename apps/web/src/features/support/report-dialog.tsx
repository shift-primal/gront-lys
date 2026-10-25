import { problemReportSchema } from '@gront-lys/core/support'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useState } from 'react'
import { fieldMessage } from '#/features/cases/form-errors'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { useDraftOpen } from '#/features/drafts/use-draft-reopen'
import { reportProblem, reportProblemInSchool } from './server'

const formSchema = problemReportSchema.omit({ path: true })

function failureText(error: string): string {
  if (error === 'too_many') return m.support_report_too_many()
  if (error === 'unavailable') return m.support_report_unavailable()
  return m.support_report_failed()
}

// "Meld fra om et problem" (spec 0031, AC-2, AC-3): the text, whether a reply is wanted, and the
// page path, inside a school with the school too. A refusal stays in the dialog with the text.
export function ReportDialog({
  open,
  onOpenChange,
  schoolSlug,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly schoolSlug?: string
}) {
  const [failure, setFailure] = useState<string | undefined>()

  const form = useForm({
    defaultValues: { text: '', wantsReply: false },
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      try {
        const report = problemReportSchema.parse({
          ...value,
          path: window.location.pathname,
        })
        const answer = schoolSlug
          ? await reportProblemInSchool({
              data: { slug: schoolSlug, ...report },
            })
          : await reportProblem({ data: report })
        if (!answer.ok) {
          setFailure(failureText(answer.error))
          return
        }
        close()
        toast({
          title: m.support_report_sent(),
          description: report.wantsReply
            ? m.support_report_sent_reply()
            : m.support_report_sent_lead(),
        })
      } catch {
        setFailure(m.support_report_failed())
      }
    },
  })

  // Inside a school the text survives a reload, and the dialog opens again (spec 0040).
  useDraftOpen(draftKeys.problem(), () => onOpenChange(true))
  const draft = useDraft({ formKey: draftKeys.problem(), form, enabled: open })

  // Every way out forgets the text and any refusal, so the next report starts empty.
  function close() {
    form.reset()
    setFailure(undefined)
    onOpenChange(false)
  }

  return (
    <form.Subscribe
      selector={(s) => [s.isSubmitting, s.values.text.trim() !== ''] as const}
    >
      {([busy, dirty]) => (
        <Dialog
          open={open}
          onOpenChange={(next) => (next ? onOpenChange(true) : close())}
          title={m.support_report_title()}
          description={m.support_report_attached()}
          holdsUnsavedInput={dirty}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                {m.ui_cancel()}
              </Button>
              <Button onClick={() => void form.handleSubmit()} disabled={busy}>
                {busy ? m.support_report_busy() : m.support_report_send()}
              </Button>
            </>
          }
        >
          <InlineStatus tone="info">
            {draft.restored ? m.draft_restored() : undefined}
          </InlineStatus>
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.support_report_text()}
                hint={m.support_report_text_hint()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={5}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="wantsReply">
            {(field) => (
              <Field label={m.support_report_reply()} layout="inline">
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
        </Dialog>
      )}
    </form.Subscribe>
  )
}
