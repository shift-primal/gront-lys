import { createFileRoute, notFound } from '@tanstack/react-router'

// The approvals matrix as a printout (spec 0036, AC-1, AC-14): a native form posts here from
// Godkjenninger and the answer is the PDF itself. GET (and so HEAD) answers 405. A refusal falls
// through to the app's not found page.
export const Route = createFileRoute('/s/$schoolSlug/utskrift/godkjenninger')({
  server: {
    handlers: {
      GET: () =>
        new Response(null, { status: 405, headers: { allow: 'POST' } }),
      POST: async ({ request, params, next }) => {
        // Server only, loaded here so React PDF never reaches the client bundle.
        const { printRoute } = await import('#/features/print/route')
        const { printDeps } = await import('#/features/print/deps')
        const { approvalsPrintSpec } = await import(
          '#/features/print/approvals-spec'
        )
        const answer = await printRoute(
          printDeps(),
          request,
          params.schoolSlug,
          approvalsPrintSpec,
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
