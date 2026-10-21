import { caseBadge } from '@gront-lys/core/inbox'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Card } from '@gront-lys/ui/card'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import {
  TeaCorrectionSection,
  TeaInvestigationSection,
  TeaNotificationSection,
  TeaVerificationSection,
} from '#/features/tea/step-sections'
import { TeaReportSection, TeaTriageSection } from '#/features/tea/tea-sections'
import type { CasePageData } from './actions'
import { CaseHistory } from './case-history'
import { caseBadgeWord, nextStepLine } from './case-words'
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
import { typeLabel } from './labels'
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
import {
  AssessmentSection,
  ConclusionSection,
  PartiesSection,
} from './work-sections'

// /s/<slug>/sak/AVV-<n> (spec 0007, AC-9 to AC-14): the case as `readCase` lets the viewer see
// it, and exactly the moves and edits `offeredActions` lists. The sections in the order of spec
// 0018: "Hva det gjelder", "Fakta", "Uttalelser", "Parter", "Vurdering", "Konklusjon", then
// "Historikk"; a section the viewer cannot read is left out. A follow up shows "Beskrivelse",
// "Deloppgaver" and "Fremdrift" (spec 0019, AC-3), a meeting "Tid og sted", "Dagsorden", "Vedtak",
// "Referat" with "Lest av" (AC-11) and, for a leader of it, "Leders notat" (spec 0020, AC-4, AC-5).
// A TEA deviation shows its step sections in order, "Meldingen" to "Kontroll i TEA", then
// "Sluttrapport" among the entries sections (spec 0021, AC-4, AC-9). A hospitering shows
// "Planlegging", "Observasjon", "Refleksjon", "Faktiske rettelser", "Felles avslutning" and "Leders
// kommentar", each once its step has come (spec 0026, AC-3). "Koblede saker" closes the side
// column on every type (spec 0019, AC-11).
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
          <Badge tone={badge.tone}>{caseBadgeWord(badge, page.type)}</Badge>
        </div>
        <PageHeader title={page.title} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <DescriptionSection page={page} schoolSlug={schoolSlug} />
          {page.teaReport ? (
            <SectionAnchor sectionKey="report">
              <TeaReportSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.teaReport}
              />
            </SectionAnchor>
          ) : null}
          {page.teaTriage ? (
            <SectionAnchor sectionKey="triage">
              <TeaTriageSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.teaTriage}
              />
            </SectionAnchor>
          ) : null}
          {page.teaInvestigation ? (
            <SectionAnchor sectionKey="investigation">
              <TeaInvestigationSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.teaInvestigation}
              />
            </SectionAnchor>
          ) : null}
          {page.teaCorrection ? (
            <SectionAnchor sectionKey="correction">
              <TeaCorrectionSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.teaCorrection}
              />
            </SectionAnchor>
          ) : null}
          {page.teaNotification ? (
            <SectionAnchor sectionKey="notification">
              <TeaNotificationSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.teaNotification}
              />
            </SectionAnchor>
          ) : null}
          {page.teaVerification ? (
            <SectionAnchor sectionKey="verification">
              <TeaVerificationSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.teaVerification}
              />
            </SectionAnchor>
          ) : null}
          {page.meetingPlan ? (
            <SectionAnchor sectionKey="plan">
              <MeetingPlanSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.meetingPlan}
              />
            </SectionAnchor>
          ) : null}
          {page.agenda ? (
            <SectionAnchor sectionKey="agenda">
              <AgendaSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.agenda}
              />
            </SectionAnchor>
          ) : null}
          {page.hospiteringPlan ? (
            <SectionAnchor sectionKey="plan">
              <HospiteringPlanSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.hospiteringPlan}
              />
            </SectionAnchor>
          ) : null}
          {page.observation ? (
            <SectionAnchor sectionKey="observation">
              <HospiteringTextSection
                page={page}
                schoolSlug={schoolSlug}
                sectionKey="observation"
                doc={page.observation}
              />
            </SectionAnchor>
          ) : null}
          {page.reflection ? (
            <SectionAnchor sectionKey="reflection">
              <HospiteringTextSection
                page={page}
                schoolSlug={schoolSlug}
                sectionKey="reflection"
                doc={page.reflection}
              />
            </SectionAnchor>
          ) : null}
          {page.followUpDescription ? (
            <SectionAnchor sectionKey="description">
              <FollowUpDescriptionSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.followUpDescription}
              />
            </SectionAnchor>
          ) : null}
          {page.subtasks ? (
            <SectionAnchor sectionKey="subtasks">
              <SubtasksSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.subtasks}
              />
            </SectionAnchor>
          ) : null}
          {page.entrySections.map((section) => (
            <SectionAnchor key={section.key} sectionKey={section.key}>
              <EntriesSection
                page={page}
                schoolSlug={schoolSlug}
                section={section}
              />
            </SectionAnchor>
          ))}
          {page.minutes ? (
            <SectionAnchor sectionKey="minutes">
              <MinutesSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.minutes}
              />
            </SectionAnchor>
          ) : null}
          {page.receipts ? (
            <MinutesReceiptsSection
              page={page}
              schoolSlug={schoolSlug}
              receipts={page.receipts}
            />
          ) : null}
          {page.jointClosing ? (
            <SectionAnchor sectionKey="joint_closing">
              <JointClosingSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.jointClosing}
              />
            </SectionAnchor>
          ) : null}
          {page.leaderComment ? (
            <SectionAnchor sectionKey="leader_comment">
              <HospiteringTextSection
                page={page}
                schoolSlug={schoolSlug}
                sectionKey="leader_comment"
                doc={page.leaderComment}
              />
            </SectionAnchor>
          ) : null}
          {page.leaderNote ? (
            <SectionAnchor sectionKey="leader_note">
              <LeaderNoteSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.leaderNote}
              />
            </SectionAnchor>
          ) : null}
          {page.parties ? (
            <SectionAnchor sectionKey="parties">
              <PartiesSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.parties}
              />
            </SectionAnchor>
          ) : null}
          {page.assessment ? (
            <SectionAnchor sectionKey="assessment">
              <AssessmentSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.assessment}
              />
            </SectionAnchor>
          ) : null}
          {page.conclusion ? (
            <SectionAnchor sectionKey="conclusion">
              <ConclusionSection
                page={page}
                schoolSlug={schoolSlug}
                doc={page.conclusion}
              />
            </SectionAnchor>
          ) : null}
          <CaseHistory
            key={page.seenEventId ?? 'none'}
            page={page}
            schoolSlug={schoolSlug}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Card className="flex flex-col gap-3">
            <h2 className="text-xl">{m.case_next_heading()}</h2>
            <p>{nextStepLine(page)}</p>
            <PlanCount page={page} schoolSlug={schoolSlug} />
            <div className="flex flex-wrap gap-3">
              <SendToControlButton page={page} schoolSlug={schoolSlug} />
              {page.offered.moves.map((move, index) => (
                <MoveButton
                  key={move.to}
                  page={page}
                  schoolSlug={schoolSlug}
                  move={move}
                  primary={index === 0 && !page.offered.sendToControl}
                />
              ))}
              {page.canMoveHospitering ? (
                <MoveHospiteringButton page={page} schoolSlug={schoolSlug} />
              ) : null}
              <MoreMenu page={page} schoolSlug={schoolSlug} />
            </div>
          </Card>
          <FactsSection page={page} schoolSlug={schoolSlug} />
          <PeopleSection page={page} schoolSlug={schoolSlug} />
          <LinkedCases page={page} schoolSlug={schoolSlug} />
        </div>
      </div>
    </div>
  )
}

// Where the move dialog's link lands (spec 0018, AC-11): focus moves here when it closes.
function SectionAnchor({
  sectionKey,
  children,
}: {
  readonly sectionKey: string
  readonly children: ReactNode
}) {
  return (
    <div id={sectionAnchor(sectionKey)} tabIndex={-1} className="scroll-mt-6">
      {children}
    </div>
  )
}
