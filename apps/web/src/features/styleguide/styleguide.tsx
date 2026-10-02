import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Icon } from '@gront-lys/ui/icon'
import { X } from '@gront-lys/ui/icons'
import { PageHeader } from '@gront-lys/ui/page-header'
import type { ReactNode } from 'react'

function Group({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 className="text-xl">{title}</h2>
      {children}
    </section>
  )
}

export function Styleguide() {
  return (
    <div data-styleguide className="flex flex-col gap-8">
      <PageHeader title={m.styleguide_title()} lead={m.styleguide_lead()} />
      <Group title={m.styleguide_buttons()}>
        <div className="flex flex-wrap gap-3">
          <Button>{m.styleguide_button_primary()}</Button>
          <Button variant="secondary">{m.styleguide_button_secondary()}</Button>
          <Button variant="ghost">{m.styleguide_button_ghost()}</Button>
          <Button variant="danger">{m.styleguide_button_danger()}</Button>
          <Button disabled>{m.styleguide_button_disabled()}</Button>
          <Button
            iconOnly
            variant="secondary"
            aria-label={m.styleguide_button_icon()}
          >
            <Icon icon={X} />
          </Button>
        </div>
      </Group>
    </div>
  )
}
