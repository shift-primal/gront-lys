import type { MinutesReceipt } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { toast } from '@gront-lys/ui/toast'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState } from 'react'
import type { CasePageData, ReceiptsData } from './actions'
import { caseErrorText, memberName } from './case-words'
import { whenText } from './labels'
import { confirmMinutes } from './server'

// "Lest av" (spec 0020, AC-11): each current participant with "Lest <dato>" when their latest
// receipt names the current minutes, "Har lest en eldre versjon" when it names an older one, else
// "Ikke lest", and for a participant who has not confirmed this version, "Jeg har lest
// referatet". The receipt names the version the page showed, so a save in between answers
// `stale` and the page reloads with the new minutes.

const receiptTones: Readonly<Record<MinutesReceipt['state'], BadgeTone>> = {
  read: 'ok',
  older: 'warning',
  unread: 'neutral',
}

function receiptWord(receipt: MinutesReceipt, now: Date): string {
  switch (receipt.state) {
    case 'read':
      return m.meeting_receipt_read({ date: whenText(receipt.at, now) })
    case 'older':
      return m.meeting_receipt_older()
    case 'unread':
      return m.meeting_receipt_unread()
  }
}

export function MinutesReceiptsSection({
  page,
  schoolSlug,
  receipts,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly receipts: ReceiptsData
}) {
  const titleId = useId()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  // One id per click target, kept across a retry, so a repeated request finds the first receipt.
  const receiptId = useRef<string>(crypto.randomUUID())
  // A confirmed receipt takes the button away, so focus goes to the heading above the new count
  // once the reloaded page has dropped it; a refused one keeps the button, and focus returns to it
  // once it is enabled again (issue 129).
  const heading = useRef<HTMLHeadingElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const answered = useRef<'confirmed' | 'refused' | undefined>(undefined)
  useEffect(() => {
    if (answered.current === 'confirmed' && !receipts.canConfirm) {
      heading.current?.focus()
      answered.current = undefined
    } else if (answered.current === 'refused' && !busy) {
      button.current?.focus()
      answered.current = undefined
    }
  }, [busy, receipts.canConfirm])
  const { participants, minutesVersion } = receipts
  const read = participants.filter((p) => p.state === 'read').length

  async function confirm(version: number) {
    setBusy(true)
    setFailure(undefined)
    try {
      const answer = await confirmMinutes({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          seenEventId: page.seenEventId,
          receiptId: receiptId.current,
          sectionVersion: version,
        },
      })
      answered.current = answer.ok ? 'confirmed' : 'refused'
      if (answer.ok) {
        receiptId.current = crypto.randomUUID()
        toast({ title: m.meeting_receipt_confirmed() })
      } else {
        setFailure(caseErrorText(answer.error))
      }
      await router.invalidate()
    } catch {
      answered.current = 'refused'
      setFailure(m.case_error_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      role="region"
      aria-labelledby={titleId}
      className="flex flex-col gap-4"
    >
      <h2 ref={heading} id={titleId} tabIndex={-1} className="text-xl">
        {m.meeting_receipts_heading()}
      </h2>
      <p className="text-sm text-text-muted">{m.meeting_receipts_lead()}</p>
      {minutesVersion === undefined ? (
        <p>{m.meeting_receipts_no_minutes()}</p>
      ) : null}
      {participants.length === 0 ? (
        <p>{m.meeting_receipts_none()}</p>
      ) : (
        <>
          {minutesVersion !== undefined ? (
            <p>
              {m.meeting_receipts_count({ read, total: participants.length })}
            </p>
          ) : null}
          <ul className="flex flex-col gap-3">
            {participants.map((receipt) => (
              <li
                key={receipt.memberId}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="min-w-0 font-medium break-words">
                  {memberName(page.names, receipt.memberId)}
                </span>
                <Badge tone={receiptTones[receipt.state]}>
                  {receiptWord(receipt, page.now)}
                </Badge>
              </li>
            ))}
          </ul>
        </>
      )}
      {receipts.canConfirm && minutesVersion !== undefined ? (
        <div className="flex flex-col gap-2">
          {receipts.mine === 'older' ? (
            <p>{m.meeting_receipt_mine_older()}</p>
          ) : null}
          <div>
            <Button
              ref={button}
              disabled={busy}
              onClick={() => void confirm(minutesVersion)}
            >
              {busy ? m.case_move_busy() : m.meeting_receipt_confirm()}
            </Button>
          </div>
        </div>
      ) : null}
      {/* Always in the page, so a refusal is announced when it appears. */}
      <InlineStatus tone="danger">{failure}</InlineStatus>
    </Card>
  )
}
