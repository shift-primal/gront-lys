import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { ChangeNoticePage } from '#/features/change-notice/notice-page'
import { getChangeNotice } from '#/features/change-notice/server'
import { printNoticeSchema } from '#/features/print/notice'
import { pageHead } from '#/features/shell/page-head'

// The change notice to Statens vegvesen (spec 0038). Anyone but the faglig leder gets the not
// found page (AC-1). `utskrift` is a refused letter PDF's notice (AC-18, spec 0036 AC-2), and
// `kopi` says it was a sent letter printed again (AC-19).
export const Route = createFileRoute('/s/$schoolSlug/skole/endringsmelding')({
  validateSearch: (raw: Record<string, unknown>) => {
    const utskrift = printNoticeSchema.safeParse(raw.utskrift)
    if (!utskrift.success) return {}
    return raw.kopi === 1 || raw.kopi === '1'
      ? { utskrift: utskrift.data, kopi: true }
      : { utskrift: utskrift.data }
  },
  head: () => pageHead(m.notice_title()),
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await getChangeNotice({ data: { slug: params.schoolSlug } })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: ChangeNotice,
})

function ChangeNotice() {
  const data = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  const { utskrift, kopi } = Route.useSearch()
  if (!data) return null
  return (
    <ChangeNoticePage
      schoolSlug={schoolSlug}
      data={data}
      notice={
        utskrift ? { notice: utskrift, reprint: kopi === true } : undefined
      }
    />
  )
}
