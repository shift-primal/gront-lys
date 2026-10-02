import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'

export function Home() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={m.home_title()} lead={m.home_lead()} />
      <section className="max-w-text rounded-card border border-border bg-surface p-6 shadow-popover">
        <p>{m.home_note()}</p>
      </section>
    </div>
  )
}
