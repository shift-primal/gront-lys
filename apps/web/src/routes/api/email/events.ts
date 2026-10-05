import { createFileRoute } from '@tanstack/react-router'
import { serverContext } from '#/features/auth/server'
import { handleMailjetEvents } from '#/features/email/events'

// Mailjet's event callback (spec 0009, AC-6); the work is in `features/email/events.ts`.
export const Route = createFileRoute('/api/email/events')({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleMailjetEvents(request, serverContext().emailEvents),
    },
  },
})
