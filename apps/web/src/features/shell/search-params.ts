import { defaultStringifySearch } from '@tanstack/react-router'

type Plain = string | number | boolean

function isPlainList(value: unknown): value is readonly Plain[] {
  return (
    Array.isArray(value) &&
    value.every((v) => ['string', 'number', 'boolean'].includes(typeof v))
  )
}

// A list of plain values goes in the URL as one param per value (`?severity=high&severity=critical`,
// spec 0018 AC-14), which TanStack's default parser already reads back as a list. Everything else keeps
// TanStack's own form. A one value list reads back as that value, so a search schema takes both.
export function stringifySearch(search: Record<string, unknown>): string {
  const entries = Object.entries(search)
  const lists = entries.filter(([, v]) => isPlainList(v)) as [
    string,
    readonly Plain[],
  ][]
  if (lists.length === 0) return defaultStringifySearch(search)
  const rest = Object.fromEntries(entries.filter(([, v]) => !isPlainList(v)))
  const params = new URLSearchParams(defaultStringifySearch(rest).slice(1))
  for (const [key, values] of lists) {
    for (const value of values) params.append(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}
