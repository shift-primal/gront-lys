import { useEffect } from 'react'
import { isExpired, savedAtOf } from './draft'
import { useDraftMember } from './draft-scope'
import { latestDraft, readDraft, removeOtherDrafts } from './storage'

// Opens again the dialog a draft was typed in (spec 0040, AC-4). On mount the newest fresh draft
// under the page's prefix is handed over as the parts of its key after the prefix; `reopen` opens
// that dialog and answers true, or false when its row is gone (AC-10), which drops the draft.
// The page brings back one dialog, so every other draft under the prefix goes.
export function useDraftReopen(
  prefix: string,
  reopen: (parts: readonly string[]) => boolean,
  enabled = true,
): void {
  const memberId = useDraftMember()
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per page and prefix; `reopen` is read as it is then
  useEffect(() => {
    if (!enabled || memberId === undefined) return
    const formKey = latestDraft(memberId, prefix, Date.now())
    const opened =
      formKey !== undefined && reopen(formKey.slice(prefix.length).split(':'))
    removeOtherDrafts(memberId, prefix, opened ? formKey : undefined)
  }, [memberId, prefix, enabled])
}

// The same for a dialog that holds its own open state (a case's "Flytt", "Avlys"): on mount, a
// fresh draft under its form key opens it again (spec 0040, AC-4).
export function useDraftOpen(
  formKey: string,
  open: () => void,
  enabled = true,
): void {
  const memberId = useDraftMember()
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per form key; `open` is read as it is then
  useEffect(() => {
    if (!enabled || memberId === undefined) return
    const at = savedAtOf(readDraft(memberId, formKey))
    if (at !== undefined && !isExpired(at, Date.now())) open()
  }, [memberId, formKey, enabled])
}
