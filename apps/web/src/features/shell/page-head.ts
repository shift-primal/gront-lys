import { m } from '@gront-lys/i18n/messages'

type Meta = { readonly name: string; readonly content: string }

// A route's `head`: its own title, "<page> – Grønt Lys", so every page and browser tab can be told
// apart (WCAG 2.4.2). Never a person's name: titles land in browser history.
export function pageHead(page: string, meta: readonly Meta[] = []) {
  return { meta: [{ title: m.page_title({ page }) }, ...meta] }
}
