import { createFileRoute } from '@tanstack/react-router'
import { m } from '@gront-lys/i18n/messages'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <main>
      <h1>{m.home_title()}</h1>
      <p>{m.home_lead()}</p>
    </main>
  )
}
