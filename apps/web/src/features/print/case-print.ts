import { m } from '@gront-lys/i18n/messages'
import { auditTime } from '#/features/audit/words'
import type {
  CasePageData,
  EntriesData,
  TimelineLine,
} from '#/features/cases/actions'
import { actorName, eventWords, memberName } from '#/features/cases/case-words'
import {
  categoryLabel,
  createdTerm,
  dayText,
  dueTerm,
  partyRoleLabels,
  personRoleLabel,
  sectionLabel,
  severityLabel,
  severityTerm,
  stepLabel,
  typeLabel,
} from '#/features/cases/labels'
import {
  assessmentRows,
  conclusionRows,
  descriptionRows,
  partiesRows,
  type SectionRows,
  teaCorrectionRows,
  teaInvestigationRows,
  teaNotificationRows,
  teaReportRows,
  teaTriageRows,
  teaVerificationRows,
} from '#/features/cases/section-rows'
import {
  pageTeaDeadline,
  teaDeadlineFact,
  teaDeadlinePrint,
} from '#/features/tea/deadline'
import type { PrintRow } from './plan-print'

// One avvik or TEA avvik as words (spec 0036, AC-13), from the case page's own data and the whole
// timeline as the member reads it, so a PDF never shows more than the screen. Internal notes
// (`note_added`) print only when asked for; every other reason is part of the record.

export type CaseSectionPrint = SectionRows & { readonly heading: string }

export type TimedPrint = {
  readonly meta: string
  readonly text: string
  readonly extra: readonly string[]
}

export type CasePrint = {
  readonly title: string
  readonly facts: readonly PrintRow[]
  readonly sections: readonly CaseSectionPrint[]
  readonly entries: readonly {
    readonly heading: string
    readonly items: readonly TimedPrint[]
  }[]
  readonly people: readonly PrintRow[]
  readonly events: readonly TimedPrint[]
}

type Names = CasePageData['names']

const when = (at: Date) => auditTime(at.toISOString())

// A document section the member reads, under its own heading; none when they may not read it.
function sectionsOf(page: CasePageData, names: Names): CaseSectionPrint[] {
  const section = (
    key: string,
    rows: SectionRows | undefined,
  ): CaseSectionPrint[] =>
    rows ? [{ heading: sectionLabel(page.type, key), ...rows }] : []
  if (page.type === 'tea_deviation') {
    return [
      ...section(
        'report',
        page.teaReport &&
          teaReportRows(page.teaReport.content, page.category, names),
      ),
      ...section(
        'triage',
        page.teaTriage && teaTriageRows(page.teaTriage.content),
      ),
      ...section(
        'investigation',
        page.teaInvestigation &&
          teaInvestigationRows(page.teaInvestigation.content),
      ),
      ...section(
        'correction',
        page.teaCorrection &&
          teaCorrectionRows(
            page.teaCorrection.content,
            names,
            pageTeaDeadline(page),
          ),
      ),
      ...section(
        'notification',
        page.teaNotification &&
          teaNotificationRows(page.teaNotification.content),
      ),
      ...section(
        'verification',
        page.teaVerification &&
          teaVerificationRows(page.teaVerification.content),
      ),
    ]
  }
  return [
    ...section(
      'description',
      page.description && descriptionRows(page.description, names),
    ),
    ...section(
      'parties',
      page.parties && partiesRows(page.parties.content, names),
    ),
    ...section(
      'assessment',
      page.assessment && assessmentRows(page.assessment.content),
    ),
    ...section(
      'conclusion',
      page.conclusion && conclusionRows(page.conclusion.content),
    ),
  ]
}

function entriesOf(section: EntriesData, names: Names): TimedPrint[] {
  return section.entries.map((entry) => ({
    meta: m.case_event_meta({
      when: when(entry.at),
      who: actorName(entry.actor, names),
    }),
    text: entry.redacted ? m.print_redacted() : (entry.text ?? ''),
    extra: [
      ...(entry.correctsEventId ? [m.case_entry_corrects()] : []),
      ...(entry.givenBy && !entry.redacted
        ? [m.case_entry_given_by({ who: partyRoleLabels[entry.givenBy]() })]
        : []),
    ],
  }))
}

function factsOf(
  page: CasePageData,
  lines: readonly TimelineLine[],
  names: Names,
): PrintRow[] {
  const closed = lines.findLast((l) => l.kind === 'closed')
  return [
    { label: m.print_case_type(), value: typeLabel(page.type) },
    { label: m.case_fact_step(), value: stepLabel(page.type, page.step) },
    ...(page.severity
      ? [
          {
            label: severityTerm(page.type),
            value: severityLabel(page.severity),
          },
        ]
      : []),
    ...(page.category
      ? [
          {
            label: m.case_fact_category(),
            value: categoryLabel(page.type, page.category),
          },
        ]
      : []),
    {
      label: m.case_fact_class(),
      value: page.classLabel ?? m.inbox_area_school(),
    },
    {
      label: m.case_fact_owner(),
      value: memberName(names, page.ownerMemberId),
    },
    {
      label: dueTerm(page.type),
      // A TEA deviation prints its four day deadline and whether it was met (issue 237).
      value:
        page.type === 'tea_deviation'
          ? teaDeadlinePrint(teaDeadlineFact(page))
          : page.dueOn
            ? dayText(page.dueOn, true)
            : m.case_fact_due_none(),
    },
    ...(page.created
      ? [
          {
            label: createdTerm(page.type),
            value: m.case_fact_reported_value({
              name: actorName(page.created.actor, names),
              when: when(page.created.at),
            }),
          },
        ]
      : []),
    ...(page.stage === 'closed' && closed
      ? [{ label: m.print_case_closed(), value: when(closed.at) }]
      : []),
  ]
}

export function casePrint(
  page: CasePageData,
  all: {
    readonly lines: readonly TimelineLine[]
    readonly names: Names
  },
  options: { readonly notes: boolean },
): CasePrint {
  const names = { ...page.names, ...all.names }
  const lines = options.notes
    ? all.lines
    : all.lines.filter((l) => l.kind !== 'note_added')
  // A case and its first description are written in one change, so they share a time.
  const createdAt = all.lines.find((l) => l.kind === 'created')?.at.getTime()
  return {
    title: m.print_case_title({ reference: page.reference, title: page.title }),
    facts: factsOf(page, all.lines, names),
    sections: sectionsOf(page, names),
    entries: page.entrySections.map((section) => ({
      heading: sectionLabel(page.type, section.key),
      items: entriesOf(section, names),
    })),
    people: page.people.map((p) => ({
      label: personRoleLabel(p.role, page.type),
      value: memberName(names, p.memberId),
    })),
    events: lines.map((line) => ({
      meta: m.case_event_meta({
        when: when(line.at),
        who: actorName(line.actor, names),
      }),
      text: line.redacted
        ? m.print_redacted()
        : eventWords(
            line,
            page.type,
            names,
            line.sectionKey === 'description' &&
              line.at.getTime() === createdAt,
          ),
      extra: [],
    })),
  }
}
