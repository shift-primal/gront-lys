import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// The token font size and letter spacing beyond Tailwind's own names, so `text-label` merges as a size, not a colour.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['label'], tracking: ['label', 'heading'] } },
})

export function cn(...inputs: readonly ClassValue[]) {
  return twMerge(clsx(inputs))
}
