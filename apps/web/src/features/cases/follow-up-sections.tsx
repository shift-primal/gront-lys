import {
  type FollowUpDescription,
  type FollowUpDescriptionForm,
  type FollowUpSubtask,
  type FollowUpSubtasks,
  followUpDescriptionForm,
  followUpDescriptionFormFor,
  maxFollowUpSubtasks,
  type SubtasksForm,
  subtaskOverdue,
  subtasksForm,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { useForm, useStore } from '@tanstack/react-form'
import { type AnyRouter, useRouter } from '@tanstack/react-router'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { EditableSection } from '#/features/shell/editable-section'
import { moveButtonId, useMoveFocus } from '#/features/shell/move-focus'
import type { CasePageData, DocumentData } from './actions'
import { caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'
import { dayText, sectionLabel } from './labels'
import { saveAnswer } from './save-answer'
import { type CaseBase, useCaseSectionDraft } from './section-draft'
import { saveCaseSection } from './server'

// A follow up's "Beskrivelse" and "Deloppgaver" (spec 0019, AC-3, AC-4): document sections the
// leader and the owner write, which the teachers it concerns and the controller read. Both save
// through spec 0018's `saveCaseSection`, against the section's own version. "Fremdrift" is
// an entries section and uses `EntriesSection`.

type Props = {
  readonly page: CasePageData
  readonly schoolSlug: string
}

function send(
  props: Props,
  key: 'description' | 'subtasks',
  at: CaseBase,
  content: Record<string, unknown>,
) {
  return saveCaseSection({
    data: {
      slug: props.schoolSlug,
      caseId: props.page.caseId,
      seenEventId: at.seenEventId,
      key,
      content,
      expectedSectionVersion: at.version,
    },
  })
}

function save(
  props: Props & { readonly router: AnyRouter },
  key: 'description' | 'subtasks',
  at: CaseBase,
  content: Record<string, unknown>,
): Promise<SectionSaveResult> {
  return saveAnswer(() => send(props, key, at, content), {
    page: props.page,
    router: props.router,
  })
}

function notSent(): SectionSaveResult {
  return { ok: false, kind: 'error', message: m.case_error_fields() }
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

function descriptionFormOf(
  content: FollowUpDescription | undefined,
): FollowUpDescriptionForm {
  return { text: content?.text ?? '', foundOn: content?.foundOn ?? '' }
}

// "Beskrivelse" (AC-3): what must be done, and when the need was found.
export function FollowUpDescriptionSection(
  props: Props & { readonly doc: DocumentData<FollowUpDescription> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: descriptionFormOf(doc.content),
    validators: { onSubmit: followUpDescriptionFormFor(page.today) },
    onSubmit: async ({ value }) => {
      const parsed = followUpDescriptionForm.parse(value)
      const content = Object.fromEntries(
        Object.entries(parsed).filter(([, v]) => v !== undefined),
      )
      answer.current = await save(
        { ...props, router },
        'description',
        draft.base(),
        content,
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
    section: 'description',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'description')

  const read = () => (
    <div className="flex flex-col gap-4">
      <p className="whitespace-pre-wrap break-words">
        {doc.content?.text ?? m.case_description_empty()}
      </p>
      <DescriptionList
        items={[
          {
            term: m.follow_up_detail_found_on(),
            detail: doc.content?.foundOn
              ? dayText(doc.content.foundOn, true)
              : m.case_detail_none(),
          },
        ]}
      />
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
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.follow_up_field_description()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={6}
                  value={field.state.value}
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
                hint={m.follow_up_hint_found_on()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Input
                  type="date"
                  name={field.name}
                  max={page.today}
                  value={String(field.state.value ?? '')}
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
        form.reset(descriptionFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

function subtasksFormOf(content: FollowUpSubtasks | undefined): SubtasksForm {
  return {
    items: (content?.items ?? []).map((item) => ({
      id: item.id,
      text: item.text,
      dueOn: item.dueOn ?? '',
      done: item.doneOn !== undefined,
    })),
  }
}

// The whole list as a save sends it: each item done or not, never a date (AC-4).
function itemsOf(
  items: readonly FollowUpSubtask[],
  tick?: { readonly id: string; readonly done: boolean },
) {
  return items.map((item) => ({
    id: item.id,
    text: item.text,
    ...(item.dueOn !== undefined ? { dueOn: item.dueOn } : {}),
    done: item.id === tick?.id ? tick.done : item.doneOn !== undefined,
  }))
}

// What one subtask says beside its text: done and when, or its deadline and "Forfalt".
function SubtaskStatus({
  item,
  today,
}: {
  readonly item: FollowUpSubtask
  readonly today: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
      {item.doneOn ? (
        <Badge tone="ok">
          {m.subtask_done_on({ day: dayText(item.doneOn) })}
        </Badge>
      ) : null}
      {item.dueOn ? (
        <span>{m.subtask_due({ day: dayText(item.dueOn) })}</span>
      ) : null}
      {subtaskOverdue(item, today) ? (
        <Badge tone="danger">{m.follow_ups_overdue()}</Badge>
      ) : null}
    </div>
  )
}

// "Deloppgaver" (AC-3, AC-4): a checklist. The leader and the owner tick an item done right in
// the list, each tick a whole-section save against the version this page loaded (someone else's
// save first answers `stale`, and the page reloads); "Endre" adds, edits, removes and reorders
// them. Everyone else who reads the follow up sees the list and what is done. Open subtasks
// never block a step.
export function SubtasksSection(
  props: Props & { readonly doc: DocumentData<FollowUpSubtasks> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const [ticking, setTicking] = useState<
    { readonly id: string; readonly done: boolean } | undefined
  >()
  const [tickStatus, setTickStatus] = useState<string | undefined>()
  const [tickFailure, setTickFailure] = useState<string | undefined>()
  const focusMoved = useMoveFocus()
  const form = useForm({
    defaultValues: subtasksFormOf(doc.content),
    validators: { onSubmit: subtasksForm },
    onSubmit: async ({ value }) => {
      const parsed = subtasksForm.parse(value)
      const items = parsed.items.map((item) => ({
        id: item.id,
        text: item.text,
        ...(item.dueOn !== undefined ? { dueOn: item.dueOn } : {}),
        done: item.done,
      }))
      answer.current = await save(
        { ...props, router },
        'subtasks',
        draft.base(),
        { items },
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
    section: 'subtasks',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'subtasks')
  const items = doc.content?.items ?? []
  // A tick saves outside the edit form, so the form follows each new version while nobody is
  // typing in it; otherwise "Endre" would save the done states as they were when the page loaded.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the version is the trigger
  useEffect(() => {
    if (!form.state.isDirty) form.reset(subtasksFormOf(doc.content))
  }, [doc.version])

  async function tick(item: FollowUpSubtask, done: boolean) {
    if (ticking) return
    setTickFailure(undefined)
    setTickStatus(undefined)
    setTicking({ id: item.id, done })
    try {
      const at = { version: doc.version, seenEventId: page.seenEventId }
      const result = await send(props, 'subtasks', at, {
        items: itemsOf(items, { id: item.id, done }),
      })
      if (result.ok) {
        setTickStatus(
          done
            ? m.subtask_ticked({ text: item.text })
            : m.subtask_unticked({ text: item.text }),
        )
      } else {
        setTickFailure(
          'stale' in result && result.stale
            ? m.subtasks_stale()
            : caseErrorText(result.error),
        )
      }
      await router.invalidate()
    } catch {
      setTickFailure(m.case_error_failed())
    } finally {
      setTicking(undefined)
    }
  }

  const read = () => (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <p>{m.subtasks_empty()}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const checked =
              ticking?.id === item.id ? ticking.done : item.doneOn !== undefined
            return (
              <li
                key={item.id}
                className="flex flex-col gap-1 border-b border-border pb-3 last:border-b-0 last:pb-0"
              >
                {doc.canSave ? (
                  <Field label={item.text} layout="inline">
                    {/* aria-disabled, not disabled: disabling the box just ticked would
                        drop the keyboard focus to the page (issue 164); `tick` ignores a
                        second one while a save runs. */}
                    <Checkbox
                      name={`subtask-${item.id}`}
                      checked={checked}
                      aria-disabled={ticking !== undefined || undefined}
                      onChange={(e) => void tick(item, e.target.checked)}
                    />
                  </Field>
                ) : (
                  <p className="break-words font-medium">
                    {item.text}
                    <VisuallyHidden>
                      {' '}
                      {item.doneOn
                        ? m.subtask_state_done()
                        : m.subtask_state_open()}
                    </VisuallyHidden>
                  </p>
                )}
                <SubtaskStatus item={item} today={page.today} />
              </li>
            )
          })}
        </ul>
      )}
      <InlineStatus tone="ok">{tickStatus}</InlineStatus>
      <InlineStatus tone="danger">{tickFailure}</InlineStatus>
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
        <form.Field name="items" mode="array">
          {(list) => (
            <div className="flex flex-col gap-4">
              {list.state.value.length === 0 ? (
                <p>{m.subtasks_empty()}</p>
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
                      {m.subtask_heading({ number })}
                    </legend>
                    <form.Field name={`items[${index}].text`}>
                      {(field) => (
                        <Field
                          label={m.subtask_field_text()}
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
                    <form.Field name={`items[${index}].dueOn`}>
                      {(field) => (
                        <Field
                          label={m.subtask_field_due()}
                          error={fieldMessage(field.state.meta.errors)}
                        >
                          <Input
                            type="date"
                            name={field.name}
                            value={String(field.state.value ?? '')}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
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
                            list.moveValue(index, index - 1)
                            focusMoved(row.id, 'up')
                          }}
                        >
                          {m.subtask_move_up({ number })}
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
                          {m.subtask_move_down({ number })}
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        onClick={() => list.removeValue(index)}
                      >
                        {m.subtask_remove({ number })}
                      </Button>
                    </div>
                  </fieldset>
                )
              })}
              {list.state.value.length < maxFollowUpSubtasks ? (
                <div>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      list.pushValue({
                        id: crypto.randomUUID(),
                        text: '',
                        dueOn: '',
                        done: false,
                      })
                    }
                  >
                    {m.subtask_add()}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-text-muted">
                  {m.subtasks_max({ max: maxFollowUpSubtasks })}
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
        form.reset(subtasksFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
