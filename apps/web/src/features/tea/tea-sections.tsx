import {
  type TeaReport,
  type TeaReportSectionForm,
  type TeaTriage,
  type TeaTriageForm,
  teaNotRegistered,
  teaReportContent,
  teaReportSectionFormFor,
  teaTriageContent,
  teaTriageForm,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Card } from '@gront-lys/ui/card'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { type AnyRouter, useRouter } from '@tanstack/react-router'
import { type ReactNode, useRef } from 'react'
import type { CasePageData, DocumentData } from '#/features/cases/actions'
import { memberName } from '#/features/cases/case-words'
import { fieldMessage } from '#/features/cases/form-errors'
import {
  numericDayText,
  sectionLabel,
  teaCauseLabels,
  teaFoundWhereLabels,
  teaRegistrationLabels,
  teaTimingLabels,
} from '#/features/cases/labels'
import { saveAnswer } from '#/features/cases/save-answer'
import { saveDeviationSection } from '#/features/cases/server'
import { EditableSection } from '#/features/shell/editable-section'
import { type TeaFieldApi, TeaReportFields } from './report-fields'

// A TEA deviation's "Meldingen" and "Vurdering av meldingen" on the case page (spec 0021, AC-3,
// AC-4), each saved on its own through `saveDeviationSection`. The page sends a section only as
// `sectionSteps` allows: a form at its step, read only once it is done.

export type TeaSectionProps = {
  readonly page: CasePageData
  readonly schoolSlug: string
}

type Props = TeaSectionProps

// The document sections of a TEA deviation (AC-4).
export type TeaSectionKey =
  | 'report'
  | 'triage'
  | 'investigation'
  | 'correction'
  | 'notification'
  | 'verification'

// One step section's save through `saveDeviationSection`, where core's `saveTeaDocument` checks it.
export function saveTeaSection(
  props: Props & { readonly router: AnyRouter },
  key: TeaSectionKey,
  version: number | undefined,
  content: Record<string, unknown>,
): Promise<SectionSaveResult> {
  return saveAnswer(
    () =>
      saveDeviationSection({
        data: {
          slug: props.schoolSlug,
          caseId: props.page.caseId,
          seenEventId: props.page.seenEventId,
          key,
          content,
          expectedSectionVersion: version,
        },
      }),
    { page: props.page, router: props.router },
  )
}

export function notSent(): SectionSaveResult {
  return { ok: false, kind: 'error', message: m.case_error_fields() }
}

export function ReadOnly({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-xl">{title}</h2>
      {children}
    </Card>
  )
}

export function day(value: string | undefined): string {
  return value ? numericDayText(value) : m.tea_not_given()
}

function reportFormOf(content: TeaReport | undefined): TeaReportSectionForm {
  return {
    studentReference: content?.studentReference ?? '',
    trainingOn: content?.trainingOn ?? '',
    teacherMemberId: content?.teacherMemberId ?? '',
    course: content?.course ?? '',
    foundOn: content?.foundOn ?? '',
    foundWhere: content?.foundWhere ?? '',
    tskReportedOn: content?.tskReportedOn ?? '',
    registrationType: content?.registrationType ?? 'ordinary',
    cause: content?.cause ?? '',
    text: content?.text ?? '',
  }
}

