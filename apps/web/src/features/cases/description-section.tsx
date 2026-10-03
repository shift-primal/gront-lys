import { descriptionForm } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Card } from '@gront-lys/ui/card'
import { Field } from '@gront-lys/ui/field'
import { Textarea } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useRef } from 'react'
import { EditableSection } from '#/features/shell/editable-section'
import type { CasePageData } from './actions'
import { fieldMessage } from './form-errors'
import { saveAnswer } from './save-answer'
import { updateCaseFields } from './server'

// "Hva det gjelder" (spec 0007, AC-9, AC-13): the description, editable by those offered
// `saveSection`. After a stale answer, saving again writes this text over the newer version.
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
  const loaded = description?.text ?? ''

  const form = useForm({
    defaultValues: { text: loaded },
    validators: { onSubmit: descriptionForm },
    onSubmit: async ({ value }) => {
      const { text } = descriptionForm.parse(value)
      // Nothing changed: nothing to write, and no line on the timeline.
      if (text === loaded.trim()) {
        answer.current = { ok: true }
        return
      }
      answer.current = await saveAnswer(
        () =>
          updateCaseFields({
            data: {
              slug: schoolSlug,
              caseId: page.caseId,
              seenEventId: page.seenEventId ?? '',
              expectedVersion: page.version,
              description: {
                text,
                expectedSectionVersion: description?.version,
              },
            },
          }),
        { page, router },
      )
      if (answer.current.ok) {
        form.reset({ text })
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

  const read = () => (
    <p className="whitespace-pre-wrap break-words">
      {description.text || m.case_description_empty()}
    </p>
  )

  if (!page.offered.description) {
    return (
      <Card className="flex flex-col gap-3">
        <h2 className="text-xl">{m.case_section_deviation_description()}</h2>
        {read()}
      </Card>
    )
  }

  return (
    <EditableSection
      title={m.case_section_deviation_description()}
      isDirty={dirty}
      renderRead={read}
      renderEdit={() => (
        <form.Field name="text">
          {(field) => (
            <Field
              label={m.case_field_description()}
              hint={m.form_hint_no_names()}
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
      )}
      onSave={save}
      onKeepMine={save}
      onCancel={() => {
        form.reset({ text: loaded })
        void router.invalidate()
      }}
      labels={{ conflict: m.case_conflict() }}
    />
  )
}
