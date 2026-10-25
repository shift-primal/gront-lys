import {
  type AgendaForm,
  agendaForm,
  type LeaderNoteForm,
  leaderNoteForm,
  type MeetingAgenda,
  type MeetingLeaderNote,
  type MeetingMinutes,
  type MeetingPlan,
  type MinutesForm,
  maxMeetingAgendaItems,
  minutesForm,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useForm, useStore } from '@tanstack/react-form'
import { type AnyRouter, useRouter } from '@tanstack/react-router'
import { type ReactNode, useId, useRef, useState } from 'react'
import { EditableSection } from '#/features/shell/editable-section'
import { moveButtonId, useMoveFocus } from '#/features/shell/move-focus'
import type { CasePageData, DocumentData } from './actions'
import { fieldMessage } from './form-errors'
import { sectionLabel } from './labels'
import { MoveMeetingButton } from './meeting-move'
import { saveAnswer } from './save-answer'
import { type CaseBase, useCaseSectionDraft } from './section-draft'
import { saveCaseSection, saveMinutesAndClose } from './server'

// A meeting's sections (spec 0020, AC-4, AC-5). "Tid og sted" is a read view that changes only
// through "Flytt møtet" (AC-7). "Dagsorden", "Referat" and "Leders notat" are document sections the organiser
// (the owner) and leaders write, each saved on its own through spec 0018's `saveCaseSection`
// against the section's own version; saving what is already saved writes nothing. "Vedtak" is an
// entries section and uses `EntriesSection`. The page shows "Leders notat" only when the server
// sent it, which it does for a leader of the meeting alone.

type Props = {
  readonly page: CasePageData
  readonly schoolSlug: string
}

type MeetingDocumentKey = 'agenda' | 'minutes' | 'leader_note'

function save(
  props: Props & { readonly router: AnyRouter },
  key: MeetingDocumentKey,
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

function notSent(): SectionSaveResult {
  return { ok: false, kind: 'error', message: m.case_error_fields() }
}

// A parsed form without its blank optional fields, as a section stores it.
function defined(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  )
}

