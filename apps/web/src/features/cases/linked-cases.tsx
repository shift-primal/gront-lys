import { caseTypeKeys } from '@gront-lys/core/cases'
import type { CaseLinkRow } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { Icon } from '@gront-lys/ui/icon'
import { Calendar, Plus } from '@gront-lys/ui/icons'
import { Link } from '@tanstack/react-router'
import { useId } from 'react'
import type { CasePageData } from './actions'
import { stepLabel, typeGroupLabels, typeLabel } from './labels'

// How a linked case relates to this one: the case this one was made from ("Laget fra"), one made
// from this one ("Laget herfra"), or a related case (#27).
function relationWord(link: CaseLinkRow): string {
  if (link.kind === 'related') return m.case_links_related()
  return link.direction === 'outgoing'
    ? m.case_links_created_from()
    : m.case_links_spawned()
}

// The groups in the registry's order of types, so "Avvik" comes before "Tiltak" and "Møter".
function groupsOf(links: readonly CaseLinkRow[]): readonly {
  readonly type: string
  readonly links: readonly CaseLinkRow[]
}[] {
  const known = caseTypeKeys as readonly string[]
  const types = [...new Set(links.map((l) => l.type))].sort(
    (a, b) => known.indexOf(a) - known.indexOf(b),
  )
  return types.map((type) => ({
    type,
    links: links.filter((l) => l.type === type),
  }))
}

// "Koblede saker" on every case page (spec 0019, AC-11), grouped by the other case's type (spec
// 0020, AC-13): the linked cases the viewer can see, each with its reference, how it relates to
// this case, its title and status. A link to a case they cannot see never reaches the page, and
// nothing here counts links.
export function LinkedCases({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const titleId = useId()
  const shown = groupsOf(page.links)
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
      {shown.map(({ type, links }) => (
        <section
          key={type}
          aria-labelledby={`${titleId}-${type}`}
          className="flex flex-col gap-2"
        >
          <h3 id={`${titleId}-${type}`} className="font-medium">
            {typeGroupLabels[type]?.() ?? typeLabel(type)}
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
                    {relationWord(link)}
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

// "Ta opp i møte" (spec 0020, AC-13): to "Nytt møte" with this deviation as its source, only when
// `canSpawn` says the viewer leads it and may create meetings.
export function EscalateMeetingLink({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  if (!page.canEscalate) return null
  return (
    <Link
      to="/s/$schoolSlug/moter/ny"
      params={{ schoolSlug }}
      search={{ fra: page.caseId }}
      className={cn(buttonStyles({ variant: 'secondary' }), 'no-underline')}
    >
      <Icon icon={Calendar} />
      {m.case_escalate_meeting()}
    </Link>
  )
}
