import { m } from '@gront-lys/i18n/messages'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { Timeline } from '@gront-lys/ui/timeline'
import type { AnyRouter } from '@tanstack/react-router'
import type { CasePageData, StaleData } from './actions'
import { actorName, caseErrorText, eventWords } from './case-words'
import { whenText } from './labels'

type WriteAnswer =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly error: string
      readonly stale?: StaleData
    }

// The lines written since the form loaded, for "Se endringene" (AC-13).
function NewerLines({
  page,
  stale,
}: {
  readonly page: CasePageData
  readonly stale: StaleData
}) {
  const names = { ...page.names, ...stale.names }
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{m.case_stale_heading()}</h3>
      <Timeline
        items={stale.lines.map((line) => ({
          id: line.id,
          meta: m.case_event_meta({
            when: whenText(line.at, page.now),
            who: actorName(line.actor, names),
          }),
          text: (
            <p className="whitespace-pre-wrap break-words">
              {eventWords(line, page.type, names)}
            </p>
          ),
        }))}
      />
    </div>
  )
}

// Turns a case write's answer into what `Section` shows. A stale answer reloads the page first,
// so the timeline shows the newer lines and the next save goes against the newer version,
// while the person's own input stays in the form (AC-13).
export async function saveAnswer(
  write: () => Promise<WriteAnswer>,
  { page, router }: { readonly page: CasePageData; readonly router: AnyRouter },
): Promise<SectionSaveResult> {
  try {
    const answer = await write()
    if (answer.ok) return { ok: true }
    const stale = answer.stale
    if (stale) {
      await router.invalidate()
      return {
        ok: false,
        kind: 'stale',
        renderTheirs: () => <NewerLines page={page} stale={stale} />,
      }
    }
    return { ok: false, kind: 'error', message: caseErrorText(answer.error) }
  } catch {
    return { ok: false, kind: 'error', message: m.case_error_failed() }
  }
}
