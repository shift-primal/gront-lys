import { createFileRoute, notFound } from '@tanstack/react-router'

// One avvik or TEA avvik as a printout (spec 0036, AC-1, AC-11): a native form posts here from
// the case's "Last ned PDF" dialog and the answer is the PDF itself. GET (and so HEAD) answers
// 405. A refusal that must not reveal the case falls through to the app's not found page.
export const Route = createFileRoute('/s/$schoolSlug/utskrift/sak/$reference')({
  server: {
    handlers: {
      GET: () =>
        new Response(null, { status: 405, headers: { allow: 'POST' } }),
      POST: async ({ request, params, next }) => {
        // Server only, loaded here so React PDF never reaches the client bundle.
        const { printRoute } = await import('#/features/print/route')
        const { printDeps } = await import('#/features/print/deps')
        const { casePrintSpec } = await import('#/features/print/case-spec')
        const answer = await printRoute(
          printDeps(),
          request,
          params.schoolSlug,
          casePrintSpec(params.reference),
        )
        return answer === 'not_found' ? next() : answer
      },
    },
  },
  loader: () => {
    throw notFound()
  },
  component: () => null,
})
