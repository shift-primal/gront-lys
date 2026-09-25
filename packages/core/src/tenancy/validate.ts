import { z } from 'zod'

const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function isValidSlug(s: string): boolean {
  return s.length >= 3 && s.length <= 48 && slugPattern.test(s)
}

const orgNumberWeights = [3, 2, 7, 6, 5, 4, 3, 2] as const

// Brønnøysundregistrene's organisasjonsnummer: 9 digits, the last is a mod 11 check digit.
export function isValidOrgNumber(s: string): boolean {
  if (!/^\d{9}$/.test(s)) return false
  const digits = [...s].map(Number)
  const sum = orgNumberWeights.reduce(
    (acc, weight, i) => acc + weight * (digits[i] ?? 0),
    0,
  )
  const rest = 11 - (sum % 11)
  const check = rest === 11 ? 0 : rest
  return check !== 10 && check === digits[8]
}

export const slugSchema = z.string().refine(isValidSlug)
export const orgNumberSchema = z.string().refine(isValidOrgNumber)
