import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
import { Badge } from '@gront-lys/ui/badge'
import { buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { FactsStrip } from '@gront-lys/ui/facts-strip'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronLeft } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { SectionFold } from '@gront-lys/ui/section-block'
import { Link, useLocation, useSearch } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import { roleWord } from '#/features/people/words'
import type { PersonRowView } from '#/features/readiness/actions'
import { statusWord as readinessWord } from '#/features/readiness/words'
import type { TeacherCardView } from './actions'
import { ApprovalSection } from './approval-section'
import { AuthorisationSection } from './authorisation-section'
import { CardReadiness } from './card-readiness'
import {
  ContactSection,
  EmploymentSection,
  TeachingSection,
} from './card-sections'
import { CompetenceSection } from './competences'
import { DeputySection } from './deputy-section'
import type { TeacherListSearch } from './search'
import { day, statusWord } from './words'

// /s/<slug>/laerere/<memberId> and /s/<slug>/mitt-laererkort (spec 0013, AC-4, AC-5), in the record
// shape (spec 0032, AC-17): the initials, the name as `h1` and the status chip; a facts strip (role,
// classes, and when the approval period ends); the two shortcuts to Meld; then each section as a
// fold, closed, except the one a link points at (the readiness board's `#kompetanse` and the rest).
// The approval period and etterutdanning show only to the leader and the person (spec 0023, AC-14).
export function TeacherCardPage({
  schoolSlug,
  card,
  readiness,
}: {
  readonly schoolSlug: string
  readonly card: TeacherCardView
  // The board's row for this person, for the faglig leder; none when they have no gap.
  readonly readiness?: PersonRowView | undefined
}) {
  const status = statusWord(card.status)
  const classes = card.authorisations.current.map((row) => row.classCode)
  return (
    <div className="flex flex-col gap-5">
      {card.canList ? <BackLink schoolSlug={schoolSlug} /> : null}
      <div className="flex flex-col gap-2.5">
        <Avatar initials={initialsOf(card.name)} size="lg" />
        <PageHeader title={card.name} />
        {/* One chip that says where the card stands: a gap to fix outranks a plain "Aktiv". */}
        <div className="flex flex-wrap gap-2">
          {readiness && readiness.tone !== 'ok' && card.status === 'active' ? (
            <Badge tone={readiness.tone}>{readinessWord(readiness.tone)}</Badge>
          ) : (
            <Badge tone={status.tone}>{status.text}</Badge>
          )}
        </div>
      </div>
      <FactsStrip
        facts={[
          { label: m.teachers_fact_role(), value: roleWord(card.role) },
          {
            label: m.teachers_fact_classes(),
            value:
              classes.length > 0 ? classes.join(', ') : m.teachers_fact_none(),
          },
          ...(card.approval
            ? [
                {
                  label: m.teachers_fact_period(),
                  value: card.approval.period
                    ? day(card.approval.period.end)
                    : m.teachers_approval_none(),
                  // A teacher with no approval period may not teach on it: say so in colour too.
                  tone: card.approval.period ? undefined : ('warning' as const),
                },
              ]
            : []),
        ]}
      />
      {readiness ? (
        <CardReadiness schoolSlug={schoolSlug} person={readiness} />
      ) : null}
      {card.deactivated ? (
        <InlineStatus tone="info">{m.teachers_card_deactivated()}</InlineStatus>
      ) : null}
      {card.reactivated ? (
        <InlineStatus tone="warning">
          {m.teachers_card_reactivated()}
        </InlineStatus>
      ) : null}
      {
        // "Meld TEA-avvik" with this teacher filled in (spec 0021, AC-2); the form names only
        // active teaching members, so a deactivated card has none. "Planlegg hospitering" with
        // this teacher as observed, for a leader (spec 0026, AC-2).
        card.deactivated ? null : (
          <div className="flex flex-wrap gap-3">
            {card.plansHospitering ? (
              <Link
                to="/s/$schoolSlug/meld/hospitering"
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
              to="/s/$schoolSlug/meld/tea"
              params={{ schoolSlug }}
              search={{ laerer: card.memberId }}
              className={cn(
                buttonStyles({ variant: 'secondary' }),
                'no-underline',
              )}
            >
              {card.isSelf
                ? m.tea_report_for_self()
                : m.tea_report_for_teacher()}
            </Link>
          </div>
        )
      }
      <div className="flex flex-col">
        <CardFold>
          <ContactSection schoolSlug={schoolSlug} card={card} />
        </CardFold>
        <CardFold>
          <EmploymentSection schoolSlug={schoolSlug} card={card} />
        </CardFold>
        <CardFold anchor="godkjenning">
          <ApprovalSection schoolSlug={schoolSlug} card={card} />
        </CardFold>
        <CardFold>
          <TeachingSection schoolSlug={schoolSlug} card={card} />
        </CardFold>
        <CardFold anchor="klassegodkjenninger">
          <AuthorisationSection schoolSlug={schoolSlug} card={card} />
        </CardFold>
        <CardFold anchor="faglig-medansvarlig">
          <DeputySection schoolSlug={schoolSlug} card={card} />
        </CardFold>
        <CardFold anchor="kompetanse">
          <CompetenceSection schoolSlug={schoolSlug} card={card} />
        </CardFold>
      </div>
    </div>
  )
}

// A section, folded until the address points at it (`#kompetanse`, from the readiness board):
// opened after mount, since the server never sees the hash, then scrolled to.
function CardFold({
  anchor,
  children,
}: {
  readonly anchor?: string
  readonly children: ReactNode
}) {
  const hash = useLocation({ select: (location) => location.hash })
  const [signal, setSignal] = useState(0)
  useEffect(() => {
    if (!anchor || hash !== anchor) return
    setSignal((s) => s + 1)
    document.getElementById(anchor)?.scrollIntoView()
  }, [anchor, hash])
  return (
    <SectionFold defaultOpen={false} openSignal={signal}>
      {children}
    </SectionFold>
  )
}

// The phone's way back to the list, with its search; on desktop the list sits beside the card.
function BackLink({ schoolSlug }: { readonly schoolSlug: string }) {
  const search: TeacherListSearch = useSearch({ strict: false })
  return (
    <Link
      to="/s/$schoolSlug/laerere"
      params={{ schoolSlug }}
      search={search}
      className="-ml-1.5 inline-flex min-h-11 items-center gap-1 self-start rounded-control px-1.5 font-medium text-text-muted no-underline lg:hidden"
    >
      <Icon icon={ChevronLeft} />
      {m.teachers_title()}
    </Link>
  )
}
