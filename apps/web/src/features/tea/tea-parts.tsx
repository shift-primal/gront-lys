import { teaOptionalParts, teaShortPath } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Callout } from '@gront-lys/ui/callout'
import { Panel } from '@gront-lys/ui/panel'
import type { CasePageData, DocumentData } from '#/features/cases/actions'

// A TEA deviation's optional parts on the case page (spec 0035, AC-6): "Årsak", "Varsling" and
// "Kontroll i TEA" show once saved, or once the viewer adds one under "Legg til"; a case still at
// an old step (`investigating`, `notifying`) shows the part that step needs. "Vurdering av
// meldingen" is no longer asked for, so it shows only when an older case saved it.

type PartKey = (typeof teaOptionalParts)[number]

const partDocs: Readonly<
  Record<PartKey, (page: CasePageData) => DocumentData<unknown> | undefined>
> = {
  investigation: (page) => page.teaInvestigation,
  notification: (page) => page.teaNotification,
  verification: (page) => page.teaVerification,
}

const partWords: Readonly<Record<PartKey, () => string>> = {
  investigation: m.tea_add_part_investigation,
  notification: m.tea_add_part_notification,
  verification: m.tea_add_part_verification,
}

function isPart(key: string): key is PartKey {
  return (teaOptionalParts as readonly string[]).includes(key)
}

// Whether the page shows a section of a TEA deviation; any other kind's sections always show.
export function teaSectionShown(
  page: CasePageData,
  key: string,
  added: readonly string[],
): boolean {
  if (page.type !== 'tea_deviation') return true
  if (key === 'triage') return page.teaTriage?.version !== undefined
  if (!isPart(key)) return true
  return (
    partDocs[key](page)?.version !== undefined ||
    added.includes(key) ||
    page.offered.moves.some((move) => move.missingSection === key)
  )
}

// The parts "Legg til" offers: the ones the viewer may write now and the page does not show yet.
export function teaAddableParts(
  page: CasePageData,
  added: readonly string[],
): readonly PartKey[] {
  if (page.type !== 'tea_deviation') return []
  return teaOptionalParts.filter(
    (key) =>
      partDocs[key](page)?.canSave === true &&
      !teaSectionShown(page, key, added),
  )
}

// The step bar (AC-1): the short path, plus an old step the case is still at.
export function teaRouteSteps(
  steps: readonly string[],
  current: string,
): readonly string[] {
  return steps.filter(
    (step) =>
      (teaShortPath as readonly string[]).includes(step) || step === current,
  )
}

// "Legg til" (AC-6): one button per part not on the page yet. The page shows the part and opens
// its form.
export function TeaAddParts({
  parts,
  onAdd,
}: {
  readonly parts: readonly PartKey[]
  readonly onAdd: (key: PartKey) => void
}) {
  if (parts.length === 0) return null
  return (
    <Panel label={m.tea_add_parts()} className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">{m.tea_add_parts_hint()}</p>
      <div className="flex flex-wrap gap-2">
        {parts.map((key) => (
          <Button key={key} variant="secondary" onClick={() => onAdd(key)}>
            {partWords[key]()}
          </Button>
        ))}
      </div>
    </Panel>
  )
}

const whyWords = {
  late: m.tea_suggest_why_late,
  svv_notice: m.tea_suggest_why_svv,
  repeat: m.tea_suggest_why_repeat,
  wrong_student: m.tea_suggest_why_student,
} as const

// "Vurder å legge til årsak" and "Vurder kontroll i TEA" (AC-6), above "Lukk", for whoever closes:
// fixed notes on the page, each with why.
export function TeaSuggestions({ page }: { readonly page: CasePageData }) {
  const { cause, check } = page.teaSuggestions ?? {}
  if (!cause && !check) return null
  return (
    <div className="flex flex-col gap-2">
      {cause ? (
        <Callout label={m.tea_suggest_cause()}>{whyWords[cause]()}</Callout>
      ) : null}
      {check ? (
        <Callout label={m.tea_suggest_check()}>{whyWords[check]()}</Callout>
      ) : null}
    </div>
  )
}
