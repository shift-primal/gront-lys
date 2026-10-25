import {
  type HospiteringJointClosing,
  type HospiteringPlan,
  type HospiteringPlanForm,
  hospiteringArenas,
  hospiteringOrigins,
  hospiteringPlanForm,
  hospiteringTextForm,
  type JointClosingForm,
  jointClosingForm,
  leaderCommentForm,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { Input, Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { type AnyRouter, useRouter } from '@tanstack/react-router'
import { type ReactNode, useId, useRef } from 'react'
import type { z } from 'zod'
import { arenaLabels, originLabels } from '#/features/hospitering/words'
import { EditableSection } from '#/features/shell/editable-section'
import type { CasePageData, DocumentData } from './actions'
import { fieldMessage } from './form-errors'
import { sectionLabel } from './labels'
import { saveAnswer } from './save-answer'
import { type CaseBase, useCaseSectionDraft } from './section-draft'
import { saveCaseSection } from './server'

// A hospitering's sections (spec 0026, AC-3). Each is written by its own voice only, and only at
// its step: "Planlegging" by the leaders and the owner while planned or observed, "Observasjon"
// by the observer, "Refleksjon" by the observed teacher and "Felles avslutning" by either of the
// two once it has happened, and "Leders kommentar" by a leader, also after closing. The server
// sends a section as a form only to its writers at its step (`canSave`), so the page never reads
// the registry. Every section saves through spec 0018's `saveCaseSection` against its own
// version; saving what is already saved writes nothing. "Faktiske rettelser" is an entries
// section and uses `EntriesSection`.

type Props = {
  readonly page: CasePageData
  readonly schoolSlug: string
}

type HospiteringDocumentKey =
  | 'plan'
  | 'observation'
  | 'reflection'
  | 'joint_closing'
  | 'leader_comment'

function save(
  props: Props & { readonly router: AnyRouter },
  key: HospiteringDocumentKey,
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

const text = (value: unknown) => (typeof value === 'string' ? value : '')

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

function planFormOf(plan: HospiteringPlan | undefined): HospiteringPlanForm {
  return {
    startsAt: plan?.startsAt ?? '',
    arena: plan?.arena ?? '',
    arenaDetail: plan?.arenaDetail ?? '',
    place: plan?.place ?? '',
    purpose: plan?.purpose ?? '',
    origin: plan?.origin ?? '',
    spotCheckReason: plan?.spotCheckReason ?? '',
  }
}

// "Planlegging" (AC-2, AC-3): when, where, what for and how it came about, as "Ny hospitering"
// saved it. The date is "Dato" in "Ansvar og frist". A collegial hospitering says it never counts
// for the faglig leder's duty (AC-7).
export function HospiteringPlanSection(
  props: Props & { readonly doc: DocumentData<HospiteringPlan> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: planFormOf(doc.content),
    validators: { onSubmit: hospiteringPlanForm },
    onSubmit: async ({ value }) => {
      const parsed = hospiteringPlanForm.parse(value)
      answer.current = await save(
        { ...props, router },
        'plan',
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
    section: 'plan',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const origin = useStore(form.store, (s) => text(s.values.origin))
  const title = sectionLabel(page.type, 'plan')
  const plan = doc.content
  const none = m.hospitering_plan_not_set()

  const read = () => (
    <div className="flex flex-col gap-3">
      {page.hospiteringCollegial ? (
        <p className="text-sm text-text-muted">
          {m.hospitering_collegial_note()}
        </p>
      ) : null}
      <DescriptionList
        items={[
          {
            term: m.hospitering_field_time(),
            detail: plan?.startsAt ?? none,
          },
          {
            term: m.hospitering_field_arena(),
            detail: plan ? arenaLabels[plan.arena]() : none,
          },
          ...(plan?.arenaDetail
            ? [
                {
                  term: m.hospitering_field_arena_detail(),
                  detail: (
                    <span className="break-words">{plan.arenaDetail}</span>
                  ),
                },
              ]
            : []),
          {
            term: m.hospitering_field_place(),
            detail: <span className="break-words">{plan?.place ?? none}</span>,
          },
          {
            term: m.hospitering_field_purpose(),
            detail: (
              <span className="break-words whitespace-pre-line">
                {plan?.purpose ?? none}
              </span>
            ),
          },
          {
            term: m.hospitering_field_origin(),
            detail: plan ? originLabels[plan.origin]() : none,
          },
          ...(plan?.spotCheckReason
            ? [
                {
                  term: m.hospitering_field_spot_check_reason(),
                  detail: (
                    <span className="break-words whitespace-pre-line">
                      {plan.spotCheckReason}
                    </span>
                  ),
                },
              ]
            : []),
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
          <form.Field name="startsAt">
            {(field) => (
              <Field
                label={m.hospitering_field_time()}
                hint={m.hospitering_hint_time()}
                error={fieldMessage(field.state.meta.errors)}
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
          <form.Field name="arena">
            {(field) => (
              <Field
                label={m.hospitering_field_arena()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Select
                  name={field.name}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.hospitering_arena_choose()}</option>
                  {hospiteringArenas.map((a) => (
                    <option key={a} value={a}>
                      {arenaLabels[a]()}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="arenaDetail">
            {(field) => (
              <Field
                label={m.hospitering_field_arena_detail()}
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
          <form.Field name="place">
            {(field) => (
              <Field
                label={m.hospitering_field_place()}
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
                label={m.hospitering_field_purpose()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={4}
                  maxLength={2000}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="origin">
            {(field) => (
              <Field
                label={m.hospitering_field_origin()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Select
                  name={field.name}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.hospitering_origin_choose()}</option>
                  {hospiteringOrigins.map((o) => (
                    <option key={o} value={o}>
                      {originLabels[o]()}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          {origin === 'spot_check' ? (
            <form.Field name="spotCheckReason">
              {(field) => (
                <Field
                  label={m.hospitering_field_spot_check_reason()}
                  hint={m.case_hint_health()}
                  error={fieldMessage(field.state.meta.errors)}
                  required
                >
                  <Textarea
                    name={field.name}
                    rows={3}
                    maxLength={1000}
                    value={text(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
          ) : null}
        </div>
      )}
      restored={draft.restored}
      onSave={onSave}
      onKeepMine={() => {
        draft.againstNewest()
        return onSave()
      }}
      onCancel={() => {
        form.reset(planFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

// The words of a one text section: who writes it, its field, what it says while empty, its
// longest text, and whether it carries the observation hint (AC-3).
type TextWords = {
  readonly lead: () => string
  readonly field: () => string
  readonly empty: () => string
  readonly max: number
  readonly observed: boolean
}

const textWords: Readonly<
  Record<'observation' | 'reflection' | 'leader_comment', TextWords>
> = {
  observation: {
    lead: () => m.hospitering_observation_lead(),
    field: () => m.hospitering_observation_field(),
    empty: () => m.hospitering_observation_empty(),
    max: 10000,
    observed: true,
  },
  reflection: {
    lead: () => m.hospitering_reflection_lead(),
    field: () => m.hospitering_reflection_field(),
    empty: () => m.hospitering_reflection_empty(),
    max: 10000,
    observed: true,
  },
  leader_comment: {
    lead: () => m.hospitering_leader_comment_lead(),
    field: () => m.hospitering_leader_comment_field(),
    empty: () => m.hospitering_leader_comment_empty(),
    max: 4000,
    observed: false,
  },
}

const textForms: Readonly<
  Record<keyof typeof textWords, z.ZodType<{ text: string }, { text: string }>>
> = {
  observation: hospiteringTextForm,
  reflection: hospiteringTextForm,
  leader_comment: leaderCommentForm,
}

// "Observasjon", "Refleksjon" and "Leders kommentar" (AC-3): one text each, written only by its
// own voice. The observation and the reflection say to keep to what was seen and agreed.
export function HospiteringTextSection(
  props: Props & {
    readonly sectionKey: keyof typeof textWords
    readonly doc: DocumentData<{ readonly text: string }>
  },
) {
  const { page, doc, sectionKey } = props
  const words = textWords[sectionKey]
  const schema = textForms[sectionKey]
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: { text: doc.content?.text ?? '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const parsed = schema.parse(value)
      answer.current = await save(
        { ...props, router },
        sectionKey,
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
    section: sectionKey,
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, sectionKey)

  const lead = (
    <p className="text-sm text-text-muted">
      {words.lead()}
      {words.observed ? ` ${m.hospitering_text_hint()}` : ''}
    </p>
  )
  const read = () => (
    <div className="flex flex-col gap-3">
      {lead}
      <p className="whitespace-pre-wrap break-words">
        {doc.content?.text ?? words.empty()}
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
          {lead}
          <form.Field name="text">
            {(field) => (
              <Field
                label={words.field()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={6}
                  maxLength={words.max}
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
        form.reset({ text: doc.content?.text ?? '' })
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

function closingFormOf(
  content: HospiteringJointClosing | undefined,
): JointClosingForm {
  return { text: content?.text ?? '', nextSteps: content?.nextSteps ?? '' }
}

// "Felles avslutning" (AC-3, AC-5): one document the observer and the observed teacher write
// together, either of them saving it. Its first save lets the hospitering close; after a reopen a
// new save is needed, which the section says.
export function JointClosingSection(
  props: Props & { readonly doc: DocumentData<HospiteringJointClosing> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: closingFormOf(doc.content),
    validators: { onSubmit: jointClosingForm },
    onSubmit: async ({ value }) => {
      const parsed = jointClosingForm.parse(value)
      answer.current = await save(
        { ...props, router },
        'joint_closing',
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
    section: 'joint_closing',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'joint_closing')

  const read = () => (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">
        {m.hospitering_joint_closing_lead()}
      </p>
      {page.jointClosingResave ? (
        <p className="text-sm">{m.hospitering_joint_closing_resave()}</p>
      ) : null}
      <p className="whitespace-pre-wrap break-words">
        {doc.content?.text ?? m.hospitering_joint_closing_empty()}
      </p>
      {doc.content?.nextSteps ? (
        <DescriptionList
          items={[
            {
              term: m.hospitering_joint_closing_next_steps(),
              detail: (
                <span className="break-words whitespace-pre-line">
                  {doc.content.nextSteps}
                </span>
              ),
            },
          ]}
        />
      ) : null}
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
            {m.hospitering_joint_closing_lead()}
          </p>
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.hospitering_joint_closing_field()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={5}
                  maxLength={4000}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="nextSteps">
            {(field) => (
              <Field
                label={m.hospitering_joint_closing_next_steps()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Textarea
                  name={field.name}
                  rows={3}
                  maxLength={2000}
                  value={text(field.state.value)}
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
        form.reset(closingFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
