import {
  caseTypeOf,
  countdownView,
  meeting,
  minutesMissing,
  sectionPhase,
} from '@gront-lys/core/cases'
import { caseBadge } from '@gront-lys/core/inbox'
import { osloDay } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'
import { ActionBar } from '@gront-lys/ui/action-bar'
import { Badge } from '@gront-lys/ui/badge'
import { cn } from '@gront-lys/ui/cn'
import { FactsStrip } from '@gront-lys/ui/facts-strip'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronLeft } from '@gront-lys/ui/icons'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { PageHeader } from '@gront-lys/ui/page-header'
import { RouteLine } from '@gront-lys/ui/route-line'
import { SectionFold } from '@gront-lys/ui/section-block'
import { Link, useSearch } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  TeaCorrectionSection,
  TeaInvestigationSection,
  TeaNotificationSection,
  TeaVerificationSection,
} from '#/features/tea/step-sections'
import { TeaReportSection, TeaTriageSection } from '#/features/tea/tea-sections'
import type { CasePageData } from './actions'
import { CaseHistory } from './case-history'
import { badgeCode, countdownValue, dateLabel, kindOf } from './case-row'
import { caseBadgeWord, memberName, nextStepLine } from './case-words'
import { DescriptionSection } from './description-section'
import { EntriesSection } from './entries-section'
import { FactsSection } from './facts-section'
import { SendToControlButton } from './follow-up-control'
import {
  FollowUpDescriptionSection,
  SubtasksSection,
} from './follow-up-sections'
import { MoveHospiteringButton, PlanCount } from './hospitering-flow'
import {
  HospiteringPlanSection,
  HospiteringTextSection,
  JointClosingSection,
} from './hospitering-sections'
import { dayText, stepLabel, typeLabel } from './labels'
import { LinkedCases } from './linked-cases'
import {
  AgendaSection,
  LeaderNoteSection,
  MeetingPlanSection,
  MinutesSection,
} from './meeting-sections'
import { MinutesReceiptsSection } from './minutes-receipts'
import { MoreMenu } from './more-menu'
import { MoveButton, sectionAnchor } from './move-dialog'
import { PeopleSection } from './people-section'
import type { SplitSearch } from './split-search'
import {
  AssessmentSection,
  ConclusionSection,
  PartiesSection,
} from './work-sections'

