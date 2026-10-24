import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Download } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { useId } from 'react'
import type { PrintNotice } from './notice'

// "Last ned PDF" on a case (spec 0036, AC-12): a small dialog asks whether the internal notes come
// along, then posts a native form, so the browser downloads the answer itself. A refused printout
// comes back as `?utskrift=` and opens the dialog again with its notice above the button (AC-2).
export function CasePrintDialog({
  open,
  onOpenChange,
  schoolSlug,
  reference,
  notice,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly schoolSlug: string
  readonly reference: string
  readonly notice: PrintNotice | undefined
}) {
  const formId = useId()
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.print_case_dialog_title()}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {m.ui_cancel()}
          </Button>
          <Button type="submit" form={formId}>
            <Icon icon={Download} />
            {m.print_case_submit()}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        method="post"
        action={`/s/${schoolSlug}/utskrift/sak/${encodeURIComponent(reference)}`}
        className="flex flex-col gap-4"
        onSubmit={() => onOpenChange(false)}
      >
        {notice ? (
          <InlineStatus tone="danger">
            {notice === 'for-mange'
              ? m.print_error_throttled()
              : m.print_error_failed()}
          </InlineStatus>
        ) : null}
        <Field
          label={m.print_case_notes()}
          hint={m.print_case_notes_hint()}
          layout="inline"
        >
          <Checkbox name="notater" value="med" />
        </Field>
        <p className="text-sm text-text-muted">{m.print_privacy_hint()}</p>
      </form>
    </Dialog>
  )
}