function ReadOnly({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  const titleId = useId()
  return (
    <SectionBlock title={title} titleId={titleId}>
      {children}
    </SectionBlock>
  )
}

// "Tid og sted" (AC-4): the time, the length, where and what for, as "Nytt møte" saved them. The
// date is "Dato" in "Ansvar og frist". "Flytt møtet" (AC-7) changes them, the date included.
export function MeetingPlanSection({
  page,
  schoolSlug,
  doc,
}: Props & { readonly doc: DocumentData<MeetingPlan> }) {
  const plan = doc.content
  const titleId = useId()
  return (
    <SectionBlock
      title={sectionLabel('meeting', 'plan')}
      titleId={titleId}
      action={
        page.canMoveMeeting ? (
          <MoveMeetingButton page={page} schoolSlug={schoolSlug} doc={doc} />
        ) : null
      }
    >
      <DescriptionList
        items={[
          {
            term: m.meeting_plan_time(),
            detail: plan?.startsAt ?? m.meeting_plan_none(),
          },
          {
            term: m.meeting_plan_duration(),
            detail: plan
              ? m.meeting_plan_duration_value({
                  minutes: plan.durationMinutes,
                })
              : m.meeting_plan_none(),
          },
          {
            term: m.meeting_plan_place(),
            detail: (
              <span className="break-words">
                {plan?.place ?? m.meeting_plan_none()}
              </span>
            ),
          },
          {
            term: m.meeting_plan_purpose(),
            detail: (
              <span className="break-words whitespace-pre-line">
                {plan?.purpose ?? m.meeting_plan_none()}
              </span>
            ),
          },
        ]}
      />
    </SectionBlock>
  )
}

function agendaFormOf(content: MeetingAgenda | undefined): AgendaForm {
  return {
    items: (content?.items ?? []).map((item) => ({
      id: item.id,
      text: item.text,
      ownerMemberId: item.ownerMemberId ?? '',
    })),
  }
}

// "Dagsorden" (AC-4, AC-6): the items in order, each perhaps with who brings it. "Endre" adds,
// edits, removes and moves items; each item keeps the id it was made with.
export function AgendaSection(
  props: Props & { readonly doc: DocumentData<MeetingAgenda> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: agendaFormOf(doc.content),
    validators: { onSubmit: agendaForm },
    onSubmit: async ({ value }) => {
      const parsed = agendaForm.parse(value)
      answer.current = await save(
        { ...props, router },
        'agenda',
        draft.base(),
        {
          items: parsed.items.map(defined),
        },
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
    section: 'agenda',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'agenda')
  const items = doc.content?.items ?? []
  const owners = page.agendaOwnerOptions ?? []
  const focusMoved = useMoveFocus()

  const read = () =>
    items.length === 0 ? (
      <p>{m.meeting_agenda_empty()}</p>
    ) : (
      <ol className="flex list-decimal flex-col gap-2 pl-6">
        {items.map((item) => (
          <li key={item.id} className="break-words">
            <span>{item.text}</span>
            {item.ownerMemberId && page.names[item.ownerMemberId] ? (
              <span className="block text-sm text-text-muted">
                {m.meeting_agenda_owner({
                  name: page.names[item.ownerMemberId] ?? '',
                })}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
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
      renderRead={read}
      renderEdit={() => (
        <form.Field name="items" mode="array">
          {(list) => (
            <div className="flex flex-col gap-4">
              {list.state.value.length === 0 ? (
                <p>{m.meeting_agenda_empty()}</p>
              ) : (
                <p className="text-sm text-text-muted">
                  {m.case_hint_health()}
                </p>
              )}
              {list.state.value.map((row, index) => {
                const number = index + 1
                const last = list.state.value.length - 1
                return (
                  <fieldset
                    key={row.id}
                    className="flex flex-col gap-3 rounded-control border border-border-control p-3"
                  >
                    <legend className="px-1 font-semibold">
                      {m.meeting_agenda_item_heading({ number })}
                    </legend>
                    <form.Field name={`items[${index}].text`}>
                      {(field) => (
                        <Field
                          label={m.meeting_agenda_field_text()}
                          error={fieldMessage(field.state.meta.errors)}
                          required
                        >
                          <Input
                            name={field.name}
                            autoComplete="off"
                            maxLength={500}
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                          />
                        </Field>
                      )}
                    </form.Field>
                    <form.Field name={`items[${index}].ownerMemberId`}>
                      {(field) => (
                        <Field
                          label={m.meeting_agenda_field_owner()}
                          error={fieldMessage(field.state.meta.errors)}
                        >
                          <Select
                            name={field.name}
                            value={String(field.state.value ?? '')}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                          >
                            <option value="">
                              {m.meeting_agenda_owner_none()}
                            </option>
                            {owners.map((owner) => (
                              <option key={owner.id} value={owner.id}>
                                {owner.name}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      )}
                    </form.Field>
                    <div className="flex flex-wrap gap-2">
                      {index > 0 ? (
                        <Button
                          id={moveButtonId(row.id, 'up')}
                          variant="ghost"
                          onClick={() => {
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
                            list.moveValue(index, index + 1)
                            focusMoved(row.id, 'down')
                          }}
                        >
                          {m.meeting_agenda_move_down({ number })}
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        onClick={() => list.removeValue(index)}
                      >
                        {m.meeting_agenda_remove({ number })}
                      </Button>
                    </div>
                  </fieldset>
                )
              })}
              {list.state.value.length < maxMeetingAgendaItems ? (
                <div>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      list.pushValue({
                        id: crypto.randomUUID(),
                        text: '',
                        ownerMemberId: '',
                      })
                    }
                  >
                    {m.meeting_agenda_add()}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-text-muted">
                  {m.meeting_agenda_max({ max: maxMeetingAgendaItems })}
                </p>
              )}
            </div>
          )}
        </form.Field>
      )}
      restored={draft.restored}
      onSave={onSave}
      onKeepMine={() => {
        draft.againstNewest()
        return onSave()
      }}
      onCancel={() => {
        form.reset(agendaFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

function minutesFormOf(content: MeetingMinutes | undefined): MinutesForm {
  return {
    summary: content?.summary ?? '',
    mainPoints: content?.mainPoints ?? '',
    conclusion: content?.conclusion ?? '',
  }
}

const minutesFields = [
  {
    name: 'summary',
    label: () => m.meeting_minutes_field_summary(),
    rows: 6,
    max: 10000,
    required: true,
  },
  {
    name: 'mainPoints',
    label: () => m.meeting_minutes_field_main_points(),
    rows: 6,
    max: 10000,
    required: false,
  },
  {
    name: 'conclusion',
    label: () => m.meeting_minutes_field_conclusion(),
    rows: 4,
    max: 4000,
    required: false,
  },
] as const

// "Referat" (AC-4): the summary, the main points and the conclusion. Everyone on the meeting
// reads it; the organiser and leaders write it. "Lagre referat og lukk" (AC-10) saves and closes
// in one change through `saveMinutesAndClose`, offered while "Neste steg" offers the close and
// the meeting is held (its date not after today); with decisions still open it saves alone and
// says how many need their follow up, beside the section.
export function MinutesSection(
  props: Props & { readonly doc: DocumentData<MeetingMinutes> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  // Set by "Lagre referat og lukk" just before it submits the section's form.
  const closing = useRef(false)
  const [openLeft, setOpenLeft] = useState<number | undefined>()
  const closeMove = page.offered.moves.find(
    (move) => move.to === 'closed' && move.blocked !== 'meeting_in_future',
  )

  async function saveAndClose(
    content: Record<string, unknown>,
  ): Promise<SectionSaveResult> {
    let left = 0
    let closed = false
    const at = draft.base()
    const result = await saveAnswer(
      async () => {
        const reply = await saveMinutesAndClose({
          data: {
            slug: props.schoolSlug,
            caseId: page.caseId,
            seenEventId: at.seenEventId,
            expectedVersion: page.version,
            expectedSectionVersion: at.version,
            content,
            close: true,
          },
        })
        if (reply.ok) {
          left = reply.value.openDecisions
          closed = reply.value.closed
        }
        return reply
      },
      { page, router },
    )
    if (result.ok) {
      setOpenLeft(left > 0 ? left : undefined)
      if (closed) toast({ title: m.meeting_minutes_closed() })
    }
    return result
  }

  const form = useForm({
    defaultValues: minutesFormOf(doc.content),
    validators: { onSubmit: minutesForm },
    onSubmit: async ({ value }) => {
      const parsed = minutesForm.parse(value)
      setOpenLeft(undefined)
      answer.current = closing.current
        ? await saveAndClose(defined(parsed))
        : await save(
            { ...props, router },
            'minutes',
            draft.base(),
            defined(parsed),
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
    section: 'minutes',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'minutes')
  const minutes = doc.content

  const read = () =>
    minutes ? (
      <DescriptionList
        items={minutesFields.map((f) => ({
          term: f.label(),
          detail: (
            <span className="break-words whitespace-pre-wrap">
              {minutes[f.name] ?? m.meeting_minutes_none()}
            </span>
          ),
        }))}
      />
    ) : (
      <p>{m.meeting_minutes_empty()}</p>
    )

  if (!doc.canSave) return <ReadOnly title={title}>{read()}</ReadOnly>

  async function onSave(): Promise<SectionSaveResult> {
    answer.current = undefined
    try {
      await form.handleSubmit()
    } finally {
      closing.current = false
    }
    return answer.current ?? notSent()
  }

  return (
    <div className="flex flex-col gap-2">
      <EditableSection
        title={title}
        isDirty={dirty}
        restored={draft.restored}
        renderRead={read}
        renderEdit={() => (
          <div className="flex flex-col gap-4">
            {minutesFields.map((f) => (
              <form.Field key={f.name} name={f.name}>
                {(field) => (
                  <Field
                    label={f.label()}
                    hint={m.case_hint_health()}
                    error={fieldMessage(field.state.meta.errors)}
                    required={f.required}
                  >
                    <Textarea
                      name={field.name}
                      rows={f.rows}
                      maxLength={f.max}
                      value={String(field.state.value ?? '')}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
            ))}
            {closeMove ? (
              <div>
                <Button
                  variant="secondary"
                  onClick={(event) => {
                    closing.current = true
                    event.currentTarget.form?.requestSubmit()
                  }}
                >
                  {m.meeting_minutes_save_close()}
                </Button>
              </div>
            ) : null}
          </div>
        )}
        onSave={onSave}
        onKeepMine={() => {
          draft.againstNewest()
          return onSave()
        }}
        onCancel={() => {
          form.reset(minutesFormOf(doc.content))
          void router.invalidate()
        }}
        labels={{ conflict: m.case_conflict() }}
      />
      {/* Always in the page, so the count is announced when it appears. */}
      <InlineStatus tone="warning">
        {openLeft === undefined
          ? undefined
          : m.case_error_decisions_open({ n: openLeft })}
      </InlineStatus>
    </div>
  )
}

function noteFormOf(content: MeetingLeaderNote | undefined): LeaderNoteForm {
  return { text: content?.text ?? '' }
}

// "Leders notat" (AC-5): a leader's private note on the meeting. The server sends it to a leader
// of the meeting only, so participants, teachers and an office organiser never see it, its
// timeline lines, or that it exists.
export function LeaderNoteSection(
  props: Props & { readonly doc: DocumentData<MeetingLeaderNote> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: noteFormOf(doc.content),
    validators: { onSubmit: leaderNoteForm },
    onSubmit: async ({ value }) => {
      const parsed = leaderNoteForm.parse(value)
      answer.current = await save(
        { ...props, router },
        'leader_note',
        draft.base(),
        parsed,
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
    section: 'leader_note',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'leader_note')

  const read = () => (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">{m.meeting_leader_note_lead()}</p>
      <p className="whitespace-pre-wrap break-words">
        {doc.content?.text ?? m.meeting_leader_note_empty()}
      </p>
    </div>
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
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">
            {m.meeting_leader_note_lead()}
          </p>
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.meeting_leader_note_field()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={6}
                  maxLength={10000}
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
        form.reset(noteFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
