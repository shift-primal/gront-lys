import {
  type AssessmentForm,
  assessmentForm,
  type ConclusionForm,
  conclusionForm,
  type DeviationAssessment,
  type DeviationConclusion,
  type DeviationParties,
  deviationFindings,
  deviationLabelPartyRoles,
  deviationOutcomes,
  deviationPartyRoles,
  maxDeviationParties,
  type PartiesForm,
  partiesContent,
  partiesForm,
  suggestsHigherSeverity,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { type AnyRouter, useRouter } from '@tanstack/react-router'
import { type ReactNode, useRef } from 'react'
import { EditableSection } from '#/features/shell/editable-section'
import type { CasePageData, DocumentData } from './actions'
import { fieldMessage } from './form-errors'
import {
  findingLabels,
  outcomeLabels,
  partyRoleLabels,
  sectionLabel,
} from './labels'
import { EscalateMeetingLink, SpawnFollowUpLink } from './linked-cases'
import { saveAnswer } from './save-answer'
import { type CaseBase, useCaseSectionDraft } from './section-draft'
import { rowItems } from './section-row-items'
import { assessmentRows, conclusionRows, partiesRows } from './section-rows'
import { saveCaseSection } from './server'

// "Parter", "Vurdering" and "Konklusjon" (spec 0018, AC-8 to AC-10): document sections the
// leader and the owner read and write, each saved on its own through `saveCaseSection`.

type Props = {
  readonly page: CasePageData
  readonly schoolSlug: string
}

function save(
  props: Props & { readonly router: AnyRouter },
  key: 'parties' | 'assessment' | 'conclusion',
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

// The read view only, for a reader who may not save (a closed case).
function ReadOnly({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return <SectionBlock title={title}>{children}</SectionBlock>
}

const labelRoles: readonly string[] = deviationLabelPartyRoles

function partiesFormOf(content: DeviationParties | undefined): PartiesForm {
  return {
    parties: (content?.parties ?? []).map((party) =>
      'memberId' in party
        ? { role: party.role, memberId: party.memberId, label: '' }
        : { role: party.role, memberId: '', label: party.label },
    ),
  }
}

// "Parter" (AC-8): each party's role and the member's name ("Navn fjernet" when anonymised), or
// the label. A party is never a person on the case, so naming someone gives them no access.
export function PartiesSection(
  props: Props & { readonly doc: DocumentData<DeviationParties> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: partiesFormOf(doc.content),
    validators: { onSubmit: partiesForm },
    onSubmit: async ({ value }) => {
      const content = partiesContent(partiesForm.parse(value))
      answer.current = await save(
        { ...props, router },
        'parties',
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
    section: 'parties',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'parties')
  // Members already named stay choices, even when they left or were anonymised.
  const options = page.memberOptions ?? []
  const named = (doc.content?.parties ?? []).flatMap((p) =>
    'memberId' in p && !options.some((o) => o.id === p.memberId)
      ? [p.memberId]
      : [],
  )
  const nameOf = (memberId: string) =>
    page.names[memberId] ?? m.case_party_name_removed()

  const read = () => {
    const { text, rows } = partiesRows(doc.content, page.names)
    return text ? <p>{text}</p> : <DescriptionList items={rowItems(rows)} />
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
      renderRead={read}
      renderEdit={() => (
        <form.Field name="parties" mode="array">
          {(list) => (
            <div className="flex flex-col gap-4">
              {list.state.value.map((_, index) => {
                const number = index + 1
                return (
                  <fieldset
                    // Rows have no id of their own; the index is their place.
                    // biome-ignore lint/suspicious/noArrayIndexKey: see above
                    key={index}
                    className="flex flex-col gap-3 rounded-control border border-border-control p-3"
                  >
                    <legend className="px-1 font-semibold">
                      {m.case_party_heading({ number })}
                    </legend>
                    <form.Field name={`parties[${index}].role`}>
                      {(field) => (
                        <Field
                          label={m.case_party_role()}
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
                            {deviationPartyRoles.map((role) => (
                              <option key={role} value={role}>
                                {partyRoleLabels[role]()}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      )}
                    </form.Field>
                    <form.Subscribe
                      selector={(s) => s.values.parties[index]?.role}
                    >
                      {(role) =>
                        role === '' ||
                        role === undefined ? null : labelRoles.includes(
                            String(role),
                          ) ? (
                          <form.Field name={`parties[${index}].label`}>
                            {(field) => (
                              <Field
                                label={m.case_party_label()}
                                hint={m.case_hint_health()}
                                error={fieldMessage(field.state.meta.errors)}
                                required
                              >
                                <Input
                                  name={field.name}
                                  autoComplete="off"
                                  maxLength={80}
                                  value={field.state.value ?? ''}
                                  onBlur={field.handleBlur}
                                  onChange={(e) =>
                                    field.handleChange(e.target.value)
                                  }
                                />
                              </Field>
                            )}
                          </form.Field>
                        ) : (
                          <form.Field name={`parties[${index}].memberId`}>
                            {(field) => (
                              <Field
                                label={m.case_party_member()}
                                error={fieldMessage(field.state.meta.errors)}
                                required
                              >
                                <Select
                                  name={field.name}
                                  value={field.state.value}
                                  onBlur={field.handleBlur}
                                  onChange={(e) =>
                                    field.handleChange(e.target.value)
                                  }
                                >
                                  <option value="">{m.case_choose()}</option>
                                  {named.map((id) => (
                                    <option key={id} value={id}>
                                      {nameOf(id)}
                                    </option>
                                  ))}
                                  {options.map((option) => (
                                    <option key={option.id} value={option.id}>
                                      {option.name}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                            )}
                          </form.Field>
                        )
                      }
                    </form.Subscribe>
                    <div>
                      <Button
                        variant="ghost"
                        onClick={() => list.removeValue(index)}
                      >
                        {m.case_party_remove({ number })}
                      </Button>
                    </div>
                  </fieldset>
                )
              })}
              {list.state.value.length < maxDeviationParties ? (
                <div>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      list.pushValue({ role: '', memberId: '', label: '' })
                    }
                  >
                    {m.case_party_add()}
                  </Button>
                </div>
              ) : null}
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
        form.reset(partiesFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

// AC-9: the hint, never a block.
function SeverityHint({ show }: { readonly show: boolean }) {
  return (
    <InlineStatus tone="warning">
      {show ? m.case_assessment_severity_hint() : undefined}
    </InlineStatus>
  )
}

function assessmentFormOf(
  content: DeviationAssessment | undefined,
): AssessmentForm {
  return {
    text: content?.text ?? '',
    finding: content?.finding ?? '',
    immediateAction: content?.immediateAction ?? false,
  }
}

// "Vurdering" (AC-9): what the leader found, and whether it needs immediate action. The risk is
// the case's severity; an immediate action on a lower one suggests raising it.
export function AssessmentSection(
  props: Props & { readonly doc: DocumentData<DeviationAssessment> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: assessmentFormOf(doc.content),
    validators: { onSubmit: assessmentForm },
    onSubmit: async ({ value }) => {
      const content = assessmentForm.parse(value)
      answer.current = await save(
        { ...props, router },
        'assessment',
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
    section: 'assessment',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'assessment')
  const content = doc.content

  const read = () => {
    const { text, rows } = assessmentRows(content)
    return content ? (
      <div className="flex flex-col gap-4">
        <p className="whitespace-pre-wrap break-words">{text}</p>
        <DescriptionList items={rowItems(rows)} />
        <SeverityHint show={suggestsHigherSeverity(content, page.severity)} />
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
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.case_field_assessment()}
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
          <form.Field name="finding">
            {(field) => (
              <Field
                label={m.case_field_finding()}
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
                  {deviationFindings.map((key) => (
                    <option key={key} value={key}>
                      {findingLabels[key]()}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="immediateAction">
            {(field) => (
              <Field label={m.case_field_immediate_action()} layout="inline">
                <Checkbox
                  name={field.name}
                  checked={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.checked)}
                />
              </Field>
            )}
          </form.Field>
          <form.Subscribe selector={(s) => s.values.immediateAction}>
            {(immediateAction) => (
              <SeverityHint
                show={suggestsHigherSeverity(
                  { immediateAction },
                  page.severity,
                )}
              />
            )}
          </form.Subscribe>
        </div>
      )}
      restored={draft.restored}
      onSave={onSave}
      onKeepMine={() => {
        draft.againstNewest()
        return onSave()
      }}
      onCancel={() => {
        form.reset(assessmentFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}

function conclusionFormOf(
  content: DeviationConclusion | undefined,
): ConclusionForm {
  return { text: content?.text ?? '', outcome: content?.outcome ?? '' }
}

// "Konklusjon" (AC-10): what the leader concluded, and the outcome.
export function ConclusionSection(
  props: Props & { readonly doc: DocumentData<DeviationConclusion> },
) {
  const { page, doc } = props
  const router = useRouter()
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: conclusionFormOf(doc.content),
    validators: { onSubmit: conclusionForm },
    onSubmit: async ({ value }) => {
      const content = conclusionForm.parse(value)
      answer.current = await save(
        { ...props, router },
        'conclusion',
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
    section: 'conclusion',
    form,
    version: doc.version,
    enabled: doc.canSave,
  })
  const title = sectionLabel(page.type, 'conclusion')
  const content = doc.content

  const concluded = conclusionRows(content)
  // What the deviation concluded often needs doing: "Opprett tiltak" (spec 0019, AC-10), or a
  // talk: "Ta opp i møte" (spec 0020, AC-13).
  const read = () => (
    <div className="flex flex-col gap-4">
      {content ? (
        <>
          <p className="whitespace-pre-wrap break-words">{concluded.text}</p>
          <DescriptionList items={rowItems(concluded.rows)} />
        </>
      ) : (
        <p>{concluded.text}</p>
      )}
      {page.canSpawn || page.canEscalate ? (
        <div className="flex flex-wrap gap-3">
          <SpawnFollowUpLink page={page} schoolSlug={props.schoolSlug} />
          <EscalateMeetingLink page={page} schoolSlug={props.schoolSlug} />
        </div>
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
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.case_field_conclusion()}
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
          <form.Field name="outcome">
            {(field) => (
              <Field
                label={m.case_field_outcome()}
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
                  {deviationOutcomes.map((key) => (
                    <option key={key} value={key}>
                      {outcomeLabels[key]()}
                    </option>
                  ))}
                </Select>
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
        form.reset(conclusionFormOf(doc.content))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