// /s/<slug>/saker/AVV-<n> (spec 0007, AC-9 to AC-14; spec 0032, AC-16 to AC-18): the case as
// `readCase` lets the viewer see it, and exactly the moves and edits `offeredActions` lists, in the
// record shape: the kind badge, the title and the status chip; the facts strip (Frist or Dato,
// Ansvarlig, Steg); the route line; the one main action (`offered.moves[0]`, unless "Send til
// kontroll" is offered), sticky above the tab bar on a phone, with the other moves under it; the
// description; then the kind's sections as folds, the ones for the current step open; then
// "Ansvar og frist", "Personer" and "Koblede saker"; "Historikk" folded, last. The sections keep the
// order of spec 0018: "Hva det gjelder", "Fakta", "Uttalelser", "Parter", "Vurdering", "Konklusjon";
// a section the viewer cannot read is left out. A follow up shows "Beskrivelse", "Deloppgaver" and
// "Fremdrift" (spec 0019, AC-3), a meeting "Tid og sted", "Dagsorden", "Vedtak", "Referat" with
// "Lest av" (AC-11) and, for a leader of it, "Leders notat" (spec 0020, AC-4, AC-5). A TEA
// deviation shows its step sections in order, "Meldingen" to "Kontroll i TEA", then
// "Sluttrapport" (spec 0021, AC-4, AC-9). A hospitering shows "Planlegging", "Observasjon",
// "Refleksjon", "Faktiske rettelser", "Felles avslutning" and "Leders kommentar", each once its
// step has come (spec 0026, AC-3).
export function CasePage({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  // A TEA deviation registered afterwards shows "Etterregistrering", not red (spec 0021, AC-5).
  const badge = caseBadge(
    { stage: page.stage, dueOn: page.dueOn, backfill: page.teaBackfill },
    page.now,
  )
  const view = countdownView(
    {
      dueOn: page.dueOn,
      stage: page.stage,
      backfill: page.teaBackfill ?? false,
      minutesMissing:
        page.type === meeting.key &&
        minutesMissing(
          { stage: page.stage, dueOn: page.dueOn },
          osloDay(page.now),
        ),
    },
    page.now,
  )
  const [main, ...others] = page.offered.sendToControl
    ? [undefined, ...page.offered.moves]
    : page.offered.moves
  const hasAction = page.offered.sendToControl || main !== undefined
  const steps = Object.keys(caseTypeOf(page.type).steps)
    .filter((step) => step !== 'cancelled')
    .map((key) => ({ key, label: stepLabel(page.type, key) }))
  return (
    <div className={cn('flex flex-col gap-5', hasAction && 'pb-actionbar')}>
      <BackLink schoolSlug={schoolSlug} />
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <KindBadge
            kind={kindOf(page.type)}
            code={badgeCode(page.reference)}
          />
          <span className="text-sm text-text-muted">
            {typeLabel(page.type)}
          </span>
        </div>
        <PageHeader title={page.title} />
        <div>
          <Badge tone={badge.tone}>{caseBadgeWord(badge, page.type)}</Badge>
        </div>
      </div>
      <FactsStrip
        facts={[
          {
            label: dateLabel(page.type),
            value:
              page.dueOn ||
              page.stage === 'closed' ||
              page.stage === 'cancelled'
                ? countdownValue(view)
                : m.case_fact_none(),
            sub:
              page.dueOn && view.kind !== 'closed' && view.kind !== 'cancelled'
                ? dayText(page.dueOn, true)
                : undefined,
            tone:
              view.tone === 'warning' || view.tone === 'danger'
                ? view.tone
                : view.tone === 'muted'
                  ? 'muted'
                  : undefined,
          },
          {
            label: m.case_fact_owner(),
            value: memberName(page.names, page.ownerMemberId),
          },
          {
            label: m.case_fact_step(),
            value: stepLabel(page.type, page.step),
          },
        ]}
      />
      <RouteLine
        label={m.case_route_label()}
        steps={steps}
        current={page.stage === 'cancelled' ? undefined : page.step}
      />
      <p className="text-text-muted">{nextStepLine(page)}</p>
      {hasAction ? (
        <ActionBar>
          {page.offered.sendToControl ? (
            <SendToControlButton page={page} schoolSlug={schoolSlug} />
          ) : main ? (
            <MoveButton
              page={page}
              schoolSlug={schoolSlug}
              move={main}
              primary
            />
          ) : null}
        </ActionBar>
      ) : null}
      <div className="flex flex-wrap gap-3 empty:hidden">
        {others.map((move) =>
          move ? (
            <MoveButton
              key={move.to}
              page={page}
              schoolSlug={schoolSlug}
              move={move}
              primary={false}
            />
          ) : null,
        )}
        {page.canMoveHospitering ? (
          <MoveHospiteringButton page={page} schoolSlug={schoolSlug} />
        ) : null}
        <MoreMenu page={page} schoolSlug={schoolSlug} />
      </div>
      <PlanCount page={page} schoolSlug={schoolSlug} />
      <div className="flex flex-col">
        <SectionFold defaultOpen>
          <DescriptionSection page={page} schoolSlug={schoolSlug} />
        </SectionFold>
        {page.teaReport ? (
          <SectionAnchor page={page} sectionKey="report">
            <TeaReportSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.teaReport}
            />
          </SectionAnchor>
        ) : null}
        {page.teaTriage ? (
          <SectionAnchor page={page} sectionKey="triage">
            <TeaTriageSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.teaTriage}
            />
          </SectionAnchor>
        ) : null}
        {page.teaInvestigation ? (
          <SectionAnchor page={page} sectionKey="investigation">
            <TeaInvestigationSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.teaInvestigation}
            />
          </SectionAnchor>
        ) : null}
        {page.teaCorrection ? (
          <SectionAnchor page={page} sectionKey="correction">
            <TeaCorrectionSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.teaCorrection}
            />
          </SectionAnchor>
        ) : null}
        {page.teaNotification ? (
          <SectionAnchor page={page} sectionKey="notification">
            <TeaNotificationSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.teaNotification}
            />
          </SectionAnchor>
        ) : null}
        {page.teaVerification ? (
          <SectionAnchor page={page} sectionKey="verification">
            <TeaVerificationSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.teaVerification}
            />
          </SectionAnchor>
        ) : null}
        {page.meetingPlan ? (
          <SectionAnchor page={page} sectionKey="plan">
            <MeetingPlanSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.meetingPlan}
            />
          </SectionAnchor>
        ) : null}
        {page.agenda ? (
          <SectionAnchor page={page} sectionKey="agenda">
            <AgendaSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.agenda}
            />
          </SectionAnchor>
        ) : null}
        {page.hospiteringPlan ? (
          <SectionAnchor page={page} sectionKey="plan">
            <HospiteringPlanSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.hospiteringPlan}
            />
          </SectionAnchor>
        ) : null}
        {page.observation ? (
          <SectionAnchor page={page} sectionKey="observation">
            <HospiteringTextSection
              page={page}
              schoolSlug={schoolSlug}
              sectionKey="observation"
              doc={page.observation}
            />
          </SectionAnchor>
        ) : null}
        {page.reflection ? (
          <SectionAnchor page={page} sectionKey="reflection">
            <HospiteringTextSection
              page={page}
              schoolSlug={schoolSlug}
              sectionKey="reflection"
              doc={page.reflection}
            />
          </SectionAnchor>
        ) : null}
        {page.followUpDescription ? (
          <SectionAnchor page={page} sectionKey="description">
            <FollowUpDescriptionSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.followUpDescription}
            />
          </SectionAnchor>
        ) : null}
        {page.subtasks ? (
          <SectionAnchor page={page} sectionKey="subtasks">
            <SubtasksSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.subtasks}
            />
          </SectionAnchor>
        ) : null}
        {page.entrySections.map((section) => (
          <SectionAnchor key={section.key} page={page} sectionKey={section.key}>
            <EntriesSection
              page={page}
              schoolSlug={schoolSlug}
              section={section}
            />
          </SectionAnchor>
        ))}
        {page.minutes ? (
          <SectionAnchor page={page} sectionKey="minutes">
            <MinutesSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.minutes}
            />
          </SectionAnchor>
        ) : null}
        {page.receipts ? (
          <SectionFold defaultOpen={opensNow(page, 'minutes')}>
            <MinutesReceiptsSection
              page={page}
              schoolSlug={schoolSlug}
              receipts={page.receipts}
            />
          </SectionFold>
        ) : null}
        {page.jointClosing ? (
          <SectionAnchor page={page} sectionKey="joint_closing">
            <JointClosingSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.jointClosing}
            />
          </SectionAnchor>
        ) : null}
        {page.leaderComment ? (
          <SectionAnchor page={page} sectionKey="leader_comment">
            <HospiteringTextSection
              page={page}
              schoolSlug={schoolSlug}
              sectionKey="leader_comment"
              doc={page.leaderComment}
            />
          </SectionAnchor>
        ) : null}
        {page.leaderNote ? (
          <SectionAnchor page={page} sectionKey="leader_note">
            <LeaderNoteSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.leaderNote}
            />
          </SectionAnchor>
        ) : null}
        {page.parties ? (
          <SectionAnchor page={page} sectionKey="parties">
            <PartiesSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.parties}
            />
          </SectionAnchor>
        ) : null}
        {page.assessment ? (
          <SectionAnchor page={page} sectionKey="assessment">
            <AssessmentSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.assessment}
            />
          </SectionAnchor>
        ) : null}
        {page.conclusion ? (
          <SectionAnchor page={page} sectionKey="conclusion">
            <ConclusionSection
              page={page}
              schoolSlug={schoolSlug}
              doc={page.conclusion}
            />
          </SectionAnchor>
        ) : null}
        <SectionFold defaultOpen={false}>
          <FactsSection page={page} schoolSlug={schoolSlug} />
          <PeopleSection page={page} schoolSlug={schoolSlug} />
          <LinkedCases page={page} schoolSlug={schoolSlug} />
          <CaseHistory
            key={page.seenEventId ?? 'none'}
            page={page}
            schoolSlug={schoolSlug}
          />
        </SectionFold>
      </div>
    </div>
  )
}

