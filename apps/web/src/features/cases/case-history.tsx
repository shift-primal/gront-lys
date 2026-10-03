import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Timeline } from '@gront-lys/ui/timeline'
import { useState } from 'react'
import type { CasePageData, TimelineLine } from './actions'
import { actorName, eventWords } from './case-words'
import { whenText } from './labels'
import { caseByReference } from './server'

type Older = {
  readonly lines: readonly TimelineLine[]
  readonly names: CasePageData['names']
  readonly before: string | undefined
}

// "Historikk" (spec 0007, AC-9): newest first, 50 lines at a time, with "Vis eldre" for the rest.
// The page keys this by its newest line, so a reload starts again from the top.
export function CaseHistory({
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
  const names = { ...page.names, ...older.names }

  async function showOlder() {
    if (!older.before || busy) return
    setBusy(true)
    setFailure(undefined)
    try {
      const found = await caseByReference({
        data: {
          slug: schoolSlug,
          reference: page.reference,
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

  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-xl">{m.case_history_heading()}</h2>
      <Timeline
        items={[...page.events, ...older.lines].map((line) => ({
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
    </Card>
  )
}
