// A form draft (spec 0040): what a person typed and has not saved yet, kept in the browser so
// a phone dropping the tab does not lose it. Pure: the time comes in, nothing is read here.

// Older than this, a draft is never shown and is removed at the next school page load (AC-7).
export const draftMaxAgeMs = 24 * 60 * 60 * 1000

export const draftPrefix = 'gl_draft:'

// One key per member (one account in one school) and form, so nobody else ever sees it (AC-7).
export function draftKey(memberId: string, formKey: string): string {
  return `${draftPrefix}${memberId}:${formKey}`
}

export type Draft<V, B> = {
  readonly savedAt: number
  readonly values: V
  // What the save must send, as it was when the text was typed: the version (AC-6) and the id
  // a new record's form made when it opened (AC-3, AC-4).
  readonly base: B | undefined
  // False for a draft stored before it had a base field; true when it was typed against
  // nothing yet (`undefined`, stored as `null`).
  readonly hasBase: boolean
}

type Stored = {
  readonly v: 1
  readonly savedAt: number
  readonly values: Readonly<Record<string, unknown>>
  readonly base?: unknown
}

export function encodeDraft(
  values: Readonly<Record<string, unknown>>,
  base: unknown,
  now: number,
): string {
  // `null` keeps "typed before there was a version" through JSON, which drops `undefined`.
  const stored: Stored = { v: 1, savedAt: now, values, base: base ?? null }
  return JSON.stringify(stored)
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sameShape(want: unknown, got: unknown): boolean {
  // An empty optional field: any plain value may fill it.
  if (want === undefined || want === null) {
    return ['string', 'number', 'boolean'].includes(typeof got)
  }
  if (Array.isArray(want)) return Array.isArray(got)
  if (isRecord(want)) return isRecord(got)
  return typeof want === typeof got
}

export function isExpired(savedAt: number, now: number): boolean {
  return now - savedAt > draftMaxAgeMs || savedAt > now + draftMaxAgeMs
}

// The stored draft, laid over the form's own defaults: each field takes the draft's value only
// when it has the same shape, so a draft from an older form never breaks the new one. Bad JSON,
// another version, an expired draft or one that matches no field gives `undefined`.
export function decodeDraft<V extends Readonly<Record<string, unknown>>, B>(
  raw: string | null | undefined,
  defaults: V,
  now: number,
): Draft<V, B> | undefined {
  if (!raw) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return undefined
  }
  if (!isRecord(parsed) || parsed.v !== 1) return undefined
  const { savedAt, values } = parsed
  if (typeof savedAt !== 'number' || !isRecord(values)) return undefined
  if (isExpired(savedAt, now)) return undefined
  let matched = 0
  const merged: Record<string, unknown> = { ...defaults }
  for (const [name, want] of Object.entries(defaults)) {
    if (!(name in values)) continue
    const got = values[name]
    if (!sameShape(want, got)) continue
    merged[name] = got
    matched += 1
  }
  if (matched === 0) return undefined
  return {
    savedAt,
    values: merged as V,
    base: (parsed.base ?? undefined) as B | undefined,
    hasBase: 'base' in parsed,
  }
}

// The saved time of a stored draft, for picking the newest and for expiry; `undefined` when
// the value is not a draft of ours.
export function savedAtOf(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1) return undefined
    return typeof parsed.savedAt === 'number' ? parsed.savedAt : undefined
  } catch {
    return undefined
  }
}
