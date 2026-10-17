import {
  type DescriptionForm,
  descriptionForm,
  descriptionFormFor,
  deviationFoundBy,
  vehicleCategory,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Card } from '@gront-lys/ui/card'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Field } from '@gront-lys/ui/field'
import { Input, Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useRef } from 'react'
import { EditableSection } from '#/features/shell/editable-section'
import type { CasePageData, DescriptionData } from './actions'
import { memberName } from './case-words'
import { fieldMessage } from './form-errors'
import { dayText, foundByLabels } from './labels'
import { saveAnswer } from './save-answer'
import { saveDeviationSection } from './server'

function formOf(description: DescriptionData | undefined): DescriptionForm {
  return {
    text: description?.text ?? '',
    occurredOn: description?.occurredOn ?? '',
    foundBy: description?.foundBy ?? '',
    vehicle: description?.vehicle ?? '',
    suggestedAffectedMemberId: description?.suggestedAffectedMemberId ?? '',
  }
}

type Saved = ReturnType<typeof descriptionForm.parse>

function sameAs(saved: Saved, description: DescriptionData | undefined) {
  return (
    saved.text === (description?.text ?? '').trim() &&
    saved.occurredOn === description?.occurredOn &&
    saved.foundBy === description?.foundBy &&
    saved.vehicle === description?.vehicle &&
    saved.suggestedAffectedMemberId === description?.suggestedAffectedMemberId
  )
}

// "Hva det gjelder" (spec 0007, AC-9, AC-13; spec 0018, AC-4): what happened and the report's
// details, editable by those offered `saveSection`, saved through `saveDeviationSection`. After a
// stale answer, saving again writes this content over the newer version.
export function DescriptionSection({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const router = useRouter()
  const description = page.description
  const answer = useRef<SectionSaveResult | undefined>(undefined)

  const form = useForm({
    defaultValues: formOf(description),
    validators: { onSubmit: descriptionFormFor(page.today) },
    onSubmit: async ({ value }) => {
      const saved = descriptionForm.parse(value)
      // Nothing changed: nothing to write, and no line on the timeline.
      if (sameAs(saved, description)) {
        answer.current = { ok: true }
        return
      }
      answer.current = await saveAnswer(
        () =>
          saveDeviationSection({
            data: {
              slug: schoolSlug,
              caseId: page.caseId,
              seenEventId: page.seenEventId,
              key: 'description',
              content: saved,
              expectedSectionVersion: description?.version,
            },
          }),
        { page, router },
      )
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)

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

  if (!description) return null

  const suggested = description.suggestedAffectedMemberId
  const read = () => (
    <div className="flex flex-col gap-4">
      <p className="whitespace-pre-wrap break-words">
        {description.text || m.case_description_empty()}
      </p>
      <DescriptionList
        items={[
          {
            term: m.case_detail_occurred(),
            detail: description.occurredOn
              ? dayText(description.occurredOn, true)
              : m.case_detail_none(),
          },
          {
            term: m.case_detail_found_by(),
            detail: description.foundBy
              ? foundByLabels[description.foundBy]()
              : m.case_detail_none(),
          },
          // Kept and shown whatever the category is now (AC-4).
          ...(description.vehicle
            ? [{ term: m.case_detail_vehicle(), detail: description.vehicle }]
            : []),
          ...(suggested
            ? [
                {
                  term: m.case_detail_affected(),
                  detail: memberName(page.names, suggested),
                },
              ]
            : []),
        ]}
      />
    </div>
  )

  if (!page.offered.description) {
    return (
      <Card className="flex flex-col gap-3">
        <h2 className="text-xl">{m.case_section_deviation_description()}</h2>
        {read()}
      </Card>
    )
  }

  // A vehicle is asked for a vehicle incident, and stays editable once saved (AC-4).
  const asksVehicle =
    page.category === vehicleCategory || description.vehicle !== undefined
  const teachers = page.teacherOptions ?? []
  // A suggested member who left stays a choice, so saving the text never drops them.
  const keepsSuggested =
    suggested !== undefined && !teachers.some((t) => t.id === suggested)

  return (
    <EditableSection
      title={m.case_section_deviation_description()}
      isDirty={dirty}
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.case_field_description()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={8}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="occurredOn">
            {(field) => (
              <Field
                label={m.report_field_occurred()}
                hint={m.report_hint_occurred()}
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
          {asksVehicle ? (
            <form.Field name="vehicle">
              {(field) => (
                <Field
                  label={m.report_field_vehicle()}
                  hint={m.report_hint_vehicle()}
                  error={fieldMessage(field.state.meta.errors)}
                >
                  <Input
                    name={field.name}
                    autoComplete="off"
                    maxLength={40}
                    value={field.state.value ?? ''}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
          ) : null}
          <form.Field name="foundBy">
            {(field) => (
              <Field
                label={m.report_field_found_by()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.report_found_by_none()}</option>
                  {deviationFoundBy.map((key) => (
                    <option key={key} value={key}>
                      {foundByLabels[key]()}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="suggestedAffectedMemberId">
            {(field) => (
              <Field
                label={m.report_field_affected()}
                hint={m.report_hint_affected()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.report_affected_none()}</option>
                  {keepsSuggested ? (
                    <option value={suggested}>
                      {memberName(page.names, suggested)}
                    </option>
                  ) : null}
                  {teachers.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>
                      {teacher.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
        </div>
      )}
      onSave={save}
      onKeepMine={save}
      onCancel={() => {
        form.reset(formOf(description))
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
