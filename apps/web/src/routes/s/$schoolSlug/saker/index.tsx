import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { RecordHint } from '#/features/cases/split-view'
import { pageHead } from '#/features/shell/page-head'

// The right pane with no record open (spec 0032, AC-16): one quiet line on desktop.
export const Route = createFileRoute('/s/$schoolSlug/saker/')({
  head: () => pageHead(m.nav_cases()),
  component: RecordHint,
})
