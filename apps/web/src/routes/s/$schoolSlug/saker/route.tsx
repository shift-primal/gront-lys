import { sakerFilters } from '@gront-lys/core/cases'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { listSaker } from '#/features/cases/server'
import { splitSearch } from '#/features/cases/split-search'
import { SplitView } from '#/features/cases/split-view'
import { loadToday } from '#/features/inbox/load-today'
import { meetingFiltersOf } from '#/features/meetings/list-words'
import { listMeetings } from '#/features/meetings/server'

// Saker and the one case address beside it (spec 0032, AC-14, AC-16): `/saker` is the list,
// `/saker/$reference` the record, drawn beside the list `fra` names from 1024px. Opening a record
// keeps the list's search, so its loader is not run again for it; the list shows what it had
// while it revalidates after an action.
export const Route = createFileRoute('/s/$schoolSlug/saker')({
  validateSearch: splitSearch,
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const slug = params.schoolSlug
    const { search } = deps
    if (search.fra === 'i-dag') {
      return {
        source: 'i-dag' as const,
        today: await loadToday(slug, context.school.role),
      }
    }
    if (search.fra === 'moter') {
      const answer = await listMeetings({
        data: { slug, ...meetingFiltersOf(search) },
      })
      if (!answer.ok) throw notFound()
      return { source: 'moter' as const, list: answer.value }
    }
    const answer = await listSaker({
      data: { slug, ...sakerFilters.parse(search) },
    })
    if (!answer.ok) throw notFound()
    return { source: 'saker' as const, list: answer.value }
  },
  component: Saker,
})

function Saker() {
  const data = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!data) return null
  return <SplitView schoolSlug={schoolSlug} data={data} />
}
