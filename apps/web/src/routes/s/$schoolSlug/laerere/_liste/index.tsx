import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageHead } from '#/features/shell/page-head'
import { TeacherHint } from '#/features/teachers/split-view'

// The faglig leder's teacher list (spec 0013) with no card open: the right pane holds one quiet line
// on desktop. Anyone else gets the not found page (AC-1).
export const Route = createFileRoute('/s/$schoolSlug/laerere/_liste/')({
  head: () => pageHead(m.teachers_title()),
  beforeLoad: ({ context }) => {
    if (context.school && context.school.role !== 'faglig_leder') {
      throw notFound()
    }
  },
  component: TeacherHint,
})
