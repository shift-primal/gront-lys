import {
  followUpCategories,
  type NewFollowUpForm,
  newFollowUpFormFor,
  severities,
} from '@gront-lys/core/cases'
import type { ClassOption, MemberOption } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Field } from '@gront-lys/ui/field'
import { FieldMore } from '@gront-lys/ui/field-more'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { useForm } from '@tanstack/react-form'
import { useId, useState } from 'react'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { MeldReceipt } from '#/features/meld/meld-receipt'
import { caseErrorText } from './case-words'
import type { FollowUpSource } from './follow-up-actions'
import { fieldMessage } from './form-errors'
import { categoryLabel, severityLabel } from './labels'
import { createFollowUp } from './server'

// What a refused create shows: the words of a rule core checked, else "try again".
const explained: readonly string[] = [
  'due_in_past',
  'date_in_future',
  'owner_not_active',
  'member_not_found',
  'invalid_category',
  'forbidden',
  'cannot_spawn',
  'invalid_source',
]

function createFailure(error: string): string {
  return explained.includes(error) ? caseErrorText(error) : m.follow_up_failed()
}

// The fields under "Flere detaljer" (spec 0032, AC-20): it opens by itself when one has a value or
// an error, so a prefill from a case or a refused submit shows it.
const detailFields = [
  'text',
  'foundOn',
  'category',
  'severity',
  'classCode',
  'affectedMemberIds',
] as const

const text = (value: unknown) => (typeof value === 'string' ? value : '')

