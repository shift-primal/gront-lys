import {
  type CountdownView,
  caseTypeOf,
  countdownView,
  meeting,
  minutesMissing,
  type Severity,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'
import { ActionBar } from '@gront-lys/ui/action-bar'
import { Badge, type BadgeTone } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { type Fact, FactsStrip } from '@gront-lys/ui/facts-strip'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronLeft } from '@gront-lys/ui/icons'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { PageHeader } from '@gront-lys/ui/page-header'
import { RouteLine } from '@gront-lys/ui/route-line'
import { SectionFold } from '@gront-lys/ui/section-block'
import { Link, useSearch } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { PrintNotice } from '#/features/print/notice'
import { teaDeadlineFact } from '#/features/tea/deadline'
import { StartCorrectionButton } from '#/features/tea/start-correction'
import {
  TeaCorrectionSection,
  TeaInvestigationSection,
  TeaNotificationSection,
  TeaVerificationSection,
} from '#/features/tea/step-sections'
import {
  TeaAddParts,
  TeaSuggestions,
  teaAddableParts,
  teaRouteSteps,
  teaSectionShown,
} from '#/features/tea/tea-parts'
import { TeaReportSection, TeaTriageSection } from '#/features/tea/tea-sections'
import type { CaseMove, CasePageData } from './actions'
import { CaseHistory } from './case-history'
import {
  badgeCode,
  countdownValue,
  dateLabel,
  heldEvent,
  kindOf,
} from './case-row'
import { memberName, nextStepLine, recordState } from './case-words'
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
import {
  dayText,
  sectionRequiredText,
  severityLabel,
  severityTerm,
  stepLabel,
  typeLabel,
} from './labels'
import { LinkedCases } from './linked-cases'
import {
  AgendaSection,
  LeaderNoteSection,
  MeetingPlanSection,
  MinutesSection,
} from './meeting-sections'
import { MinutesReceiptsSection } from './minutes-receipts'
import { MoreMenu } from './more-menu'
import { MoveButton, sectionAnchor, writeSection } from './move-dialog'
import { opensAtStep } from './open-sections'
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
// kontroll" is offered, or writing the section that move still needs, which then comes first),
// sticky above the tab bar on a phone, with the other moves under it; the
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
  printNotice,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly printNotice?: PrintNotice
}) {
  // A TEA deviation registered afterwards shows "Etterregistrering", not red (spec 0021, AC-5).
  const backfill = page.teaBackfill ?? false
  const missingMinutes =
    page.type === meeting.key &&
    minutesMissing({ stage: page.stage, dueOn: page.dueOn }, osloDay(page.now))
  const state = recordState({
    type: page.type,
    stage: page.stage,
    step: page.step,
    backfill,
    minutesMissing: missingMinutes,
  })
  const view = countdownView(
    {
      dueOn: page.dueOn,
      stage: page.stage,
      backfill,
      minutesMissing: missingMinutes,
      held: heldEvent(page.type, page.stage),
    },
    page.now,
  )
  // The TEA parts added under "Legg til" on this case (spec 0035, AC-6), until the page reloads
  // with them saved; another case starts with none.
  const [added, setAdded] = useState<{
    readonly caseId: string
    readonly keys: readonly string[]
  }>({ caseId: page.caseId, keys: [] })
  const addedKeys = added.caseId === page.caseId ? added.keys : []
  const [opening, setOpening] = useState<string | undefined>()
  useEffect(() => {
    if (opening === undefined) return
    setOpening(undefined)
    writeSection(opening)
  }, [opening])
  const addPart = (key: string) => {
    setAdded({ caseId: page.caseId, keys: [...addedKeys, key] })
    setOpening(key)
  }
  const [first, ...rest] = page.offered.sendToControl
    ? [undefined, ...page.offered.moves]
    : page.offered.moves
  // The kind's sections in their order (spec 0018 to 0026), each a fold anchored for the move
  // dialog's link; a section the viewer cannot read or whose step has not come is left out. The one
  // the main action writes comes first, under the description, so a phone shows the work first.
  const props = { page, schoolSlug }
  const sections: readonly (readonly [string, ReactNode])[] = [
    [
      'report',
      page.teaReport && <TeaReportSection {...props} doc={page.teaReport} />,
    ],
    [
      'triage',
      page.teaTriage && <TeaTriageSection {...props} doc={page.teaTriage} />,
    ],
    [
      'investigation',
      page.teaInvestigation && (
        <TeaInvestigationSection {...props} doc={page.teaInvestigation} />
      ),
    ],
    [
      'correction',
      page.teaCorrection && (
        <TeaCorrectionSection {...props} doc={page.teaCorrection} />
      ),
    ],
    [
      'notification',
      page.teaNotification && (
        <TeaNotificationSection {...props} doc={page.teaNotification} />
      ),
    ],
    [
      'verification',
      page.teaVerification && (
        <TeaVerificationSection {...props} doc={page.teaVerification} />
      ),
    ],
    [
      'plan',
      page.meetingPlan && (
        <MeetingPlanSection {...props} doc={page.meetingPlan} />
      ),
    ],
    ['agenda', page.agenda && <AgendaSection {...props} doc={page.agenda} />],
    [
      'plan',
      page.hospiteringPlan && (
        <HospiteringPlanSection {...props} doc={page.hospiteringPlan} />
      ),
    ],
    [
      'observation',
      page.observation && (
        <HospiteringTextSection
          {...props}
          sectionKey="observation"
          doc={page.observation}
        />
      ),
    ],
    [
      'reflection',
      page.reflection && (
        <HospiteringTextSection
          {...props}
          sectionKey="reflection"
          doc={page.reflection}
        />
      ),
    ],
    [
      'description',
      page.followUpDescription && (
        <FollowUpDescriptionSection {...props} doc={page.followUpDescription} />
      ),
    ],
    [
      'subtasks',
      page.subtasks && <SubtasksSection {...props} doc={page.subtasks} />,
    ],
    ...page.entrySections.map(
      (section) =>
        [
          section.key,
          <EntriesSection key={section.key} {...props} section={section} />,
        ] as const,
    ),
    [
      'minutes',
      page.minutes && <MinutesSection {...props} doc={page.minutes} />,
    ],
    [
      'receipts',
      page.receipts && (
        <MinutesReceiptsSection {...props} receipts={page.receipts} />
      ),
    ],
    [
      'joint_closing',
      page.jointClosing && (
        <JointClosingSection {...props} doc={page.jointClosing} />
      ),
    ],
    [
      'leader_comment',
      page.leaderComment && (
        <HospiteringTextSection
          {...props}
          sectionKey="leader_comment"
          doc={page.leaderComment}
        />
      ),
    ],
    [
      'leader_note',
      page.leaderNote && <LeaderNoteSection {...props} doc={page.leaderNote} />,
    ],
    [
      'parties',
      page.parties && <PartiesSection {...props} doc={page.parties} />,
    ],
    [
      'assessment',
      page.assessment && <AssessmentSection {...props} doc={page.assessment} />,
    ],
    [
      'conclusion',
      page.conclusion && <ConclusionSection {...props} doc={page.conclusion} />,
    ],
  ]
  const shown = sections.filter(
    ([key, node]) => node && teaSectionShown(page, key, addedKeys),
  )
  const addable = teaAddableParts(page, addedKeys)
  // While the main move still needs a section written in this step, and that section is on the
  // page for the viewer, the main action is writing it and the move waits with the others: a button
  // the dialog would only refuse invites nothing. A section the viewer cannot see leaves the move.
  const needed =
    first?.missingSection !== undefined && first.reasonForSection !== true
      ? first.missingSection
      : undefined
  const task = shown.some(([key]) => key === needed) ? needed : undefined
  const main = task === undefined ? first : undefined
  const others = task === undefined ? rest : [first, ...rest]
  const hasAction =
    page.offered.sendToControl || main !== undefined || task !== undefined
  const ordered = task
    ? [
        ...shown.filter(([key]) => key === task),
        ...shown.filter(([key]) => key !== task),
      ]
    : shown
  const kindSteps = Object.keys(caseTypeOf(page.type).steps).filter(
    (step) => step !== 'cancelled',
  )
  const steps = (
    page.type === 'tea_deviation'
      ? teaRouteSteps(kindSteps, page.step)
      : kindSteps
  ).map((key) => ({ key, label: stepLabel(page.type, key) }))
  // A TEA deviation's move to `correcting` names who fixes it in TSK (spec 0035, AC-2).
  const moveButton = (move: CaseMove, primary: boolean) =>
    page.type === 'tea_deviation' && move.to === 'correcting' ? (
      <StartCorrectionButton
        key={move.to}
        page={page}
        schoolSlug={schoolSlug}
        move={move}
        primary={primary}
      />
    ) : (
      // Keyed by its move, so a dialog still closing from the last move never takes on the next
      // move's words.
      <MoveButton
        key={move.to}
        page={page}
        schoolSlug={schoolSlug}
        move={move}
        primary={primary}
      />
    )
  return (
    <div className={cn('flex flex-col gap-4', hasAction && 'pb-actionbar')}>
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
        <div className="flex flex-wrap gap-2">
          <Badge tone={state.tone}>{state.word}</Badge>
          {/* The severity sits by the state, not only in the folded facts (usertest 2026-10-24). */}
          {page.severity ? (
            <Badge tone={severityTones[page.severity]}>
              {m.case_severity_badge({
                term: severityTerm(page.type),
                level: severityLabel(page.severity),
              })}
            </Badge>
          ) : null}
        </div>
      </div>
      <FactsStrip
        facts={[
          dateFact(page, view),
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
      <TeaSuggestions page={page} />
      {hasAction ? (
        <ActionBar>
          {page.offered.sendToControl ? (
            <SendToControlButton page={page} schoolSlug={schoolSlug} />
          ) : task ? (
            <Button onClick={() => writeSection(task)}>
              {sectionRequiredText(page.type, task).task}
            </Button>
          ) : main ? (
            moveButton(main, true)
          ) : null}
        </ActionBar>
      ) : null}
      <div className="flex flex-wrap gap-3 empty:hidden">
        {others.map((move) => (move ? moveButton(move, false) : null))}
        {page.canMoveHospitering ? (
          <MoveHospiteringButton page={page} schoolSlug={schoolSlug} />
        ) : null}
        <MoreMenu
          page={page}
          schoolSlug={schoolSlug}
          printNotice={printNotice}
        />
      </div>
      <PlanCount page={page} schoolSlug={schoolSlug} />
      <TeaAddParts parts={addable} onAdd={addPart} />
      <div className="flex flex-col">
        <SectionFold defaultOpen>
          <DescriptionSection page={page} schoolSlug={schoolSlug} />
        </SectionFold>
        {ordered.map(([key, node]) => (
          <SectionAnchor key={key} page={page} sectionKey={key}>
            {node}
          </SectionAnchor>
        ))}
        <SectionFold defaultOpen={false}>
          <FactsSection page={page} schoolSlug={schoolSlug} />
          <PeopleSection page={page} schoolSlug={schoolSlug} />
          <LinkedCases page={page} schoolSlug={schoolSlug} />
          <CaseHistory page={page} schoolSlug={schoolSlug} />
        </SectionFold>
      </div>
    </div>
  )
}

// High and critical stand out on the header; the rest read as plain facts.
const severityTones: Readonly<Record<Severity, BadgeTone>> = {
  low: 'neutral',
  medium: 'neutral',
  high: 'warning',
  critical: 'danger',
}

// The first cell of the facts strip, "Frist" or "Dato" (spec 0032, AC-17): the countdown, with the
// date under it. A closed or cancelled case shows its date, not the word "lukket" (issue 235). A
// TEA deviation whose fix is registered shows whether the four day deadline was met, with the
// deadline under it, since its due date ended with the fix (issue 237).
function dateFact(page: CasePageData, view: CountdownView): Fact {
  const label = dateLabel(page.type)
  const ended = view.kind === 'closed' || view.kind === 'cancelled'
  if (page.type === 'tea_deviation' && !page.dueOn) {
    const tea = teaDeadlineFact(page)
    if (tea.short) {
      return {
        label,
        value: tea.short,
        sub: tea.day,
        tone: tea.met ? 'ok' : 'warning',
      }
    }
    return { label, value: tea.day ?? m.case_fact_none() }
  }
  if (!page.dueOn) {
    return { label, value: ended ? countdownValue(view) : m.case_fact_none() }
  }
  if (ended) return { label, value: dayText(page.dueOn, true), tone: 'muted' }
  return {
    label,
    value: countdownValue(view),
    sub: dayText(page.dueOn, true),
    tone:
      view.tone === 'warning' || view.tone === 'danger'
        ? view.tone
        : view.tone === 'muted'
          ? 'muted'
          : undefined,
  }
}

// A section is open on load only when it belongs to the current step (spec 0032, AC-17).
function opensNow(page: CasePageData, sectionKey: string): boolean {
  return opensAtStep(page.type, page.step, sectionKey)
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
