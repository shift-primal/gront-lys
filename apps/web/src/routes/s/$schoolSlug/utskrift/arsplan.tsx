import { createFileRoute, notFound } from '@tanstack/react-router'

// The annual plan's printout (spec 0036, AC-1): a native form posts here and the answer is the
// PDF itself. GET (and so HEAD) answers 405. A refusal that must not reveal the plan falls
// through to the app's not found page, which is why the route has a loader and a component.
export const Route = createFileRoute('/s/$schoolSlug/utskrift/arsplan')({
  server: {
    handlers: {
      GET: () => methodNotAllowed(),
      POST: async ({ request, params, next }) => {
        // Server only, loaded here so React PDF never reaches the client bundle.
        const { printRoute } = await import('#/features/print/route')
        const { printDeps } = await import('#/features/print/deps')
        const { planPrintSpec } = await import('#/features/print/plan-spec')
        const answer = await printRoute(
          printDeps(),
          request,
          params.schoolSlug,
          planPrintSpec,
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

function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { allow: 'POST' } })
}
