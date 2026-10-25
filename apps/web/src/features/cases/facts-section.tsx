import {
  type CaseFieldsBase,
  type CaseFieldsForm,
  caseFieldsDiff,
  caseFieldsForm,
  caseFieldsFormFor,
  caseTypeOf,
  dueNeedsReason,
  severities,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { Input, Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useRef } from 'react'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { EditableSection } from '#/features/shell/editable-section'
import { teaDeadlineFact } from '#/features/tea/deadline'
import type { CasePageData } from './actions'
import { actorName, memberName } from './case-words'
import { fieldMessage } from './form-errors'
import {
  categoryLabel,
  createdTerm,
  dayText,
  dueTerm,
  severityLabel,
  severityTerm,
  whenText,
} from './labels'
import { saveAnswer } from './save-answer'
import { updateCaseFields } from './server'

// A due date core derives (spec 0021, AC-5): the four day deadline, kept after the fix with
// whether it was met (issue 237), where it comes from, and the help text that says the four day
// rule is a cautious reading, not one Statens vegvesen has confirmed.
function TeaDue({ page }: { readonly page: CasePageData }) {
  const fact = teaDeadlineFact(page)
  return (
    <span className="flex flex-col gap-1">
      <span>{fact.day ?? m.case_fact_due_none()}</span>
      {fact.status ? (
        <span className="text-sm font-normal">{fact.status}</span>
      ) : null}
      {fact.derived ? (
        <span className="text-sm font-normal text-text-muted">
          {m.tea_due_derived()}
        </span>
      ) : null}
      {fact.cautious ? (
        <span className="text-sm font-normal text-text-muted">
          {m.tea_hint_due()}
        </span>
      ) : null}
    </span>
  )
}

type FactsBase = {
  readonly version: number
  readonly seenEventId: string | undefined
  readonly start: CaseFieldsBase
}

function formOf(base: CaseFieldsBase): CaseFieldsForm {
  return {
    severity: base.severity ?? '',
    category: base.category ?? '',
    ownerMemberId: base.ownerMemberId,
    dueOn: base.dueOn ?? '',
    reason: '',
  }
}

// "Ansvar og frist" (spec 0007, AC-9, AC-12, AC-13; the category from spec 0018, AC-1): one save
// for the section, sending only the fields that differ from what the person started from. After a
// stale answer that start stays, so saving again never undoes what the other person changed.
export function FactsSection({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const router = useRouter()
  const offered = page.offered.case
  const typeDef = caseTypeOf(page.type)
  // A meeting has no severity (spec 0020, AC-1), so it neither shows nor edits one.
  const hasSeverity = typeDef.fields.severity !== 'absent'
  const canSeverity = offered.includes('changeSeverity') && hasSeverity
  const canOwner = offered.includes('changeOwner') && !!page.ownerOptions
  // A meeting's date moves only through "Flytt møtet" (spec 0020, AC-7), with its time and length,
  // and a hospitering's through "Flytt hospiteringen" (spec 0026, AC-5).
  const canDue =
    offered.includes('changeDue') &&
    page.type !== 'meeting' &&
    page.type !== 'hospitering'
  const canCategory =
    offered.includes('changeCategory') && typeDef.categories.length > 0

  const loaded: CaseFieldsBase = {
    severity: page.severity,
    category: page.category,
    ownerMemberId: page.ownerMemberId,
    dueOn: page.dueOn,
  }
  const baseRef = useRef(loaded)
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  const form = useForm({
    defaultValues: formOf(loaded),
    // Built from the start on every render, so the due date rule checks against it.
    validators: { onSubmit: caseFieldsFormFor(baseRef.current) },
    onSubmit: async ({ value }) => {
      const parsed = caseFieldsForm.parse(value)
      const fields = caseFieldsDiff(baseRef.current, parsed)
      const at = draft.base()
      answer.current = await saveAnswer(
        async () => {
          const reply = await updateCaseFields({
            data: {
              slug: schoolSlug,
              caseId: page.caseId,
              seenEventId: at.seenEventId,
              expectedVersion: at.version,
              fields,
            },
          })
          // With the kind unchanged, it is the new owner who may not hold this kind of meeting
          // (spec 0020, AC-2), so the words name the owner, not the kind.
          return !reply.ok &&
            reply.error === 'owner_category_mismatch' &&
            fields.category === undefined
            ? { ...reply, error: 'owner_category_mismatch_owner' }
            : reply
        },
        { page, router },
      )
      if (answer.current.ok) {
        // What was saved is the new start, and the reload brings anything else.
        form.reset(formOf(parsed))
        await router.invalidate()
      }
    },
  })
  const touched = useStore(form.store, (s) => s.isTouched)
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  // Set during render on purpose: this render's validator and a submit both read the start, and
  // an effect would hand them the one before. It stops following the page once edited (AC-13).
  if (!touched) baseRef.current = loaded
  // A brought back draft diffs against the start it was typed from (spec 0040, AC-6).
  const draft = useDraft<FactsBase>({
    formKey: draftKeys.caseSection(page.caseId, 'facts'),
    form,
    base: {
      version: page.version,
      seenEventId: page.seenEventId,
      start: baseRef.current,
    },
    enabled: canSeverity || canOwner || canDue || canCategory,
    onRestore: (at) => {
      baseRef.current = at.start
    },
  })

  async function save(): Promise<SectionSaveResult> {
    answer.current = undefined
    await form.handleSubmit()
    return (
      answer.current ?? {
        ok: false,
        kind: 'error',
        message: m.case_error_fields(),
      }
    )
  }

  const read = () => (
    <DescriptionList
      items={[
        {
          term: m.case_fact_owner(),
          detail: memberName(page.names, page.ownerMemberId),
        },
        {
          term: dueTerm(page.type),
          detail:
            typeDef.fields.due === 'derived' ? (
              <TeaDue page={page} />
            ) : page.dueOn ? (
              dayText(page.dueOn)
            ) : (
              m.case_fact_due_none()
            ),
        },
        ...(typeDef.categories.length > 0
          ? [
              {
                term: m.case_fact_category(),
                detail: categoryLabel(page.type, page.category),
              },
            ]
          : []),
        ...(hasSeverity
          ? [
              {
                term: severityTerm(page.type),
                detail: severityLabel(page.severity),
              },
            ]
          : []),
        {
          term: m.case_fact_class(),
          detail: page.classLabel ?? m.inbox_area_school(),
        },
        ...(page.created
          ? [
              {
                term: createdTerm(page.type),
                detail: m.case_fact_reported_value({
                  name: actorName(page.created.actor, page.names),
                  when: whenText(page.created.at, page.now),
                }),
              },
            ]
          : []),
      ]}
    />
  )

  if (!canSeverity && !canOwner && !canDue && !canCategory) {
    return <SectionBlock title={m.case_facts_heading()}>{read()}</SectionBlock>
  }

  return (
    <EditableSection
      title={m.case_facts_heading()}
      isDirty={dirty}
      restored={draft.restored}
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          {canOwner ? (
            <form.Field name="ownerMemberId">
              {(field) => (
                <Field
                  label={m.case_fact_owner()}
                  error={fieldMessage(field.state.meta.errors)}
                >
                  <Select
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  >
                    {/* The current owner stays a choice even when no longer active. */}
                    {page.ownerOptions?.some(
                      (o) => o.id === baseRef.current.ownerMemberId,
                    ) ? null : (
                      <option value={baseRef.current.ownerMemberId}>
                        {memberName(page.names, baseRef.current.ownerMemberId)}
                      </option>
                    )}
                    {page.ownerOptions?.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </form.Field>
          ) : null}
          {canDue ? (
            <form.Field name="dueOn">
              {(field) => (
                <Field
                  label={dueTerm(page.type)}
                  hint={
                    typeDef.fields.due === 'required'
                      ? m.case_field_due_required_hint()
                      : m.case_field_due_hint()
                  }
                  required={typeDef.fields.due === 'required'}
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
          ) : null}
          {canDue ? (
            <form.Subscribe selector={(s) => s.values.dueOn}>
              {(dueOn) =>
                dueNeedsReason(baseRef.current, {
                  dueOn: typeof dueOn === 'string' && dueOn ? dueOn : undefined,
                }) ? (
                  <form.Field name="reason">
                    {(field) => (
                      <Field
                        label={m.case_field_due_reason()}
                        hint={m.case_field_reason_hint()}
                        error={fieldMessage(field.state.meta.errors)}
                        required
                      >
                        <Textarea
                          name={field.name}
                          rows={3}
                          value={field.state.value ?? ''}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                        />
                      </Field>
                    )}
                  </form.Field>
                ) : null
              }
            </form.Subscribe>
          ) : null}
          {canCategory ? (
            <form.Field name="category">
              {(field) => (
                <Field
                  label={m.case_fact_category()}
                  error={fieldMessage(field.state.meta.errors)}
                >
                  <Select
                    name={field.name}
                    value={String(field.state.value ?? '')}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  >
                    {/* "Ikke satt" only where it may stay so: an optional category, or none yet. */}
                    {typeDef.fields.category !== 'required' ||
                    baseRef.current.category === undefined ? (
                      <option value="">
                        {categoryLabel(page.type, undefined)}
                      </option>
                    ) : null}
                    {typeDef.categories.map((category) => (
                      <option key={category} value={category}>
                        {categoryLabel(page.type, category)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </form.Field>
          ) : null}
          {canSeverity ? (
            <form.Field name="severity">
              {(field) => (
                <Field
                  label={severityTerm(page.type)}
                  error={fieldMessage(field.state.meta.errors)}
                >
                  <Select
                    name={field.name}
                    value={String(field.state.value ?? '')}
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
          ) : null}
        </div>
      )}
      onSave={save}
      onKeepMine={() => {
        draft.againstNewest()
        return save()
      }}
      onCancel={() => {
        form.reset(formOf(loaded))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