// /s/<slug>/meld/tiltak (spec 0019, AC-2): "Tittel", "Ansvarlig" (the creator unless they pick
// another) and "Frist" (not before today), then, collapsed under "Flere detaljer": "Beskrivelse",
// "Når ble behovet oppdaget?" (not after today), "Hva slags", "Prioritet", "Klasse" and "Gjelder
// lærere" (any number of active teaching members, each with "<Navn> får se saken"). The browser
// makes the case id when the form mounts, so a double click or a retry lands on the one case it
// made. Opened by "Opprett tiltak" (spec 0019, AC-10) it names its source, with the source's
// class and its affected teachers filled in and "Flere detaljer" open so they show; the title
// stays empty. From a meeting decision (spec 0020, AC-8) the decision's text is the description,
// and the save sends the decision, so the follow up links to its root. Saving links the follow up to the source.
export function FollowUpPage({
  schoolSlug,
  members,
  teachers,
  classes,
  creatorMemberId,
  today,
  source,
}: {
  readonly schoolSlug: string
  readonly members: readonly MemberOption[]
  readonly teachers: readonly MemberOption[]
  readonly classes: readonly ClassOption[]
  readonly creatorMemberId: string
  readonly today: string
  readonly source?: FollowUpSource
}) {
  const affectedId = useId()
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()
  const [receipt, setReceipt] = useState<string>()
  const prefilled =
    source !== undefined &&
    (source.classCode !== undefined ||
      source.affectedMemberIds.length > 0 ||
      source.text !== undefined)

  const defaultValues: NewFollowUpForm = {
    id,
    title: '',
    ownerMemberId: creatorMemberId,
    dueOn: '',
    text: source?.text ?? '',
    foundOn: '',
    category: '',
    severity: '',
    classCode: source?.classCode ?? '',
    affectedMemberIds: [...(source?.affectedMemberIds ?? [])],
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: newFollowUpFormFor(today) },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const parsed = newFollowUpFormFor(today).parse(value)
      const answer = await createFollowUp({
        data: {
          ...parsed,
          id,
          slug: schoolSlug,
          sourceCaseId: source?.caseId,
          sourceEventId: source?.decisionEventId,
        },
      }).catch(() => undefined)
      if (!answer?.ok) {
        setFailure(
          answer && 'error' in answer
            ? createFailure(answer.error)
            : m.follow_up_failed(),
        )
        return
      }
      // The next one from this page is a new case (spec 0032, AC-19: the receipt, then a new id).
      setId(crypto.randomUUID())
      form.reset()
      setReceipt(answer.value.reference)
    },
  })
  // What was typed survives the phone dropping the page, with the id made when it opened, so
  // a submit after a reload still makes one case (spec 0040, AC-3).
  const draft = useDraft<typeof id>({
    formKey: draftKeys.newFollowUp(
      source ? `${source.caseId}:${source.decisionEventId ?? 'none'}` : 'none',
    ),
    form,
    base: id,
    onRestore: (at) => {
      if (typeof at === 'string') setId(at)
    },
  })

  if (receipt) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.follow_up_new_title()} />
        <MeldReceipt
          schoolSlug={schoolSlug}
          type="follow_up"
          reference={receipt}
          heading={m.follow_up_done({ reference: receipt })}
          text={m.meld_receipt_saved()}
        />
      </div>
    )
  }

  const nameOf = (memberId: string) =>
    teachers.find((t) => t.id === memberId)?.name ?? ''

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.follow_up_new_title()}
        lead={m.follow_up_new_lead()}
      />
      <div className="flex max-w-text flex-col gap-5">
        {source ? (
          <div className="flex flex-col gap-1">
            <p className="font-medium break-words">
              {m.follow_up_from_source({
                reference: source.reference,
                title: source.title,
              })}
            </p>
            {prefilled ? (
              <p className="text-sm text-text-muted">
                {m.follow_up_from_source_hint()}
              </p>
            ) : null}
          </div>
        ) : null}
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
          <form.Field name="title">
            {(field) => (
              <Field
                label={m.follow_up_field_title()}
                hint={m.report_hint_title()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  name={field.name}
                  autoComplete="off"
                  maxLength={200}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="ownerMemberId">
            {(field) => (
              <Field
                label={m.follow_up_field_owner()}
                hint={m.follow_up_hint_owner()}
                error={fieldMessage(field.state.meta.errors, 'choice')}
                required
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="dueOn">
            {(field) => (
              <Field
                label={m.follow_up_field_due()}
                hint={m.follow_up_hint_due()}
                error={fieldMessage(field.state.meta.errors, 'date')}
                required
              >
                <Input
                  type="date"
                  name={field.name}
                  min={today}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>

          <form.Subscribe
            selector={(state) =>
              detailFields.some((name) => {
                const value = state.values[name]
                const filled = Array.isArray(value)
                  ? value.length > 0
                  : String(value ?? '') !== ''
                return filled || (state.fieldMeta[name]?.errors.length ?? 0) > 0
              })
            }
          >
            {(forceOpen) => (
              <FieldMore
                label={m.meld_more()}
                note={m.meld_more_optional()}
                forceOpen={forceOpen}
              >
                <form.Field name="text">
                  {(field) => (
                    <Field
                      label={m.follow_up_field_text()}
                      hint={m.case_hint_health()}
                      error={fieldMessage(field.state.meta.errors)}
                    >
                      <Textarea
                        name={field.name}
                        rows={5}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="foundOn">
                  {(field) => (
                    <Field
                      label={m.follow_up_field_found_on()}
                      hint={m.follow_up_hint_found_on_create()}
                      error={fieldMessage(field.state.meta.errors, 'date')}
                    >
                      <Input
                        type="date"
                        name={field.name}
                        max={today}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="category">
                  {(field) => (
                    <Field
                      label={m.follow_up_field_kind()}
                      error={fieldMessage(field.state.meta.errors, 'choice')}
                    >
                      <Select
                        name={field.name}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      >
                        <option value="">{m.case_category_none()}</option>
                        {followUpCategories.map((category) => (
                          <option key={category} value={category}>
                            {categoryLabel('follow_up', category)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                </form.Field>
                <form.Field name="severity">
                  {(field) => (
                    <Field
                      label={m.follow_up_field_priority()}
                      error={fieldMessage(field.state.meta.errors, 'choice')}
                    >
                      <Select
                        name={field.name}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      >
                        <option value="">{severityLabel(undefined)}</option>
                        {severities.map((severity) => (
                          <option key={severity} value={severity}>
                            {severityLabel(severity)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                </form.Field>
                <form.Field name="classCode">
                  {(field) => (
                    <Field
                      label={m.follow_up_field_class()}
                      error={fieldMessage(field.state.meta.errors, 'choice')}
                    >
                      <Select
                        name={field.name}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      >
                        <option value="">{m.follow_up_class_none()}</option>
                        {classes.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                </form.Field>
                <form.Field name="affectedMemberIds">
                  {(field) => {
                    const chosen = field.state.value ?? []
                    return (
                      <fieldset
                        aria-describedby={`${affectedId}-hint`}
                        className="flex min-w-0 flex-col gap-2"
                      >
                        <legend className="mb-1 font-medium">
                          {m.follow_up_field_affected()}
                        </legend>
                        <p
                          id={`${affectedId}-hint`}
                          className="text-sm text-text-muted"
                        >
                          {m.follow_up_hint_affected()}
                        </p>
                        {teachers.map((teacher) => (
                          <Field
                            key={teacher.id}
                            label={teacher.name}
                            layout="inline"
                          >
                            <Checkbox
                              name={`${field.name}-${teacher.id}`}
                              checked={chosen.includes(teacher.id)}
                              onBlur={field.handleBlur}
                              onChange={(e) =>
                                field.handleChange(
                                  e.target.checked
                                    ? [...chosen, teacher.id]
                                    : chosen.filter((x) => x !== teacher.id),
                                )
                              }
                            />
                          </Field>
                        ))}
                        <div aria-live="polite" className="flex flex-col gap-1">
                          {chosen.map((memberId) => (
                            <p key={memberId} className="text-sm">
                              {m.follow_up_affected_confirm({
                                name: nameOf(memberId),
                              })}
                            </p>
                          ))}
                        </div>
                      </fieldset>
                    )
                  }}
                </form.Field>
              </FieldMore>
            )}
          </form.Subscribe>

          <InlineStatus tone="danger">{failure}</InlineStatus>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <div>
                <Button type="submit" disabled={submitting}>
                  {submitting ? m.follow_up_busy() : m.follow_up_submit()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </div>
    </div>
  )
}
