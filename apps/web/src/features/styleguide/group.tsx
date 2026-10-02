import type { ReactNode } from 'react'

export function Group({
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
