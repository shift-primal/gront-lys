import type { AnyFormApi } from '@tanstack/react-form'
import { draftKeys } from '#/features/drafts/keys'
import { type DraftState, useDraft } from '#/features/drafts/use-draft'
import { useDraftOpen } from '#/features/drafts/use-draft-reopen'
import type { CasePageData } from './actions'

// What a case section's save is checked against (spec 0003): the section's version and the
// newest line the page had seen, as they were when the text was typed.
export type CaseBase = {
  readonly version: number | undefined
  readonly seenEventId: string | undefined
}

// A case section's draft (spec 0040, AC-1, AC-2, AC-6), only while the person may save it
// (AC-10).
export function useCaseSectionDraft({
  page,
  section,
  form,
  version,
  enabled,
}: {
  readonly page: CasePageData
  readonly section: string
  readonly form: AnyFormApi
  readonly version: number | undefined
  readonly enabled: boolean
}): DraftState<CaseBase> {
  return useDraft<CaseBase>({
    formKey: draftKeys.caseSection(page.caseId, section),
    form,
    base: { version, seenEventId: page.seenEventId },
    enabled,
  })
}

// A case dialog that holds its own open state ("Flytt", "Avlys", "Fjern innhold"): kept while
// open, and on load a draft opens it again (spec 0040, AC-4). Closing it drops the draft.
export function useCaseDialogDraft<B>({
  page,
  dialog,
  form,
  open,
  onOpen,
  base,
  onRestore,
  enabled = true,
}: {
  readonly page: CasePageData
  readonly dialog: string
  readonly form: AnyFormApi
  readonly open: boolean
  readonly onOpen: () => void
  readonly base?: B
  readonly onRestore?: (base: B) => void
  readonly enabled?: boolean
}): DraftState<B> {
  const formKey = draftKeys.caseDialog(page.caseId, dialog)
  useDraftOpen(formKey, onOpen, enabled)
  return useDraft<B>({
    formKey,
    form,
    base,
    enabled: enabled && open,
    onRestore,
  })
}
