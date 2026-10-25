import {
  maxMeetingAgendaItems,
  meetingDuration,
  type NewMeetingForm,
  newMeetingForm,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Field } from '@gront-lys/ui/field'
import { FieldMore } from '@gront-lys/ui/field-more'
import { Icon } from '@gront-lys/ui/icon'
import { CircleAlert } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { useForm } from '@tanstack/react-form'
import { useId, useRef, useState } from 'react'
import { caseErrorText } from '#/features/cases/case-words'
import { fieldMessage } from '#/features/cases/form-errors'
import { categoryLabel, numericDayText } from '#/features/cases/labels'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { MeldReceipt } from '#/features/meld/meld-receipt'
import { moveButtonId, useMoveFocus } from '#/features/shell/move-focus'
import type { MeetingOptions } from './actions'
import { agendaFromTemplate } from './agenda-template'
import { createMeeting } from './server'

// What a refused create shows: the words of a rule core checked, else "try again".
const explained: readonly string[] = [
  'participant_required',
  'member_not_found',
  'field_required',
  'invalid_category',
  'forbidden',
]

function createFailure(error: string): string {
  return explained.includes(error) ? caseErrorText(error) : m.meeting_failed()
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

// The kind "Ta opp i møte" starts as (AC-13).
const escalatedCategory = 'escalated_deviation'

// "<Hva slags> <dato>", for example "Veiledning 12.11.2026": never a participant's name (AC-3).
function defaultTitle(category: string, dueOn: string): string {
  if (!category || !dueOn) return ''
  return m.meeting_title_default({
    kind: categoryLabel('meeting', category),
    date: numericDayText(dueOn),
  })
}

// The fields "Flere detaljer" holds (spec 0032, AC-20): place, purpose, the agenda (its template
// prefill does not open the fold, an error in it does) and the class, unless a deputy needs it.
const optionalFields = ['place', 'purpose', 'agenda', 'classCode'] as const

// /s/<slug>/meld/mote (spec 0020, AC-3): "Hva slags møte?" (office sees only its two kinds),
// "Deltakere" (one or more active members, each with "<Navn> får se møtet"), "Dato" (may be in
// the past, for a meeting recorded afterwards), "Klokkeslett", "Varighet" (60 minutes unless
// changed), "Sted eller lenke", "Formål", "Dagsorden" (filled in from the kind's template until
// the organiser changes it, AC-6), "Klasse" (a deputy lead needs one in their area for a
// pedagogical meeting) and "Tittel", filled in from the kind and the date until the organiser
// types their own. The browser makes the case id when the form mounts, and each agenda item's id
// when the item is made, so a double click or a retry lands on the one meeting it made, with the
// same agenda. Opened by "Ta opp i møte" (AC-13) it names the deviation, starts as "Avvik tatt opp
// i møte" with that kind's agenda, the deviation's class and its affected teachers who are still
// active members as participants, each with "<Navn> får se møtet" (and, for a restricted
// deviation, "Avviket forblir skjult for deltakerne."), and the save links the meeting to it.
export function NewMeetingPage({
  schoolSlug,
  options,
}: {
  readonly schoolSlug: string
  readonly options: MeetingOptions
}) {
  const [receipt, setReceipt] = useState<string>()
  const participantsId = useId()
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()
  // Once the organiser types a title, the kind and the date no longer change it.
  const titleEdited = useRef(false)
  // Likewise the agenda: once changed, another kind no longer replaces it.
  const agendaEdited = useRef(false)
  const agendaId = useId()
  const focusMoved = useMoveFocus()

  const from = options.source
  const startCategory =
    from && options.categories.includes(escalatedCategory)
      ? escalatedCategory
      : ''
  // The template agenda of the kind it starts as, made once with the form.
  const [startAgenda] = useState(() =>
    startCategory
      ? agendaFromTemplate(startCategory, () => crypto.randomUUID())
      : [],
  )
  const defaultValues: NewMeetingForm = {
    id,
    category: startCategory,
    participantMemberIds: [...(from?.participantMemberIds ?? [])],
    dueOn: '',
    startsAt: '',
    durationMinutes: String(meetingDuration.default),
    place: '',
    purpose: '',
    classCode: from?.classCode ?? '',
    title: '',
    agenda: startAgenda,
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: newMeetingForm },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const parsed = newMeetingForm.parse(value)
      const answer = await createMeeting({
        data: { ...parsed, id, slug: schoolSlug, sourceCaseId: from?.caseId },
      }).catch(() => undefined)
      if (!answer?.ok) {
        setFailure(
          answer && 'error' in answer
            ? createFailure(answer.error)
            : m.meeting_failed(),
        )
        return
      }
      // The next one from this page is a new case (spec 0032, AC-19: the receipt, then a new id).
      setId(crypto.randomUUID())
      titleEdited.current = false
      agendaEdited.current = false
      form.reset()
      setReceipt(answer.value.reference)
    },
  })
  // What was typed survives the phone dropping the page, with the id made when it opened, so
  // a submit after a reload still makes one case (spec 0040, AC-3).
  const draft = useDraft<typeof id>({
    formKey: draftKeys.newMeeting(from?.caseId ?? 'none'),
    form,
    base: id,
    onRestore: (at) => {
      if (typeof at === 'string') setId(at)
      titleEdited.current = true
      agendaEdited.current = true
    },
  })

  const prefillTitle = () => {
    if (titleEdited.current) return
    form.setFieldValue(
      'title',
      defaultTitle(
        text(form.getFieldValue('category')),
        text(form.getFieldValue('dueOn')),
      ),
    )
  }

  const prefillAgenda = () => {
    if (agendaEdited.current) return
    form.setFieldValue(
      'agenda',
      agendaFromTemplate(text(form.getFieldValue('category')), () =>
        crypto.randomUUID(),
      ),
    )
  }

  const nameOf = (memberId: string) =>
    options.members.find((member) => member.id === memberId)?.name ?? ''

  if (receipt) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.meeting_new_title()} />
        <MeldReceipt
          schoolSlug={schoolSlug}
          type="meeting"
          reference={receipt}
          heading={m.meeting_done({ reference: receipt })}
          text={m.meld_receipt_saved()}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.meeting_new_title()} lead={m.meeting_new_lead()} />
      <div className="flex max-w-text flex-col gap-5">
        {from ? (
          <div className="flex flex-col gap-1">
            <p className="font-medium break-words">
              {m.meeting_from_source({
                reference: from.reference,
                title: from.title,
              })}
            </p>
            <p className="text-sm text-text-muted">
              {from.type === 'hospitering'
                ? m.meeting_from_hospitering_hint()
                : m.meeting_from_source_hint()}
            </p>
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
          <form.Field name="category">
            {(field) => (
              <Field
                label={m.meeting_field_kind()}
                error={fieldMessage(field.state.meta.errors, 'choice')}
                required
              >
                <Select
                  name={field.name}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    field.handleChange(e.target.value)
                    prefillTitle()
                    prefillAgenda()
                  }}
                >
                  <option value="">{m.meeting_kind_choose()}</option>
                  {options.categories.map((category) => (
                    <option key={category} value={category}>
                      {categoryLabel('meeting', category)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="participantMemberIds">
            {(field) => {
              const chosen = field.state.value ?? []
              const error = fieldMessage(field.state.meta.errors)
              return (
                <fieldset
                  aria-describedby={`${participantsId}-hint${error ? ` ${participantsId}-error` : ''}`}
                  aria-invalid={error ? true : undefined}
                  className="flex min-w-0 flex-col gap-2"
                >
                  <legend className="mb-1 font-medium">
                    {m.meeting_field_participants()}
                    <span className="ml-2 text-sm font-normal text-text-muted">
                      {m.ui_required()}
                    </span>
                  </legend>
                  <p
                    id={`${participantsId}-hint`}
                    className="text-sm text-text-muted"
                  >
                    {m.meeting_hint_participants()}
                  </p>
                  {options.members.map((member) => (
                    <Field key={member.id} label={member.name} layout="inline">
                      <Checkbox
                        name={`${field.name}-${member.id}`}
                        checked={chosen.includes(member.id)}
                        onBlur={field.handleBlur}
                        onChange={(e) =>
                          field.handleChange(
                            e.target.checked
                              ? [...chosen, member.id]
                              : chosen.filter((x) => x !== member.id),
                          )
                        }
                      />
                    </Field>
                  ))}
                  {error ? (
                    <p
                      id={`${participantsId}-error`}
                      role="alert"
                      className="flex items-start gap-2 text-sm font-medium text-danger"
                    >
                      <span className="mt-0.5 flex">
                        <Icon icon={CircleAlert} size="sm" />
                      </span>
                      <span>{error}</span>
                    </p>
                  ) : null}
                  <div aria-live="polite" className="flex flex-col gap-1">
                    {chosen.map((memberId) => (
                      <p key={memberId} className="text-sm">
                        {m.meeting_participant_confirm({
                          name: nameOf(memberId),
                        })}
                      </p>
                    ))}
                    {from?.restricted && chosen.length > 0 ? (
                      <p className="text-sm">
                        {from.type === 'hospitering'
                          ? m.meeting_hospitering_restricted_confirm()
                          : m.meeting_source_restricted_confirm()}
                      </p>
                    ) : null}
                  </div>
                </fieldset>
              )
            }}
          </form.Field>
          <form.Field name="dueOn">
            {(field) => (
              <Field
                label={m.meeting_field_date()}
                hint={m.meeting_hint_date()}
                error={fieldMessage(field.state.meta.errors, 'date')}
                required
              >
                <Input
                  type="date"
                  name={field.name}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    field.handleChange(e.target.value)
                    prefillTitle()
                  }}
                />
              </Field>
            )}
          </form.Field>
          <div className="grid gap-6 sm:grid-cols-2">
            <form.Field name="startsAt">
              {(field) => (
                <Field
                  label={m.meeting_field_time()}
                  hint={m.meeting_hint_time()}
                  error={fieldMessage(field.state.meta.errors)}
                  required
                >
                  <Input
                    type="time"
                    name={field.name}
                    value={text(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
            <form.Field name="durationMinutes">
              {(field) => (
                <Field
                  label={m.meeting_field_duration()}
                  hint={m.meeting_hint_duration()}
                  error={fieldMessage(field.state.meta.errors)}
                  required
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    name={field.name}
                    min={meetingDuration.min}
                    max={meetingDuration.max}
                    step={15}
                    value={text(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
          </div>
          {options.classNeededForPedagogical ? (
            <form.Field name="classCode">
              {(field) => (
                <Field
                  label={m.meeting_field_class()}
                  hint={
                    options.classNeededForPedagogical
                      ? m.meeting_hint_class_deputy()
                      : undefined
                  }
                  error={fieldMessage(field.state.meta.errors, 'choice')}
                >
                  <Select
                    name={field.name}
                    value={text(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  >
                    <option value="">{m.meeting_class_none()}</option>
                    {options.classes.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </form.Field>
          ) : null}
          <form.Field name="title">
            {(field) => (
              <Field
                label={m.meeting_field_title()}
                hint={m.report_hint_title()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  name={field.name}
                  autoComplete="off"
                  maxLength={200}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    titleEdited.current = true
                    field.handleChange(e.target.value)
                  }}
                />
              </Field>
            )}
          </form.Field>

          <form.Subscribe
            selector={(state) =>
              optionalFields.some(
                (name) =>
                  (name !== 'agenda' && text(state.values[name]) !== '') ||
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
                <form.Field name="place">
                  {(field) => (
                    <Field
                      label={m.meeting_field_place()}
                      hint={m.case_hint_health()}
                      error={fieldMessage(field.state.meta.errors)}
                    >
                      <Input
                        name={field.name}
                        autoComplete="off"
                        maxLength={200}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="purpose">
                  {(field) => (
                    <Field
                      label={m.meeting_field_purpose()}
                      hint={m.case_hint_health()}
                      error={fieldMessage(field.state.meta.errors)}
                    >
                      <Textarea
                        name={field.name}
                        rows={3}
                        maxLength={500}
                        value={text(field.state.value)}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="agenda" mode="array">
                  {(list) => {
                    const rows = list.state.value ?? []
                    const edited = () => {
                      agendaEdited.current = true
                    }
                    return (
                      <fieldset
                        aria-describedby={`${agendaId}-hint ${agendaId}-health`}
                        className="flex min-w-0 flex-col gap-3"
                      >
                        <legend className="mb-1 font-medium">
                          {m.meeting_field_agenda()}
                        </legend>
                        <p
                          id={`${agendaId}-hint`}
                          className="text-sm text-text-muted"
                        >
                          {rows.length === 0 &&
                          !text(form.getFieldValue('category'))
                            ? m.meeting_agenda_choose_kind()
                            : m.meeting_hint_agenda()}
                        </p>
                        <p
                          id={`${agendaId}-health`}
                          className="text-sm text-text-muted"
                        >
                          {m.case_hint_health()}
                        </p>
                        {rows.map((row, index) => {
                          const number = index + 1
                          const last = rows.length - 1
                          return (
                            <div
                              key={row.id}
                              className="flex flex-col gap-2 rounded-control border border-border-control p-3"
                            >
                              <form.Field name={`agenda[${index}].text`}>
                                {(field) => (
                                  <Field
                                    label={m.meeting_agenda_item_heading({
                                      number,
                                    })}
                                    error={fieldMessage(
                                      field.state.meta.errors,
                                    )}
                                    required
                                  >
                                    <Input
                                      name={field.name}
                                      autoComplete="off"
                                      maxLength={500}
                                      value={text(field.state.value)}
                                      onBlur={field.handleBlur}
                                      onChange={(e) => {
                                        edited()
                                        field.handleChange(e.target.value)
                                      }}
                                    />
                                  </Field>
                                )}
                              </form.Field>
                              <div className="flex flex-wrap gap-2">
                                {index > 0 ? (
                                  <Button
                                    id={moveButtonId(row.id, 'up')}
                                    variant="ghost"
                                    onClick={() => {
                                      edited()
                                      list.moveValue(index, index - 1)
                                      focusMoved(row.id, 'up')
                                    }}
                                  >
                                    {m.meeting_agenda_move_up({ number })}
                                  </Button>
                                ) : null}
                                {index < last ? (
                                  <Button
                                    id={moveButtonId(row.id, 'down')}
                                    variant="ghost"
                                    onClick={() => {
                                      edited()
                                      list.moveValue(index, index + 1)
                                      focusMoved(row.id, 'down')
                                    }}
                                  >
                                    {m.meeting_agenda_move_down({ number })}
                                  </Button>
                                ) : null}
                                <Button
                                  variant="ghost"
                                  onClick={() => {
                                    edited()
                                    list.removeValue(index)
                                  }}
                                >
                                  {m.meeting_agenda_remove({ number })}
                                </Button>
                              </div>
                            </div>
                          )
                        })}
                        {rows.length < maxMeetingAgendaItems ? (
                          <div>
                            <Button
                              variant="secondary"
                              onClick={() => {
                                edited()
                                list.pushValue({
                                  id: crypto.randomUUID(),
                                  text: '',
                                  ownerMemberId: '',
                                })
                              }}
                            >
                              {m.meeting_agenda_add()}
                            </Button>
                          </div>
                        ) : (
                          <p className="text-sm text-text-muted">
                            {m.meeting_agenda_max({
                              max: maxMeetingAgendaItems,
                            })}
                          </p>
                        )}
                      </fieldset>
                    )
                  }}
                </form.Field>
                {options.classNeededForPedagogical ? null : (
                  <form.Field name="classCode">
                    {(field) => (
                      <Field
                        label={m.meeting_field_class()}
                        hint={
                          options.classNeededForPedagogical
                            ? m.meeting_hint_class_deputy()
                            : undefined
                        }
                        error={fieldMessage(field.state.meta.errors, 'choice')}
                      >
                        <Select
                          name={field.name}
                          value={text(field.state.value)}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                        >
                          <option value="">{m.meeting_class_none()}</option>
                          {options.classes.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    )}
                  </form.Field>
                )}
              </FieldMore>
            )}
          </form.Subscribe>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <div>
                <Button type="submit" disabled={submitting}>
                  {submitting ? m.meeting_busy() : m.meeting_submit()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </div>
    </div>
  )
}
