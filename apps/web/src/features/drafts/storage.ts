import { draftKey, draftPrefix, isExpired, savedAtOf } from './draft'

// The drafts in the browser's localStorage (spec 0040). Missing, full or refused storage
// (private mode, blocked site data) makes every call a no op, and the form works as before
// (AC-9). Nothing here is logged: a draft holds what the person typed.

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

export function readDraft(memberId: string, formKey: string): string | null {
  try {
    return storage()?.getItem(draftKey(memberId, formKey)) ?? null
  } catch {
    return null
  }
}

// Set at sign out, so the page's last write (on `pagehide` as it leaves) cannot put one back.
let signedOut = false

export function writeDraft(
  memberId: string,
  formKey: string,
  value: string,
): void {
  if (signedOut) return
  try {
    storage()?.setItem(draftKey(memberId, formKey), value)
  } catch {
    // Full or refused: the form still holds the text for this page view.
  }
}

export function removeDraft(memberId: string, formKey: string): void {
  try {
    storage()?.removeItem(draftKey(memberId, formKey))
  } catch {
    // Nothing stored, nothing to remove.
  }
}

function ourKeys(store: Storage): readonly string[] {
  const keys: string[] = []
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i)
    if (key?.startsWith(draftPrefix)) keys.push(key)
  }
  return keys
}

// The newest draft under a form key prefix for this member (a page's dialogs, AC-4), as the
// form key after the member part; `undefined` when there is none that is still fresh.
export function latestDraft(
  memberId: string,
  prefix: string,
  now: number,
): string | undefined {
  const store = storage()
  if (!store) return undefined
  try {
    const start = draftKey(memberId, prefix)
    const memberStart = draftKey(memberId, '')
    let best: { readonly formKey: string; readonly at: number } | undefined
    for (const key of ourKeys(store)) {
      if (!key.startsWith(start)) continue
      const at = savedAtOf(store.getItem(key))
      if (at === undefined || isExpired(at, now)) continue
      if (!best || at > best.at) {
        best = { formKey: key.slice(memberStart.length), at }
      }
    }
    return best?.formKey
  } catch {
    return undefined
  }
}

// Removes this member's drafts under a prefix except `keep`: a page brings back one dialog only.
export function removeOtherDrafts(
  memberId: string,
  prefix: string,
  keep: string | undefined,
): void {
  const store = storage()
  if (!store) return
  try {
    const start = draftKey(memberId, prefix)
    const kept = keep === undefined ? undefined : draftKey(memberId, keep)
    for (const key of ourKeys(store)) {
      if (key.startsWith(start) && key !== kept) store.removeItem(key)
    }
  } catch {
    // Refused: they expire on their own.
  }
}

// Removes every expired or unreadable draft, of any member (AC-7). Runs at each school page load.
export function pruneDrafts(now: number): void {
  const store = storage()
  if (!store) return
  try {
    for (const key of ourKeys(store)) {
      const at = savedAtOf(store.getItem(key))
      if (at === undefined || isExpired(at, now)) store.removeItem(key)
    }
  } catch {
    // Refused: the drafts expire on read instead.
  }
}

// Every draft in this browser, at sign out (AC-7). Nothing is written again in this page view.
export function clearDrafts(): void {
  signedOut = true
  const store = storage()
  if (!store) return
  try {
    for (const key of ourKeys(store)) store.removeItem(key)
  } catch {
    // Refused: nothing could be stored either.
  }
}
