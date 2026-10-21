import {
  type InboxGroup,
  type InboxItem,
  inboxGroups,
} from '@gront-lys/core/inbox'
import type { ReadinessCounts } from '@gront-lys/core/readiness'
import { m } from '@gront-lys/i18n/messages'
import { Badge, toneIcons } from '@gront-lys/ui/badge'
import { buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Icon } from '@gront-lys/ui/icon'
import { IconTile } from '@gront-lys/ui/icon-tile'
import { Flag, Plus } from '@gront-lys/ui/icons'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { caseBadgeWord } from '#/features/cases/case-words'
import { typeLabel } from '#/features/cases/labels'
import type { PlanSummaryView } from '#/features/planning/actions'
import { PlanSummary } from '#/features/planning/summary'
import { ReadinessSummary } from '#/features/readiness/summary'
import {
  actionWord,
  groupCount,
  groupTones,
  groupWords,
  reasonWords,
} from './words'

const groupText = {
  danger: 'text-danger',
  warning: 'text-warning',
  info: 'text-info',
  neutral: 'text-text',
  ok: 'text-ok',
} as const

// /s/<slug>/innboks (spec 0007, AC-3 to AC-6): the items in four groups, each shown only when it
// has items, under an H2 with its count.
export function InboxPage({
  schoolSlug,
  items,
  now,
  readiness,
  plan,
  createsFollowUps,
  createsMeetings,
  createsHospitering,
}: {
  readonly schoolSlug: string
  readonly items: readonly InboxItem[]
  readonly now: Date
  readonly readiness: ReadinessCounts | undefined
  readonly plan: PlanSummaryView | undefined
  readonly createsFollowUps: boolean
  readonly createsMeetings: boolean
  readonly createsHospitering: boolean
}) {
  const report = (variant: 'primary' | 'secondary') => (
    <Link
      to="/s/$schoolSlug/meld-avvik"
      params={{ schoolSlug }}
      className={cn(buttonStyles({ variant }), 'no-underline')}
    >
      <Icon icon={Plus} />
      {m.nav_report()}
    </Link>
  )
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={m.inbox_title()}
        lead={m.inbox_lead()}
        actions={
          <>
            {createsFollowUps ? (
              <Link
                to="/s/$schoolSlug/tiltak/ny"
                params={{ schoolSlug }}
                className={cn(
                  buttonStyles({ variant: 'secondary' }),
                  'no-underline',
                )}
              >
                <Icon icon={Plus} />
                {m.follow_up_new()}
              </Link>
            ) : null}
            {/* Every role reports a TEA deviation (spec 0021, AC-2). */}
            <Link
              to="/s/$schoolSlug/tea-avvik/ny"
              params={{ schoolSlug }}
              className={cn(
                buttonStyles({ variant: 'secondary' }),
                'no-underline',
              )}
            >
              <Icon icon={Plus} />
              {m.tea_report_new()}
            </Link>
            {createsMeetings ? (
              <Link
                to="/s/$schoolSlug/moter/ny"
                params={{ schoolSlug }}
                className={cn(
                  buttonStyles({ variant: 'secondary' }),
                  'no-underline',
                )}
              >
                <Icon icon={Plus} />
                {m.meeting_new()}
              </Link>
            ) : null}
            {createsHospitering ? (
              <Link
                to="/s/$schoolSlug/hospitering/ny"
                params={{ schoolSlug }}
                className={cn(
                  buttonStyles({ variant: 'secondary' }),
                  'no-underline',
                )}
              >
                <Icon icon={Plus} />
                {m.hospitering_new()}
              </Link>
            ) : null}
            {report('secondary')}
          </>
        }
      />
      {readiness ? (
        <ReadinessSummary schoolSlug={schoolSlug} counts={readiness} />
      ) : null}
      {plan ? <PlanSummary schoolSlug={schoolSlug} summary={plan} /> : null}
      {items.length === 0 ? (
        <EmptyState
          heading={m.inbox_empty_heading()}
          text={m.inbox_empty_text()}
          action={report('primary')}
        />
      ) : (
        inboxGroups.map((group) => (
          <Group
            key={group}
            group={group}
            items={items.filter((item) => item.group === group)}
            schoolSlug={schoolSlug}
            now={now}
          />
        ))
      )}
    </div>
  )
}

function Group({
  group,
  items,
  schoolSlug,
  now,
}: {
  readonly group: InboxGroup
  readonly items: readonly InboxItem[]
  readonly schoolSlug: string
  readonly now: Date
}) {
  if (items.length === 0) return null
  const tone = groupTones[group]
  const headingId = `inbox-group-${group}`
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2
        id={headingId}
        className={cn(
          'flex items-center gap-2 text-base font-semibold',
          groupText[tone],
        )}
      >
        <Icon icon={toneIcons[tone]} />
        {groupWords[group]()}
        <span className="font-normal text-text-muted">
          {groupCount(items.length)}
        </span>
      </h2>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.caseId}>
            <Row item={item} schoolSlug={schoolSlug} now={now} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Row({
  item,
  schoolSlug,
  now,
}: {
  readonly item: InboxItem
  readonly schoolSlug: string
  readonly now: Date
}) {
  const params = { schoolSlug, reference: item.reference }
  const action = actionWord(item.action)
  return (
    <Card className="flex flex-wrap items-start gap-3">
      <IconTile icon={Flag} />
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <p className="text-sm text-text-muted">
          {m.inbox_kind_area({
            kind: typeLabel(item.kind),
            area: item.classLabel ?? m.inbox_area_school(),
          })}
        </p>
        <Link
          to="/s/$schoolSlug/sak/$reference"
          params={params}
          className="font-semibold text-text no-underline visited:text-text hover:underline"
        >
          {item.title}
        </Link>
        <p className="text-sm text-text-muted">
          {reasonWords(item.reason, now, item.kind)}
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
        <Badge tone={item.badge.tone}>
          {caseBadgeWord(item.badge, item.kind)}
        </Badge>
        <Link
          to="/s/$schoolSlug/sak/$reference"
          params={params}
          aria-label={m.inbox_action_label({ action, title: item.title })}
          className={cn(buttonStyles({ variant: 'secondary' }), 'no-underline')}
        >
          {action}
        </Link>
      </div>
    </Card>
  )
}
