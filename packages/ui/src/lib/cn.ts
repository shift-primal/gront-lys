import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// The token font size, letter spacing and spacing beyond Tailwind's own names, so `text-label` merges
// as a size, not a colour, and a variant's `min-h-11` replaces the base `min-h-control` instead of
// both landing in the class list, where the stylesheet's order would pick one.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['label'],
      tracking: ['label', 'heading'],
      spacing: [
        'gutter',
        'control',
        'row',
        'meld',
        'mark',
        'sidebar',
        'sidebar-h',
        'topbar',
        'tabbar',
        'sheet',
        'toast',
      ],
    },
  },
})

export function cn(...inputs: readonly ClassValue[]) {
  return twMerge(clsx(inputs))
}
