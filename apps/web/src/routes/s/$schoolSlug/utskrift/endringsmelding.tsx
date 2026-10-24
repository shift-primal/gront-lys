import { createFileRoute, notFound } from '@tanstack/react-router'

// The change notice letter as a printout (spec 0038, AC-18, AC-19): a native form posts here from
// "Endringsmelding" and the answer is the PDF itself. GET (and so HEAD) answers 405. A refusal
// falls through to the app's not found page.
export const Route = createFileRoute('/s/$schoolSlug/utskrift/endringsmelding')(
  {
    server: {
      handlers: {
        GET: () =>
          new Response(null, { status: 405, headers: { allow: 'POST' } }),
        POST: async ({ request, params, next }) => {
          // Server only, loaded here so React PDF never reaches the client bundle.
          const { printRoute } = await import('#/features/print/route')
          const { printDeps } = await import('#/features/print/deps')
          const { noticePrintSpec } = await import(
            '#/features/print/notice-spec'
          )
          const answer = await printRoute(
            printDeps(),
            request,
            params.schoolSlug,
            noticePrintSpec,
          )
          return answer === 'not_found' ? next() : answer
        },
      },
    },
    loader: () => {
      throw notFound()
    },
    component: () => null,
  },
)
