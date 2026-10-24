/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type NewCaseType = 'deviation' | 'tea_deviation'

export type NewCaseProps = {
  readonly schoolName: string
  readonly caseType: NewCaseType
  readonly reference: string
  // `YYYY-MM-DD`, only for a case with a deadline.
  readonly dueOn?: string
  // The case under Saker, built by the worker from its own origin (spec 0037, AC-6).
  readonly link: string
}

const kindWords: Readonly<Record<NewCaseType, () => string>> = {
  deviation: () => m.email_new_case_kind_deviation({}, locale),
  tea_deviation: () => m.email_new_case_kind_tea_deviation({}, locale),
}

const bodyWords: Readonly<
  Record<
    NewCaseType,
    (words: { schoolName: string; reference: string }) => string
  >
> = {
  deviation: (words) => m.email_new_case_body_deviation(words, locale),
  tea_deviation: (words) => m.email_new_case_body_tea_deviation(words, locale),
}

// "28. oktober": the date as written, read at UTC midnight so no time zone moves the day.
const dayMonthFormat = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

export function dayMonth(day: string): string {
  return dayMonthFormat.format(new Date(`${day}T00:00:00Z`))
}

// The subject (spec 0037, AC-7): the kind, and the deadline when there is one.
export function newCaseSubject(props: {
  readonly caseType: NewCaseType
  readonly dueOn?: string | undefined
}): string {
  const kind = kindWords[props.caseType]()
  return props.dueOn === undefined
    ? m.email_new_case_subject({ kind }, locale)
    : m.email_new_case_subject_due({ kind, due: dayMonth(props.dueOn) }, locale)
}

// The faglig leder's notice that someone else reported an avvik or a TEA avvik (spec 0037,
// AC-7). It names the kind, the reference, the school and the deadline, never what was reported
// or by whom.
export function NewCaseEmail(props: NewCaseProps) {
  const school = { schoolName: props.schoolName }
  const due =
    props.dueOn === undefined
      ? []
      : [m.email_new_case_due({ due: dayMonth(props.dueOn) }, locale)]
  return (
    <Layout
      preview={m.email_new_case_preview(school, locale)}
      paragraphs={[
        ...paragraphsOf(
          bodyWords[props.caseType]({ ...school, reference: props.reference }),
        ),
        ...due,
        m.email_new_case_open({}, locale),
      ]}
      button={m.email_new_case_button({}, locale)}
      link={props.link}
      footer={m.email_new_case_footer(school, locale)}
    />
  )
}

NewCaseEmail.PreviewProps = {
  ...previewData.new_case,
} satisfies NewCaseProps

// The preview server needs a default export.
export default NewCaseEmail
