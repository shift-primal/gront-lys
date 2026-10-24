import {
  type TeaCorrection,
  type TeaCorrectionForm,
  type TeaDayBounds,
  type TeaInvestigation,
  type TeaInvestigationForm,
  type TeaNotification,
  type TeaNotificationForm,
  type TeaVerification,
  type TeaVerificationForm,
  teaCauses,
  teaCorrectionFormFor,
  teaInvestigationForm,
  teaNotificationContent,
  teaNotificationDecisions,
  teaNotificationFormFor,
  teaStepContent,
  teaStillUnreported,
  teaVerificationFormFor,
  teaVerificationResults,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { type ReactNode, useRef } from 'react'
import type { DocumentData } from '#/features/cases/actions'
import { memberName } from '#/features/cases/case-words'
import { fieldMessage } from '#/features/cases/form-errors'
import {
  sectionLabel,
  teaCauseLabels,
  teaNotificationLabels,
  teaTimingLabels,
  teaVerificationLabels,
} from '#/features/cases/labels'
import { EditableSection } from '#/features/shell/editable-section'
import {
  day,
  notSent,
  ReadOnly,
  saveTeaSection,
  type TeaSectionKey,
  type TeaSectionProps,
} from './tea-sections'

// A TEA deviation's handling steps on the case page (spec 0021, AC-4, AC-6, AC-7; spec 0035):
// "Årsak", "Retting i TSK", "Varsling" and "Kontroll i TEA", each written only at its own steps and
// saved on its own through `saveCaseSection`, where core's `saveTeaDocument` checks it again. Earlier
// steps come read only, later ones not at all (`CasePageData`). After a send back or a reopen the
// step must be saved again before the case moves on, even with the same content.

// The days a dated step checks against: today by the server's clock, and the training date the
// report holds (a reader of these sections also reads the report).
function boundsOf(props: TeaSectionProps): TeaDayBounds {
  const trainingOn = props.page.teaReport?.content?.trainingOn
  return {
    today: props.page.today,
    ...(trainingOn ? { trainingOn } : {}),
  }
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

// Free text kept as written, wrapping long words.
function Prose({ text }: { readonly text: string | undefined }) {
  return text ? (
    <span className="whitespace-pre-wrap break-words font-normal">{text}</span>
  ) : (
    m.tea_not_given()
  )
}

// Saved before the case last came to this step, so a move out still needs a new save (AC-7): the
// move "Neste steg" offers names this section as missing although it has a version.
function needsResave(
  props: TeaSectionProps,
  key: string,
  doc: DocumentData<unknown>,
): boolean {
  return (
    doc.version !== undefined &&
    props.page.offered.moves.some((move) => move.missingSection === key)
  )
}

// The shared frame: read only for a viewer who may not save, else a section with its own save.
function StepSection(props: {
  readonly title: string
  readonly resave: boolean
  readonly lead: string
  readonly canSave: boolean
  readonly isDirty: boolean
  readonly read: () => ReactNode
  readonly edit: () => ReactNode
  readonly onSave: () => Promise<SectionSaveResult>
  readonly onCancel: () => void
}) {
  if (!props.canSave) {
    return <ReadOnly title={props.title}>{props.read()}</ReadOnly>
  }
  return (
    <EditableSection
      title={props.title}
      isDirty={props.isDirty}
      renderRead={() => (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">{props.lead}</p>
          {props.resave ? (
            <p className="text-sm">{m.tea_step_resave_hint()}</p>
          ) : null}
          {props.read()}
        </div>
      )}
      renderEdit={() => (
        <div className="flex flex-col gap-4">{props.edit()}</div>
      )}
      onSave={props.onSave}
      onKeepMine={props.onSave}
      onCancel={props.onCancel}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

function TextField({
  field,
  label,
  hint,
  required,
  max,
  rows = 5,
}: {
  readonly field: {
    readonly name: string
    readonly state: {
      readonly value: unknown
      readonly meta: { readonly errors: readonly unknown[] }
    }
    readonly handleBlur: () => void
    readonly handleChange: (value: string) => void
  }
  readonly label: string
  readonly hint?: string
  readonly required?: boolean
  readonly max: number
  readonly rows?: number
}) {
  return (
    <Field
      label={label}
      hint={hint ?? m.case_hint_health()}
      error={fieldMessage(field.state.meta.errors)}
      required={required}
    >
      <Textarea
        name={field.name}
        rows={rows}
        maxLength={max}
        value={textOf(field.state.value)}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
      />
    </Field>
  )
}

function DayField({
  field,
  label,
  today,
  required,
}: {
  readonly field: Parameters<typeof TextField>[0]['field']
  readonly label: string
  readonly today: string
  readonly required?: boolean
}) {
  return (
    <Field
      label={label}
      error={fieldMessage(field.state.meta.errors)}
      required={required}
    >
      <Input
        type="date"
        name={field.name}
        max={today}
        value={textOf(field.state.value)}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
      />
    </Field>
  )
}

// One save: the parsed form's content, then the page reloads with the saved version.
function useStepSave(props: TeaSectionProps, key: TeaSectionKey) {
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  return {
    router,
    answer,
    async send(
      version: number | undefined,
      content: Record<string, unknown>,
      reset: () => void,
    ) {
      answer.current = await saveTeaSection(
        { ...props, router },
        key,
        version,
        content,
      )
      if (answer.current.ok) {
        reset()
        await router.invalidate()
      }
    },
  }
}

function investigationFormOf(
  content: TeaInvestigation | undefined,
): TeaInvestigationForm {
  return { cause: content?.cause ?? '', text: content?.text ?? '' }
}

// "Årsak" (AC-4): the cause found and what the investigation showed, added under "Legg til" from
// `reported` to `verifying` (spec 0035, AC-6), and required at an old case's `investigating`.
export function TeaInvestigationSection(
  props: TeaSectionProps & { readonly doc: DocumentData<TeaInvestigation> },
) {
  const { page, doc } = props
  const step = useStepSave(props, 'investigation')
  const form = useForm({
    defaultValues: investigationFormOf(doc.content),
    validators: { onSubmit: teaInvestigationForm },
    onSubmit: async ({ value }) =>
      step.send(
        doc.version,
        teaStepContent(teaInvestigationForm.parse(value)),
        () => form.reset(value),
      ),
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const content = doc.content
  return (
    <StepSection
      title={sectionLabel(page.type, 'investigation')}
      resave={needsResave(props, 'investigation', doc)}
      lead={m.tea_investigation_lead()}
      canSave={doc.canSave}
      isDirty={dirty}
      read={() =>
        content ? (
          <DescriptionList
            items={[
              {
                term: m.tea_field_investigation_cause(),
                detail: teaCauseLabels[content.cause](),
              },
              {
                term: m.tea_field_investigation_text(),
                detail: <Prose text={content.text} />,
              },
            ]}
          />
        ) : (
          <p>{m.case_document_empty()}</p>
        )
      }
      edit={() => (
        <>
          <form.Field name="cause">
            {(field) => (
              <Field
                label={m.tea_field_investigation_cause()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Select
                  name={field.name}
                  value={textOf(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.case_choose()}</option>
                  {teaCauses.map((cause) => (
                    <option key={cause} value={cause}>
                      {teaCauseLabels[cause]()}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="text">
            {(field) => (
              <TextField
                field={field}
                label={m.tea_field_investigation_text()}
                required
                max={10000}
                rows={8}
              />
            )}
          </form.Field>
        </>
      )}
      onSave={async () => {
        step.answer.current = undefined
        await form.handleSubmit()
        return step.answer.current ?? notSent()
      }}
      onCancel={() => {
        form.reset(investigationFormOf(doc.content))
        void step.router.invalidate()
      }}
    />
  )
}

// "Hvem registrerte det?" starts as the one saving, when they are on the list (spec 0035, AC-3).
function correctionFormOf(
  content: TeaCorrection | undefined,
  viewer: string | undefined,
): TeaCorrectionForm {
  return {
    action: content?.action ?? '',
    registeredOn: content?.registeredOn ?? '',
    registeredByMemberId: content
      ? (content.registeredByMemberId ?? '')
      : (viewer ?? ''),
    studentRecordUpdated: content?.studentRecordUpdated ?? false,
  }
}

// "Retting i TSK" (AC-4, AC-6): what was done and when it was registered, at `correcting`, and who
// registered it and whether the school's own student record was fixed too (spec 0035, AC-3).
// Saving it ends the four day due date; "Rettet" ("I tide" or "For sent") is computed by the
// server.
export function TeaCorrectionSection(
  props: TeaSectionProps & { readonly doc: DocumentData<TeaCorrection> },
) {
  const { page, doc } = props
  const step = useStepSave(props, 'correction')
  const schema = teaCorrectionFormFor(boundsOf(props))
  const form = useForm({
    defaultValues: correctionFormOf(doc.content, page.teaCorrectors?.viewer),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) =>
      step.send(doc.version, teaStepContent(schema.parse(value)), () =>
        form.reset(value),
      ),
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const content = doc.content
  return (
    <StepSection
      title={sectionLabel(page.type, 'correction')}
      resave={needsResave(props, 'correction', doc)}
      lead={m.tea_hint_next_stage()}
      canSave={doc.canSave}
      isDirty={dirty}
      read={() =>
        content ? (
          <div className="flex flex-col gap-3">
            <DescriptionList
              items={[
                {
                  term: m.tea_field_correction_action(),
                  detail: <Prose text={content.action} />,
                },
                {
                  term: m.tea_field_registered_on(),
                  detail: day(content.registeredOn),
                },
                {
                  term: m.tea_timing_correction(),
                  detail: teaTimingLabels[content.correctionTiming](),
                },
                ...(content.registeredByMemberId
                  ? [
                      {
                        term: m.tea_field_registered_by(),
                        detail: memberName(
                          page.names,
                          content.registeredByMemberId,
                        ),
                      },
                    ]
                  : []),
                {
                  term: m.tea_field_student_record(),
                  detail: content.studentRecordUpdated
                    ? m.tea_student_record_updated()
                    : m.tea_student_record_not_updated(),
                },
              ]}
            />
            <p className="text-sm text-text-muted">
              {teaStillUnreported(
                page.category,
                page.teaReport?.content?.tskReportedOn,
              )
                ? m.tea_hint_correction_timing_legal()
                : m.tea_hint_correction_timing()}
            </p>
          </div>
        ) : (
          <p>{m.case_document_empty()}</p>
        )
      }
      edit={() => (
        <>
          <form.Field name="action">
            {(field) => (
              <TextField
                field={field}
                label={m.tea_field_correction_action()}
                required
                max={4000}
              />
            )}
          </form.Field>
          <form.Field name="registeredOn">
            {(field) => (
              <DayField
                field={field}
                label={m.tea_field_registered_on()}
                today={page.today}
                required
              />
            )}
          </form.Field>
          <form.Field name="registeredByMemberId">
            {(field) => (
              <Field
                label={m.tea_field_registered_by()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={textOf(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.tea_corrector_none()}</option>
                  {(page.teaCorrectors?.options ?? []).map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="studentRecordUpdated">
            {(field) => (
              <Field
                label={m.tea_field_student_record()}
                hint={m.tea_hint_student_record()}
                layout="inline"
              >
                <Checkbox
                  name={field.name}
                  checked={field.state.value === true}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.checked)}
                />
              </Field>
            )}
          </form.Field>
        </>
      )}
      onSave={async () => {
        step.answer.current = undefined
        await form.handleSubmit()
        return step.answer.current ?? notSent()
      }}
      onCancel={() => {
        form.reset(correctionFormOf(doc.content, page.teaCorrectors?.viewer))
        void step.router.invalidate()
      }}
    />
  )
}

function notificationFormOf(
  content: TeaNotification | undefined,
): TeaNotificationForm {
  return {
    decision: content?.decision ?? '',
    notifiedOn: content?.decision === 'notified' ? content.notifiedOn : '',
    reason: content?.decision === 'not_reportable' ? content.reason : '',
    authorityFeedback: content?.authorityFeedback ?? '',
  }
}

// "Varsling" (AC-4): Statens vegvesen told on a day, or not reportable in the faglig leder's own
// judgement with why, and their feedback, added under "Legg til" at `correcting` and `verifying`
// (spec 0035, AC-6), and required at an old case's `notifying`.
export function TeaNotificationSection(
  props: TeaSectionProps & { readonly doc: DocumentData<TeaNotification> },
) {
  const { page, doc } = props
  const step = useStepSave(props, 'notification')
  const schema = teaNotificationFormFor(boundsOf(props))
  const form = useForm({
    defaultValues: notificationFormOf(doc.content),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) =>
      step.send(doc.version, teaNotificationContent(schema.parse(value)), () =>
        form.reset(value),
      ),
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const decision = useStore(form.store, (s) => s.values.decision)
  const content = doc.content
  return (
    <StepSection
      title={sectionLabel(page.type, 'notification')}
      resave={needsResave(props, 'notification', doc)}
      lead={m.tea_notification_lead()}
      canSave={doc.canSave}
      isDirty={dirty}
      read={() =>
        content ? (
          <DescriptionList
            items={[
              {
                term: m.tea_field_notification_decision(),
                detail: teaNotificationLabels[content.decision].label(),
              },
              content.decision === 'notified'
                ? {
                    term: m.tea_field_notified_on(),
                    detail: day(content.notifiedOn),
                  }
                : {
                    term: m.tea_field_not_reportable_reason(),
                    detail: <Prose text={content.reason} />,
                  },
              {
                term: m.tea_field_authority_feedback(),
                detail: <Prose text={content.authorityFeedback} />,
              },
            ]}
          />
        ) : (
          <p>{m.case_document_empty()}</p>
        )
      }
      edit={() => (
        <>
          <form.Field name="decision">
            {(field) => (
              <Field
                label={m.tea_field_notification_decision()}
                error={fieldMessage(field.state.meta.errors)}
                layout="group"
                required
              >
                <RadioGroup
                  name={field.name}
                  variant="cards"
                  value={textOf(field.state.value)}
                  onValueChange={(value) => field.handleChange(value)}
                >
                  {teaNotificationDecisions.map((key) => (
                    <Radio
                      key={key}
                      value={key}
                      label={teaNotificationLabels[key].label()}
                      description={teaNotificationLabels[key].description()}
                    />
                  ))}
                </RadioGroup>
              </Field>
            )}
          </form.Field>
          {decision === 'notified' ? (
            <form.Field name="notifiedOn">
              {(field) => (
                <DayField
                  field={field}
                  label={m.tea_field_notified_on()}
                  today={page.today}
                  required
                />
              )}
            </form.Field>
          ) : null}
          {decision === 'not_reportable' ? (
            <form.Field name="reason">
              {(field) => (
                <TextField
                  field={field}
                  label={m.tea_field_not_reportable_reason()}
                  required
                  max={2000}
                />
              )}
            </form.Field>
          ) : null}
          <form.Field name="authorityFeedback">
            {(field) => (
              <TextField
                field={field}
                label={m.tea_field_authority_feedback()}
                hint={m.tea_hint_authority_feedback()}
                max={4000}
                rows={4}
              />
            )}
          </form.Field>
        </>
      )}
      onSave={async () => {
        step.answer.current = undefined
        await form.handleSubmit()
        return step.answer.current ?? notSent()
      }}
      onCancel={() => {
        form.reset(notificationFormOf(doc.content))
        void step.router.invalidate()
      }}
    />
  )
}

function verificationFormOf(
  content: TeaVerification | undefined,
): TeaVerificationForm {
  return {
    checkedOn: content?.checkedOn ?? '',
    result: content?.result ?? '',
    text: content?.text ?? '',
  }
}

// "Kontroll i TEA" (AC-4, AC-7): by the faglig leder only, at `verifying`. "Fortsatt feil" keeps
// the case from closing; it goes back to correcting.
export function TeaVerificationSection(
  props: TeaSectionProps & { readonly doc: DocumentData<TeaVerification> },
) {
  const { page, doc } = props
  const step = useStepSave(props, 'verification')
  const schema = teaVerificationFormFor(boundsOf(props))
  const form = useForm({
    defaultValues: verificationFormOf(doc.content),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) =>
      step.send(doc.version, teaStepContent(schema.parse(value)), () =>
        form.reset(value),
      ),
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const content = doc.content
  return (
    <StepSection
      title={sectionLabel(page.type, 'verification')}
      resave={needsResave(props, 'verification', doc)}
      lead={m.tea_verification_lead()}
      canSave={doc.canSave}
      isDirty={dirty}
      read={() =>
        content ? (
          <DescriptionList
            items={[
              {
                term: m.tea_field_checked_on(),
                detail: day(content.checkedOn),
              },
              {
                term: m.tea_field_verification_result(),
                detail: teaVerificationLabels[content.result](),
              },
              {
                term: m.tea_field_verification_text(),
                detail: <Prose text={content.text} />,
              },
            ]}
          />
        ) : (
          <p>{m.case_document_empty()}</p>
        )
      }
      edit={() => (
        <>
          <form.Field name="checkedOn">
            {(field) => (
              <DayField
                field={field}
                label={m.tea_field_checked_on()}
                today={page.today}
                required
              />
            )}
          </form.Field>
          <form.Field name="result">
            {(field) => (
              <Field
                label={m.tea_field_verification_result()}
                error={fieldMessage(field.state.meta.errors)}
                layout="group"
                required
              >
                <RadioGroup
                  name={field.name}
                  value={textOf(field.state.value)}
                  onValueChange={(value) => field.handleChange(value)}
                >
                  {teaVerificationResults.map((key) => (
                    <Radio
                      key={key}
                      value={key}
                      label={teaVerificationLabels[key]()}
                    />
                  ))}
                </RadioGroup>
              </Field>
            )}
          </form.Field>
          <form.Field name="text">
            {(field) => (
              <TextField
                field={field}
                label={m.tea_field_verification_text()}
                max={4000}
                rows={4}
              />
            )}
          </form.Field>
        </>
      )}
      onSave={async () => {
        step.answer.current = undefined
        await form.handleSubmit()
        return step.answer.current ?? notSent()
      }}
      onCancel={() => {
        form.reset(verificationFormOf(doc.content))
        void step.router.invalidate()
      }}
    />
  )
}
