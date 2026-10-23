import type { ReactNode, Ref } from 'react'

// What a Meld form shows after a save (spec 0032, AC-19): a band in the ok fill, edge to edge, with
// the new case's kind badge, a heading (focus moves to it), one sentence and the links on. Its text
// keeps the gutter from the fill's edges (`data-band`).
export function ReceiptBand({
  badge,
  heading,
  headingRef,
  text,
  actions,
}: {
  readonly badge: ReactNode
  readonly heading: string
  readonly headingRef?: Ref<HTMLHeadingElement>
  readonly text: ReactNode
  readonly actions: ReactNode
}) {
  return (
    <div
      data-band
      className="-mx-gutter flex flex-col items-start gap-3 border-y border-ok-bd bg-ok-bg px-gutter py-5 text-text framed:sm:border-x"
    >
      {badge}
      <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold">
        {heading}
      </h2>
      <div className="max-w-text">{text}</div>
      <div className="flex flex-wrap gap-3">{actions}</div>
    </div>
  )
}
