import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Icon } from '@gront-lys/ui/icon'
import { Download } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import type { PrintNotice } from './notice'

// "Last ned PDF" (spec 0036, AC-1, AC-9): a native form post, so the browser downloads the answer
// itself on every phone, with no script and no blob. The privacy hint sits beside it, and a
// throttled or failed printout comes back as `?utskrift=` and shows above the button (AC-2).
export function PrintForm({
  action,
  fields,
  notice,
}: {
  readonly action: string
  readonly fields: Readonly<Record<string, string>>
  readonly notice: PrintNotice | undefined
}) {
  return (
    <form method="post" action={action} className="flex flex-col gap-2">
      {notice ? (
        <InlineStatus tone="danger">
          {notice === 'for-mange'
            ? m.print_error_throttled()
            : m.print_error_failed()}
        </InlineStatus>
      ) : null}
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div>
        <Button type="submit" variant="secondary">
          <Icon icon={Download} />
          {m.print_download()}
        </Button>
      </div>
      <p className="text-sm text-text-muted">{m.print_privacy_hint()}</p>
    </form>
  )
}
