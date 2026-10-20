import type { ReactNode } from 'react'
import { CircleAlert } from '../icons'
import { Icon } from './icon'

// A fixed note that is part of the page, not the result of an action: something still missing
// or worth noticing. Unlike InlineStatus it is no live region, so a page with many is never read
// out on load. A bold label, an icon and the words carry the meaning, never colour alone.
export function Callout({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactNode
}) {
  return (
    <span className="flex items-start gap-2 rounded-control border border-warning-bd bg-warning-bg px-3 py-2 text-sm text-warning">
      <span className="mt-0.5 flex">
        <Icon icon={CircleAlert} size="sm" />
      </span>
      <span className="min-w-0">
        <span className="font-semibold">{label}</span> {children}
      </span>
    </span>
  )
}
