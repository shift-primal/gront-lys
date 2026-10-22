import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { ReceiptBand } from '@gront-lys/ui/receipt-band'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { badgeCode, kindOf } from '#/features/cases/case-row'

// The receipt after a Meld form saves (spec 0032, AC-19): the page stays on the form's address and
// shows the new case's badge, one sentence and three links, "Åpne saken" first. Focus moves to its
// heading; "Meld noe annet" goes back to the chooser, and a form opened again has a new id.
export function MeldReceipt({
  schoolSlug,
  type,
  reference,
  heading,
  text,
}: {
  readonly schoolSlug: string
  readonly type: string
  readonly reference: string
  readonly heading: string
  readonly text: string
}) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    headingRef.current?.focus()
  }, [])
  const link = cn(buttonStyles({ variant: 'secondary' }), 'no-underline')
  return (
    <ReceiptBand
      badge={<KindBadge kind={kindOf(type)} code={badgeCode(reference)} />}
      heading={heading}
      headingRef={headingRef}
      text={<p>{text}</p>}
      actions={
        <>
          <Link
            to="/s/$schoolSlug/saker/$reference"
            params={{ schoolSlug, reference }}
            className={cn(buttonStyles({ variant: 'primary' }), 'no-underline')}
          >
            {m.meld_receipt_open()}
          </Link>
          <Link
            to="/s/$schoolSlug/saker"
            params={{ schoolSlug }}
            className={link}
          >
            {m.meld_receipt_list()}
          </Link>
          <Link
            to="/s/$schoolSlug/meld"
            params={{ schoolSlug }}
            className={link}
          >
            {m.meld_receipt_again()}
          </Link>
        </>
      }
    />
  )
}
