import type { AnyFormApi } from '@tanstack/react-form'
import { draftKeys } from '#/features/drafts/keys'
import { type DraftState, useDraft } from '#/features/drafts/use-draft'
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
