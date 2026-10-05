import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useState } from 'react'

// A copied invite link, once, with a copy button (spec 0008, AC-8; spec 0010, AC-5). Leaving the
// page drops it for good.
export function OnceLink({ link }: { readonly link: string }) {
  const [copyFailed, setCopyFailed] = useState(false)
  return (
    <Card className="flex max-w-text flex-col gap-4">
      <InlineStatus tone="warning">{m.leader_link_once()}</InlineStatus>
      <Field label={m.leader_link_label()}>
        <Input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
        />
      </Field>
      <InlineStatus tone="danger">
        {copyFailed ? m.leader_link_copy_failed() : undefined}
      </InlineStatus>
      <div>
        <Button
          type="button"
          onClick={() => {
            navigator.clipboard
              .writeText(link)
              .then(() => {
                setCopyFailed(false)
                toast({ title: m.leader_link_copied() })
              })
              .catch(() => setCopyFailed(true))
          }}
        >
          {m.leader_link_copy()}
        </Button>
      </div>
    </Card>
  )
}