// "Meldingen" (AC-2, AC-3): the only place the elevnummer shows. Leaders and the owner edit it at
// `reported` and `investigating`; the reporter reads it.
export function TeaReportSection(
  props: Props & { readonly doc: DocumentData<TeaReport> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const today = page.today
  const errorType = page.category
  const form = useForm({
    defaultValues: reportFormOf(doc.content),
    validators: { onSubmit: teaReportSectionFormFor(today, errorType) },
    onSubmit: async ({ value }) => {
      // A TSK date is never kept on training that was not reported (AC-2).
      const tskReportedOn =
        errorType === teaNotRegistered ? '' : value.tskReportedOn
      const parsed = teaReportSectionFormFor(today, errorType).parse({
        ...value,
        tskReportedOn,
      })
      answer.current = await saveTeaSection(
        { ...props, router },
        'report',
        doc.version,
        teaReportContent(parsed),
      )
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const title = sectionLabel(page.type, 'report')
  const content = doc.content
  // A teacher already named stays a choice, even after they left.
  const options = page.teacherOptions ?? []
  const saved = content?.teacherMemberId
  const teachers =
    saved && !options.some((o) => o.id === saved)
      ? [{ id: saved, name: memberName(page.names, saved) }, ...options]
      : options

  const read = () =>
    content ? (
      <DescriptionList
        items={[
          {
            term: m.tea_field_student_reference(),
            detail: content.studentReference,
          },
          { term: m.tea_field_training_on(), detail: day(content.trainingOn) },
          {
            term: m.tea_field_teacher(),
            detail: content.teacherMemberId
              ? memberName(page.names, content.teacherMemberId)
              : m.tea_not_given(),
          },
          {
            term: m.tea_field_course(),
            detail: content.course ?? m.tea_not_given(),
          },
          { term: m.tea_field_found_on(), detail: day(content.foundOn) },
          {
            term: m.tea_field_found_where(),
            detail: teaFoundWhereLabels[content.foundWhere](),
          },
          {
            term: m.tea_field_tsk_reported_on(),
            detail:
              errorType === teaNotRegistered
                ? m.tea_not_reported()
                : day(content.tskReportedOn),
          },
          // Computed and stored by the server (AC-6); training never reported has no report date.
          ...(errorType === teaNotRegistered
            ? []
            : [
                {
                  term: m.tea_timing_report(),
                  detail: teaTimingLabels[content.reportTiming](),
                },
              ]),
          {
            term: m.tea_field_registration_type(),
            detail: teaRegistrationLabels[content.registrationType](),
          },
          {
            term: m.tea_field_cause(),
            detail: content.cause
              ? teaCauseLabels[content.cause]()
              : m.tea_not_given(),
          },
          {
            term: m.tea_field_text(),
            detail: content.text ? (
              <span className="whitespace-pre-wrap break-words font-normal">
                {content.text}
              </span>
            ) : (
              m.tea_not_given()
            ),
          },
        ]}
      />
    ) : (
      <p>{m.case_document_empty()}</p>
    )

  if (!doc.canSave) return <ReadOnly title={title}>{read()}</ReadOnly>

  async function onSave(): Promise<SectionSaveResult> {
    answer.current = undefined
    await form.handleSubmit()
    return answer.current ?? notSent()
  }

  return (
    <EditableSection
      title={title}
      isDirty={dirty}
      renderRead={() => (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">{m.tea_hint_next_stage()}</p>
          {read()}
        </div>
      )}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <TeaReportFields
            errorType={errorType}
            teachers={teachers}
            today={today}
            fieldOf={(name, render) => (
              <form.Field name={name}>
                {(field) => render(field as TeaFieldApi)}
              </form.Field>
            )}
          />
        </div>
      )}
      onSave={onSave}
      onKeepMine={onSave}
      onCancel={() => {
        form.reset(reportFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

function triageFormOf(content: TeaTriage | undefined): TeaTriageForm {
  return {
    isTeaError: content ? (content.isTeaError ? 'yes' : 'no') : '',
    text: content?.text ?? '',
  }
}

// "Vurdering av meldingen" (AC-4): is it a TEA error at all. Written at `reported` only; "Ikke en
// TEA-feil" ends with "Avbryt saken" and a reason, which the hint says.
export function TeaTriageSection(
  props: Props & { readonly doc: DocumentData<TeaTriage> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: triageFormOf(doc.content),
    validators: { onSubmit: teaTriageForm },
    onSubmit: async ({ value }) => {
      answer.current = await saveTeaSection(
        { ...props, router },
        'triage',
        doc.version,
        teaTriageContent(teaTriageForm.parse(value)),
      )
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const title = sectionLabel(page.type, 'triage')
  const content = doc.content

  const read = () =>
    content ? (
      <div className="flex flex-col gap-4">
        <DescriptionList
          items={[
            {
              term: m.tea_field_is_tea_error(),
              detail: content.isTeaError
                ? m.tea_is_tea_error_yes()
                : m.tea_is_tea_error_no(),
            },
          ]}
        />
        <p className="whitespace-pre-wrap break-words">{content.text}</p>
      </div>
    ) : (
      <p>{m.case_document_empty()}</p>
    )

  if (!doc.canSave) return <ReadOnly title={title}>{read()}</ReadOnly>

  async function onSave(): Promise<SectionSaveResult> {
    answer.current = undefined
    await form.handleSubmit()
    return answer.current ?? notSent()
  }

  return (
    <EditableSection
      title={title}
      isDirty={dirty}
      renderRead={() => (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">{m.tea_triage_lead()}</p>
          {/* Saved before a reopen to this step, so it must be saved again (AC-7). */}
          {doc.version !== undefined &&
          page.offered.moves.some(
            (move) => move.missingSection === 'triage',
          ) ? (
            <p className="text-sm">{m.tea_step_resave_hint()}</p>
          ) : null}
          {read()}
        </div>
      )}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <form.Field name="isTeaError">
            {(field) => (
              <Field
                label={m.tea_field_is_tea_error()}
                hint={m.tea_hint_triage()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.case_choose()}</option>
                  <option value="yes">{m.tea_is_tea_error_yes()}</option>
                  <option value="no">{m.tea_is_tea_error_no()}</option>
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.tea_field_triage_text()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={5}
                  maxLength={4000}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
        </div>
      )}
      onSave={onSave}
      onKeepMine={onSave}
      onCancel={() => {
        form.reset(triageFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
