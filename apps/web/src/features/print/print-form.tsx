import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Icon } from '@gront-lys/ui/icon'
import { Download } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import type { ReactNode } from 'react'
import type { PrintNotice } from './notice'

// A refused printout's words (AC-2), also for a page that shows them away from its form.
export function printNoticeText(notice: PrintNotice): string {
  switch (notice) {
    case 'for-mange':
      return m.print_error_throttled()
    case 'endret':
      return m.print_error_changed()
    case 'feil':
      return m.print_error_failed()
  }
}

// "Last ned PDF" (spec 0036, AC-1, AC-9): a native form post, so the browser downloads the answer
// itself on every phone, with no script and no blob. The privacy hint sits beside it, and a
// throttled or failed printout comes back as `?utskrift=` and shows above the button (AC-2).
// `children` are choices the reader makes before downloading, such as the plan's executions.
export function PrintForm({
  action,
  fields,
  notice,
  label = m.print_download(),
  children,
}: {
  readonly action: string
  readonly fields: Readonly<Record<string, string>>
  readonly notice: PrintNotice | undefined
  readonly label?: string
  readonly children?: ReactNode
}) {
  return (
    <form method="post" action={action} className="flex flex-col gap-2">
      {notice ? (
        <InlineStatus tone="danger">{printNoticeText(notice)}</InlineStatus>
      ) : null}
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <div>
        <Button type="submit" variant="secondary">
          <Icon icon={Download} />
          {label}
        </Button>
      </div>
      <p className="text-sm text-text-muted">{m.print_privacy_hint()}</p>
    </form>
  )
}
