import {
  type TeaReportForm,
  teaErrorTypes,
  teaNotRegistered,
  teaReportFormFor,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PAGE_TITLE_ID, PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { useForm } from '@tanstack/react-form'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { caseErrorText } from '#/features/cases/case-words'
import { fieldMessage } from '#/features/cases/form-errors'
import { categoryLabel } from '#/features/cases/labels'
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

// /s/<slug>/tea-avvik/ny (spec 0021, AC-2, AC-3): "Meld TEA-avvik", then the receipt. The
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
      setReceipt(answer.value.reference)
    },
  })

  if (receipt) {
    return (
      <TeaReceipt
        schoolSlug={schoolSlug}
        reference={receipt}
        onAgain={() => {
          // The next report from this page is a new case.
          const next = crypto.randomUUID()
          setId(next)
          form.reset(defaultsOf(next, options))
          setReceipt(undefined)
        }}
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.tea_report_title()} lead={m.tea_report_lead()} />
      <Card className="max-w-text">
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
                between={
                  <>
                    <form.Field name="classCode">
                      {(field) => (
                        <Field
                          label={m.tea_field_class()}
                          error={fieldMessage(field.state.meta.errors)}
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
                          error={fieldMessage(field.state.meta.errors)}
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
      </Card>
    </div>
  )
}

// The receipt (AC-3): thanks, the reference, and who follows it up. Focus moves to its heading so
// a screen reader hears it at once.
function TeaReceipt({
  schoolSlug,
  reference,
  onAgain,
}: {
  readonly schoolSlug: string
  readonly reference: string
  readonly onAgain: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [])
  return (
    <div className="flex flex-col gap-6">
      <Card className="flex max-w-text flex-col gap-4">
        {/* `main` names itself by this id, as on every page (issue 164). */}
        <h1 id={PAGE_TITLE_ID} ref={heading} tabIndex={-1} className="text-2xl">
          {m.tea_receipt_title()}
        </h1>
        <p className="font-semibold">
          {m.tea_receipt_reference({ reference })}
        </p>
        <p>{m.tea_receipt_next()}</p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/s/$schoolSlug/sak/$reference"
            params={{ schoolSlug, reference }}
            className={cn(buttonStyles({ variant: 'primary' }), 'no-underline')}
          >
            {m.tea_receipt_open({ reference })}
          </Link>
          <Button variant="secondary" onClick={onAgain}>
            {m.tea_receipt_again()}
          </Button>
        </div>
      </Card>
    </div>
  )
}
