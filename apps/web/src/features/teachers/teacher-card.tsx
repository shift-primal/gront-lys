import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { roleWord } from '#/features/people/words'
import type { TeacherCardView } from './actions'
import { ApprovalSection } from './approval-section'
import { AuthorisationSection } from './authorisation-section'
import {
  ContactSection,
  EmploymentSection,
  HealthSection,
  TeachingSection,
} from './card-sections'
import { CompetenceSection } from './competences'
import { DeputySection } from './deputy-section'
import { HealthDate } from './health-date'
import { day, periodText, statusWord } from './words'

// /s/<slug>/laerere/<memberId> and /s/<slug>/mitt-laererkort (spec 0013, AC-4, AC-5): who the
// person is, then one section at a time. The health date, the approval period and etterutdanning
// show only to the leader and the person (AC-7, spec 0023 AC-14).
export function TeacherCardPage({
  schoolSlug,
  card,
}: {
  readonly schoolSlug: string
  readonly card: TeacherCardView
}) {
  const status = statusWord(card.status)
  return (
    <div className="flex flex-col gap-6">
      {card.canList ? (
        <Link
          to="/s/$schoolSlug/laerere"
          params={{ schoolSlug }}
          className="self-start text-text underline underline-offset-2 visited:text-text"
        >
          {m.teachers_card_back()}
        </Link>
      ) : null}
      <PageHeader
        title={card.name}
        lead={roleWord(card.role)}
        actions={
          // "Meld TEA-avvik" with this teacher filled in (spec 0021, AC-2); the form names only
          // active teaching members, so a deactivated card has none.
          // "Planlegg hospitering" with this teacher as observed, for a leader (spec 0026, AC-2).
          card.deactivated ? undefined : (
            <>
              {card.plansHospitering ? (
                <Link
                  to="/s/$schoolSlug/hospitering/ny"
                  params={{ schoolSlug }}
                  search={{ laerer: card.memberId }}
                  className={cn(
                    buttonStyles({ variant: 'secondary' }),
                    'no-underline',
                  )}
                >
                  {m.hospitering_for_teacher()}
                </Link>
              ) : null}
              <Link
                to="/s/$schoolSlug/tea-avvik/ny"
                params={{ schoolSlug }}
                search={{ laerer: card.memberId }}
                className={cn(
                  buttonStyles({ variant: 'secondary' }),
                  'no-underline',
                )}
              >
                {m.tea_report_for_teacher()}
              </Link>
            </>
          )
        }
      />
      {card.deactivated ? (
        <InlineStatus tone="info">{m.teachers_card_deactivated()}</InlineStatus>
      ) : null}
      {card.reactivated ? (
        <InlineStatus tone="warning">
          {m.teachers_card_reactivated()}
        </InlineStatus>
      ) : null}
      <Card className="flex flex-col gap-4">
        <DescriptionList
          items={[
            {
              term: m.teachers_field_email(),
              detail: card.email ?? m.teachers_no_email(),
            },
            {
              term: m.teachers_field_mobile(),
              detail: card.profile.mobile ?? m.teachers_not_filled(),
            },
            {
              term: m.teachers_field_status(),
              detail: <Badge tone={status.tone}>{status.text}</Badge>,
            },
            {
              term: m.teachers_field_period(),
              detail: periodText(
                card.profile.employedFrom,
                card.profile.employedTo,
              ),
            },
            ...(card.showHealth
              ? [
                  {
                    term: m.teachers_field_period_ends(),
                    detail: card.approval?.period
                      ? day(card.approval.period.end)
                      : m.teachers_approval_none(),
                  },
                  {
                    term: m.teachers_field_health(),
                    detail: <HealthDate card={card} />,
                  },
                ]
              : []),
          ]}
        />
      </Card>
      <ContactSection schoolSlug={schoolSlug} card={card} />
      <EmploymentSection schoolSlug={schoolSlug} card={card} />
      {card.showHealth ? (
        <>
          <ApprovalSection schoolSlug={schoolSlug} card={card} />
          <HealthSection schoolSlug={schoolSlug} card={card} />
        </>
      ) : null}
      <TeachingSection schoolSlug={schoolSlug} card={card} />
      <AuthorisationSection schoolSlug={schoolSlug} card={card} />
      <DeputySection schoolSlug={schoolSlug} card={card} />
      <CompetenceSection schoolSlug={schoolSlug} card={card} />
    </div>
  )
}
