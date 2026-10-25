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
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { type AnyRouter, useRouter } from '@tanstack/react-router'
import { type ReactNode, useRef } from 'react'
import type { CasePageData, DocumentData } from '#/features/cases/actions'
import { memberName } from '#/features/cases/case-words'
import { fieldMessage } from '#/features/cases/form-errors'
import { sectionLabel } from '#/features/cases/labels'
import { saveAnswer } from '#/features/cases/save-answer'
import {
  type CaseBase,
  useCaseSectionDraft,
} from '#/features/cases/section-draft'
import { rowItems } from '#/features/cases/section-row-items'
import { teaReportRows, teaTriageRows } from '#/features/cases/section-rows'
import { saveCaseSection } from '#/features/cases/server'
import { EditableSection } from '#/features/shell/editable-section'
import { type TeaFieldApi, TeaReportFields } from './report-fields'

// A TEA deviation's "Meldingen" and "Vurdering av meldingen" on the case page (spec 0021, AC-3,
// AC-4), each saved on its own through `saveCaseSection`. The page sends a section only as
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

// One step section's save through `saveCaseSection`, where core's `saveTeaDocument` checks it.
export function saveTeaSection(
  props: Props & { readonly router: AnyRouter },
  key: TeaSectionKey,
  at: CaseBase,
  content: Record<string, unknown>,
): Promise<SectionSaveResult> {
  return saveAnswer(
    () =>
      saveCaseSection({
        data: {
          slug: props.schoolSlug,
          caseId: props.page.caseId,
          seenEventId: at.seenEventId,
          key,
          content,
          expectedSectionVersion: at.version,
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
  return <SectionBlock title={title}>{children}</SectionBlock>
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

// "Meldingen" (AC-2, AC-3): the only place the elevnummer shows. Leaders and the owner edit it
// until the fix is sent on (`reported` to `correcting`); the reporter and the corrector read it.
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
        draft.base(),
        teaReportContent(parsed),
      )
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const draft = useCaseSectionDraft({
    page,
    section: 'report',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'report')
  const content = doc.content
  // A teacher already named stays a choice, even after they left.
  const options = page.teacherOptions ?? []
  const saved = content?.teacherMemberId
  const teachers =
    saved && !options.some((o) => o.id === saved)
      ? [{ id: saved, name: memberName(page.names, saved) }, ...options]
      : options

  const read = () => {
    const { text, rows } = teaReportRows(content, errorType, page.names)
    return content ? <DescriptionList items={rowItems(rows)} /> : <p>{text}</p>
  }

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
      restored={draft.restored}
      onSave={onSave}
      onKeepMine={() => {
        draft.againstNewest()
        return onSave()
      }}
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
        draft.base(),
        teaTriageContent(teaTriageForm.parse(value)),
      )
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const draft = useCaseSectionDraft({
    page,
    section: 'triage',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'triage')
  const content = doc.content

  const read = () => {
    const { text, rows } = teaTriageRows(content)
    return content ? (
      <div className="flex flex-col gap-4">
        <DescriptionList items={rowItems(rows)} />
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </div>
    ) : (
      <p>{text}</p>
    )
  }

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
      restored={draft.restored}
      onSave={onSave}
      onKeepMine={() => {
        draft.againstNewest()
        return onSave()
      }}
      onCancel={() => {
        form.reset(triageFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
