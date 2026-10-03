import { caseBadge } from '@gront-lys/core/inbox'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Card } from '@gront-lys/ui/card'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Timeline } from '@gront-lys/ui/timeline'
import { Link } from '@tanstack/react-router'
import type { CasePageData } from './actions'
import {
  actorName,
  caseBadgeWord,
  eventWords,
  memberName,
  nextStepLine,
} from './case-words'
import { dayText, severityLabel, typeLabel, whenText } from './labels'
import { MoveButton } from './move-dialog'

// /s/<slug>/sak/AVV-<n> (spec 0007, AC-9, AC-10): the case as `readCase` lets the viewer see it,
// and exactly the moves `offeredActions` lists.
export function CasePage({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const badge = caseBadge(page, page.now)
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label={m.case_breadcrumb_label()}>
        <ol className="flex flex-wrap gap-2 text-sm text-text-muted">
          <li>
            <Link to="/s/$schoolSlug/innboks" params={{ schoolSlug }}>
              {m.nav_inbox()}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page">
            {m.case_document_title({ reference: page.reference })}
          </li>
        </ol>
      </nav>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-control border border-border-control px-2 py-0.5 text-sm font-medium">
            {typeLabel(page.type)}
          </span>
          <Badge tone={badge.tone}>{caseBadgeWord(badge)}</Badge>
        </div>
        <PageHeader title={page.title} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          {page.description ? (
            <Card className="flex flex-col gap-3">
              <h2 className="text-xl">
                {m.case_section_deviation_description()}
              </h2>
              <p className="whitespace-pre-wrap break-words">
                {page.description.text || m.case_description_empty()}
              </p>
            </Card>
          ) : null}
          <Card className="flex flex-col gap-4">
            <h2 className="text-xl">{m.case_history_heading()}</h2>
            <Timeline
              items={page.events.map((line) => ({
                id: line.id,
                meta: m.case_event_meta({
                  when: whenText(line.at, page.now),
                  who: actorName(line.actor, page.names),
                }),
                text: (
                  <p className="whitespace-pre-wrap break-words">
                    {eventWords(line, page.type, page.names)}
                  </p>
                ),
              }))}
            />
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Card className="flex flex-col gap-3">
            <h2 className="text-xl">{m.case_next_heading()}</h2>
            <p>{nextStepLine(page)}</p>
            {page.offered.steps.length > 0 ? (
              <div className="flex flex-wrap gap-3">
                {page.offered.steps.map((to, index) => (
                  <MoveButton
                    key={to}
                    page={page}
                    schoolSlug={schoolSlug}
                    to={to}
                    primary={index === 0}
                  />
                ))}
              </div>
            ) : null}
          </Card>
          <Card className="flex flex-col gap-4">
            <h2 className="text-xl">{m.case_facts_heading()}</h2>
            <DescriptionList
              items={[
                {
                  term: m.case_fact_owner(),
                  detail: memberName(page.names, page.ownerMemberId),
                },
                {
                  term: m.case_fact_due(),
                  detail: page.dueOn
                    ? dayText(page.dueOn)
                    : m.case_fact_due_none(),
                },
                {
                  term: m.case_fact_severity(),
                  detail: severityLabel(page.severity),
                },
                {
                  term: m.case_fact_class(),
                  detail: page.classLabel ?? m.inbox_area_school(),
                },
                ...(page.created
                  ? [
                      {
                        term: m.case_fact_reported(),
                        detail: m.case_fact_reported_value({
                          name: actorName(page.created.actor, page.names),
                          when: whenText(page.created.at, page.now),
                        }),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>
        </div>
      </div>
    </div>
  )
}
