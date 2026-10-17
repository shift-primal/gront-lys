import type { CaseLinkRow } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { Icon } from '@gront-lys/ui/icon'
import { Plus } from '@gront-lys/ui/icons'
import { Link } from '@tanstack/react-router'
import { useId } from 'react'
import type { CasePageData } from './actions'
import { stepLabel, typeLabel } from './labels'

type Group = {
  readonly key: string
  readonly heading: () => string
  readonly picks: (link: CaseLinkRow) => boolean
}

// "Laget fra" lists the `created_from` links from this case, "Tiltak laget herfra" those
// pointing to it (spec 0019, AC-11); `related` (#27) has its own group.
const groups: readonly Group[] = [
  {
    key: 'created_from',
    heading: () => m.case_links_created_from(),
    picks: (l) => l.kind === 'created_from' && l.direction === 'outgoing',
  },
  {
    key: 'spawned',
    heading: () => m.case_links_spawned(),
    picks: (l) => l.kind === 'created_from' && l.direction === 'incoming',
  },
  {
    key: 'related',
    heading: () => m.case_links_related(),
    picks: (l) => l.kind === 'related',
  },
]

// "Koblede saker" on every case page (spec 0019, AC-11): the linked cases the viewer can see,
// each with its reference, type, title and status. A link to a case they cannot see never
// reaches the page, and nothing here counts links.
export function LinkedCases({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const titleId = useId()
  const shown = groups
    .map((group) => ({ group, links: page.links.filter(group.picks) }))
    .filter(({ links }) => links.length > 0)
  return (
    <Card
      role="region"
      aria-labelledby={titleId}
      className="flex flex-col gap-4"
    >
      <h2 id={titleId} className="text-xl">
        {m.case_links_heading()}
      </h2>
      {shown.length === 0 ? <p>{m.case_links_none()}</p> : null}
      {shown.map(({ group, links }) => (
        <section
          key={group.key}
          aria-labelledby={`${titleId}-${group.key}`}
          className="flex flex-col gap-2"
        >
          <h3 id={`${titleId}-${group.key}`} className="font-medium">
            {group.heading()}
          </h3>
          <ul className="flex flex-col gap-3">
            {links.map((link) => (
              <li key={link.caseId} className="flex min-w-0 flex-col gap-0.5">
                <span>
                  <Link
                    to="/s/$schoolSlug/sak/$reference"
                    params={{ schoolSlug, reference: link.reference }}
                    className="font-medium"
                  >
                    {link.reference}
                  </Link>
                  <span className="text-text-muted">
                    {' · '}
                    {typeLabel(link.type)}
                  </span>
                </span>
                <span className="break-words">{link.title}</span>
                <span className="text-sm text-text-muted">
                  {m.case_links_status({
                    step: stepLabel(link.type, link.step),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Card>
  )
}

// "Opprett tiltak" (spec 0019, AC-10): to "Nytt tiltak" with this case as its source, only when
// `canSpawn` says the viewer leads it and may create follow ups.
export function SpawnFollowUpLink({
  page,
  schoolSlug,
  variant = 'secondary',
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly variant?: 'primary' | 'secondary'
}) {
  if (!page.canSpawn) return null
  return (
    <Link
      to="/s/$schoolSlug/tiltak/ny"
      params={{ schoolSlug }}
      search={{ fra: page.caseId }}
      className={cn(buttonStyles({ variant }), 'no-underline')}
    >
      <Icon icon={Plus} />
      {m.case_spawn_follow_up()}
    </Link>
  )
}
