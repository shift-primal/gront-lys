import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Timeline } from '@gront-lys/ui/timeline'
import { useState } from 'react'
import type { CasePageData, TimelineLine } from './actions'
import { actorName, eventWords } from './case-words'
import { whenText } from './labels'
import { RedactDialog, RedactedNote } from './redact-dialog'
import { olderCaseLines } from './server'

type Older = {
  readonly lines: readonly TimelineLine[]
  readonly names: CasePageData['names']
  readonly before: string | undefined
}

// "Historikk" (spec 0007, AC-9): newest first, 50 lines at a time, with "Vis eldre" for the rest.
// The lines are keyed by the newest one, so a reload starts again from the top; the block around
// them is not, so a fold opened stays open after a save (spec 0032, AC-17).
export function CaseHistory({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  return (
    <SectionBlock title={m.case_history_heading()}>
      <HistoryLines
        key={page.seenEventId ?? 'none'}
        page={page}
        schoolSlug={schoolSlug}
      />
    </SectionBlock>
  )
}

function HistoryLines({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const [older, setOlder] = useState<Older>({
    lines: [],
    names: {},
    before: page.olderBeforeEventId,
  })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  // The line "Fjern innhold" was pressed on (spec 0024, AC-2).
  const [redacting, setRedacting] = useState<string | undefined>()
  const names = { ...page.names, ...older.names }

  async function showOlder() {
    if (!older.before || busy) return
    setBusy(true)
    setFailure(undefined)
    try {
      const found = await olderCaseLines({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          beforeEventId: older.before,
        },
      })
      if (!found.ok) {
        setFailure(m.case_history_older_failed())
        return
      }
      setOlder((current) => ({
        lines: [...current.lines, ...found.value.events],
        names: { ...current.names, ...found.value.names },
        before: found.value.olderBeforeEventId,
      }))
    } catch {
      setFailure(m.case_history_older_failed())
    } finally {
      setBusy(false)
    }
  }

  const lines = [...page.events, ...older.lines]
  // A case and its first description are written in one change, so they share a time.
  const createdAt = lines.find((line) => line.kind === 'created')?.at.getTime()

  return (
    <>
      <Timeline
        items={lines.map((line) => ({
          id: line.id,
          meta: m.case_event_meta({
            when: whenText(line.at, page.now),
            who: actorName(line.actor, names),
          }),
          text: (
            <div className="flex flex-col gap-1">
              <p className="whitespace-pre-wrap break-words">
                {eventWords(
                  line,
                  page.type,
                  names,
                  line.sectionKey === 'description' &&
                    line.at.getTime() === createdAt,
                )}
              </p>
              {line.redaction ? (
                <RedactedNote
                  redaction={line.redaction}
                  page={page}
                  names={names}
                />
              ) : null}
              {page.canRedact && line.redactable ? (
                <div>
                  <Button variant="ghost" onClick={() => setRedacting(line.id)}>
                    {m.case_redact()}
                  </Button>
                </div>
              ) : null}
            </div>
          ),
        }))}
      />
      {older.before ? (
        <div>
          <Button
            variant="secondary"
            onClick={() => void showOlder()}
            disabled={busy}
          >
            {busy ? m.case_history_older_busy() : m.case_history_older()}
          </Button>
        </div>
      ) : null}
      <InlineStatus tone="danger">{failure}</InlineStatus>
      {page.canRedact ? (
        <RedactDialog
          eventId={redacting}
          onClose={() => setRedacting(undefined)}
          // "Vis eldre" lines are this card's own; load them again for the redacted one.
          onRedacted={() =>
            setOlder({ lines: [], names: {}, before: page.olderBeforeEventId })
          }
          page={page}
          schoolSlug={schoolSlug}
        />
      ) : null}
    </>
  )
}