// A section is open on load when it belongs to the current step (spec 0032, AC-17): its own steps
// for a kind that names them (TEA, hospitering), else every section while the case is open.
function opensNow(page: CasePageData, sectionKey: string): boolean {
  const phase = sectionPhase(caseTypeOf(page.type), sectionKey, page.step)
  if (phase !== undefined) return phase === 'open'
  return page.stage === 'new' || page.stage === 'in_progress'
}

// The phone's way back to the list the record was opened from (`fra`, AC-16), with its filters. On
// desktop that list sits beside the record.
function BackLink({ schoolSlug }: { readonly schoolSlug: string }) {
  const search: SplitSearch = useSearch({ strict: false })
  const className =
    '-ml-1.5 inline-flex min-h-11 items-center gap-1 self-start rounded-control px-1.5 font-medium text-text-muted no-underline lg:hidden'
  const content = (list: string) => (
    <>
      <Icon icon={ChevronLeft} />
      {list}
    </>
  )
  if (search.fra === 'i-dag') {
    return (
      <Link
        to="/s/$schoolSlug/i-dag"
        params={{ schoolSlug }}
        className={className}
      >
        {content(m.nav_today())}
      </Link>
    )
  }
  if (search.fra === 'moter') {
    const { fra: _, ...rest } = search
    return (
      <Link
        to="/s/$schoolSlug/moter"
        params={{ schoolSlug }}
        search={rest as never}
        className={className}
      >
        {content(m.nav_meetings())}
      </Link>
    )
  }
  return (
    <Link
      to="/s/$schoolSlug/saker"
      params={{ schoolSlug }}
      search={search}
      className={className}
    >
      {content(m.nav_cases())}
    </Link>
  )
}

// Where the move dialog's link lands (spec 0018, AC-11): focus moves here when it closes, and the
// fold around it opens.
function SectionAnchor({
  page,
  sectionKey,
  children,
}: {
  readonly page: CasePageData
  readonly sectionKey: string
  readonly children: ReactNode
}) {
  const [signal, setSignal] = useState(0)
  const anchor = useRef<HTMLDivElement>(null)
  // The move dialog sends focus here; the fold around the section opens for it.
  useEffect(() => {
    const element = anchor.current
    if (!element) return
    const open = (event: FocusEvent) => {
      if (event.target === element) setSignal((n) => n + 1)
    }
    element.addEventListener('focus', open)
    return () => element.removeEventListener('focus', open)
  }, [])
  return (
    <div
      ref={anchor}
      id={sectionAnchor(sectionKey)}
      tabIndex={-1}
      className="scroll-mt-6"
    >
      <SectionFold defaultOpen={opensNow(page, sectionKey)} openSignal={signal}>
        {children}
      </SectionFold>
    </div>
  )
}
