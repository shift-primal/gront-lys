import {
  type TeaReportForm,
  teaErrorTypes,
  teaNotRegistered,
  teaReportFormFor,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { FieldMore } from '@gront-lys/ui/field-more'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { useForm } from '@tanstack/react-form'
import { useState } from 'react'
import { caseErrorText } from '#/features/cases/case-words'
import { fieldMessage } from '#/features/cases/form-errors'
import { categoryLabel } from '#/features/cases/labels'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { MeldReceipt } from '#/features/meld/meld-receipt'
import type { TeaReportOptions } from './actions'
import { type TeaFieldApi, TeaReportFields } from './report-fields'
import { createTeaDeviation } from './server'

// The refusals core checks that the reporter can act on; anything else is "try again".
const shownErrors: readonly string[] = [
  'student_reference_invalid',
  'date_in_future',
  'date_before_training',
  'tsk_date_not_allowed',
  'member_not_found',
  'invalid_class',
  'invalid_category',
]

function reportFailure(error: string): string {
  if (error === 'no_owner') return m.case_error_no_owner_tea()
  return shownErrors.includes(error)
    ? caseErrorText(error)
    : m.tea_report_failed()
}

// The fields "Flere detaljer" holds (spec 0032, AC-20): everything the server does not require.
const optionalFields = [
  'teacherMemberId',
  'course',
  'tskReportedOn',
  'cause',
  'text',
] as const

function defaultsOf(id: string, options: TeaReportOptions): TeaReportForm {
  return {
    id,
    category: '',
    classCode: '',
    studentReference: '',
    trainingOn: '',
    teacherMemberId: options.teacherMemberId ?? '',
    course: '',
    foundOn: options.today,
    foundWhere: '',
    tskReportedOn: '',
    registrationType: 'ordinary',
    cause: '',
    text: '',
  }
}

// /s/<slug>/meld/tea (spec 0021, AC-2, AC-3): "Meld TEA-avvik", then the receipt. The
// browser makes the case id when the form mounts, so a double click or a retry lands on the one
// case it made. `today` is Europe/Oslo by the server's clock.
export function TeaReportPage({
  schoolSlug,
  options,
}: {
  readonly schoolSlug: string
  readonly options: TeaReportOptions
}) {
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()
  const [receipt, setReceipt] = useState<string | undefined>()
  const { today } = options

  const form = useForm({
    defaultValues: defaultsOf(id, options),
    validators: { onSubmit: teaReportFormFor(today) },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      // A TSK date typed and then hidden by "Ikke meldt inn" is not sent (AC-2).
      const tskReportedOn =
        value.category === teaNotRegistered ? '' : value.tskReportedOn
      const data = teaReportFormFor(today).parse({ ...value, tskReportedOn })
      // A failed request gets the same message; the form id makes trying again safe.
      const answer = await createTeaDeviation({
        data: { ...data, id, slug: schoolSlug },
      }).catch(() => undefined)
      if (!answer?.ok) {
        setFailure(
          answer && 'error' in answer
            ? reportFailure(answer.error)
            : m.tea_report_failed(),
        )
        return
      }
      // The next report from this page is a new case (spec 0032, AC-19), and its draft is gone.
      const next = crypto.randomUUID()
      setId(next)
      form.reset(defaultsOf(next, options))
      setReceipt(answer.value.reference)
    },
  })
  // What was typed survives the phone dropping the page, with the id made when it opened, so
  // a submit after a reload still makes one case (spec 0040, AC-3).
  const draft = useDraft<typeof id>({
    formKey: draftKeys.newTea(options.teacherMemberId ?? 'none'),
    form,
    base: id,
    onRestore: (at) => {
      if (typeof at === 'string') setId(at)
    },
  })

  if (receipt) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.tea_report_title()} />
        <MeldReceipt
          schoolSlug={schoolSlug}
          type="tea_deviation"
          reference={receipt}
          heading={m.tea_done({ reference: receipt })}
          text={m.meld_receipt_followed()}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.tea_report_title()} lead={m.tea_report_lead()} />
      <div className="max-w-text">
        <InlineStatus tone="info">
          {draft.restored ? m.draft_restored() : undefined}
        </InlineStatus>
        <form
          method="post"
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.Subscribe selector={(s) => String(s.values.category ?? '')}>
            {(errorType) => (
              <TeaReportFields
                errorType={errorType}
                teachers={options.teachers}
                today={today}
                fieldOf={(name, render) => (
                  <form.Field name={name}>
                    {(field) => render(field as TeaFieldApi)}
                  </form.Field>
                )}
                more={(optional) => (
                  <form.Subscribe
                    selector={(state) =>
                      optionalFields.some(
                        (name) =>
                          String(state.values[name] ?? '') !== '' ||
                          (state.fieldMeta[name]?.errors.length ?? 0) > 0,
                      )
                    }
                  >
                    {(forceOpen) => (
                      <FieldMore
                        label={m.meld_more()}
                        note={m.meld_more_optional()}
                        forceOpen={forceOpen}
                      >
                        {optional}
                      </FieldMore>
                    )}
                  </form.Subscribe>
                )}
                between={
                  <>
                    <form.Field name="classCode">
                      {(field) => (
                        <Field
                          label={m.tea_field_class()}
                          error={fieldMessage(
                            field.state.meta.errors,
                            'choice',
                          )}
                          required
                        >
                          <Select
                            name={field.name}
                            value={String(field.state.value ?? '')}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                          >
                            <option value="">
                              {m.tea_class_placeholder()}
                            </option>
                            {options.classes.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      )}
                    </form.Field>
                    <form.Field name="category">
                      {(field) => (
                        <Field
                          label={m.tea_field_error()}
                          hint={m.tea_hint_next_stage()}
                          error={fieldMessage(
                            field.state.meta.errors,
                            'choice',
                          )}
                          required
                        >
                          <Select
                            name={field.name}
                            value={String(field.state.value ?? '')}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                          >
                            <option value="">
                              {m.tea_error_placeholder()}
                            </option>
                            {teaErrorTypes.map((key) => (
                              <option key={key} value={key}>
                                {categoryLabel('tea_deviation', key)}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      )}
                    </form.Field>
                  </>
                }
              />
            )}
          </form.Subscribe>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <div>
                <Button type="submit" disabled={submitting}>
                  {submitting ? m.tea_report_busy() : m.tea_report_submit()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </div>
    </div>
  )
}
