import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// The token font sizes beyond Tailwind's own names, so `text-nav` merges as a size, not a colour.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['nav', 'topbar', 'h1', 'stat'] } },
})

export function cn(...inputs: readonly ClassValue[]) {
  return twMerge(clsx(inputs))
}
