import {
  type EmploymentStatus,
  earliestCardDay,
  employmentStatuses,
  latestCardDay,
  teacherContactFields,
  teacherEmploymentFields,
  teacherHealthFields,
  teacherTeachingFields,
} from '@gront-lys/core/people'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import { Select } from '@gront-lys/ui/select'
import { Switch } from '@gront-lys/ui/switch'
import { useForm, useStore } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { type ReactNode, useId, useRef, useState } from 'react'
import type { z } from 'zod'
import { stepUpCancelled, useStepUp } from '#/features/account/step-up'
import { EditableSection } from '#/features/shell/editable-section'
import type { TeacherCardView } from './actions'
import { HealthDate } from './health-date'
import {
  saveTeacherContact,
  saveTeacherEmployment,
  saveTeacherHealth,
  saveTeacherTeaching,
} from './server'
import {
  day,
  periodText,
  refusalText,
  sectionResult,
  statusWord,
  teacherFieldError,
} from './words'

// The four profile sections of the card (spec 0013, AC-5 to AC-10): each reads on its own and
// saves on its own, with only its own fields and the `version` of the row it loaded (AC-13). A
// save reloads the page, which brings the new version to every section.

type SectionProps = {
  readonly schoolSlug: string
  readonly card: TeacherCardView
}

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

type FieldApi<V> = {
  readonly name: string
  readonly state: {
    readonly value: V
    readonly meta: { readonly errors: readonly unknown[] }
  }
  readonly handleBlur: () => void
  readonly handleChange: (value: V) => void
}

export function ReadCard({
  id,
  title,
  children,
}: {
  readonly id?: string
  readonly title: string
  readonly children: ReactNode
}) {
  // A region named by its heading, as the editable `Section` is.
  const titleId = useId()
  return (
    <Card
      id={id}
      role="region"
      aria-labelledby={titleId}
      className="flex flex-col gap-4"
    >
      <h2 id={titleId} className="text-xl">
        {title}
      </h2>
      {children}
    </Card>
  )
}

const yesNo = (value: boolean) => (value ? m.teachers_yes() : m.teachers_no())

// Runs a form's submit and answers the `Section` with what the save said.
export function useSave(form: {
  handleSubmit: () => Promise<void>
  state: { isValid: boolean }
}) {
  const answer = useRef<SectionSaveResult | undefined>(undefined)
  async function save(): Promise<SectionSaveResult> {
    answer.current = undefined
    await form.handleSubmit()
    return (
      answer.current ?? {
        ok: false,
        kind: 'error',
        // An invalid form, or a confirm the person cancelled, already says why.
        message: form.state.isValid ? m.admin_failed() : '',
      }
    )
  }
  return { answer, save }
}

export function DateField<V extends string | undefined>({
  field,
  label,
  required,
  today,
  max,
}: {
  readonly field: FieldApi<V>
  readonly label: string
  readonly required?: boolean
  readonly today: string
  // The latest day offered; the card's bound (today plus 20 years) when left out.
  readonly max?: string
}) {
  return (
    <Field
      label={label}
      required={required}
      error={teacherFieldError(field.name, field.state.meta.errors)}
    >
      <Input
        type="date"
        name={field.name}
        min={earliestCardDay}
        max={max ?? latestCardDay(today)}
        value={field.state.value ?? ''}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value as V)}
      />
    </Field>
  )
}

function SwitchField<V extends boolean | undefined>({
  field,
  label,
}: {
  readonly field: FieldApi<V>
  readonly label: string
}) {
  return (
    <Field layout="inline" label={label}>
      <Switch
        name={field.name}
        checked={field.state.value ?? false}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.checked as V)}
      />
    </Field>
  )
}

// "Kontakt" (AC-6): the mobile, and for the leader the switch that lets the person edit it.
export function ContactSection({ schoolSlug, card }: SectionProps) {
  const router = useRouter()
  // Only the leader edits the other sections, so only the leader sees the switch.
  const leader = card.editable.teaching
  const startOf = (
    c: TeacherCardView,
  ): z.input<typeof teacherContactFields> => ({
    mobile: c.profile.mobile ?? '',
    canEditContact: c.profile.canEditContact,
  })
  const form = useForm({
    defaultValues: startOf(card),
    validators: { onSubmit: teacherContactFields },
    onSubmit: async ({ value }) => {
      const sent = await saveTeacherContact({
        data: {
          slug: schoolSlug,
          memberId: card.memberId,
          version: card.profileVersion,
          mobile: value.mobile,
          ...(leader ? { canEditContact: value.canEditContact } : {}),
        },
      }).catch(() => undefined)
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const { answer, save } = useSave(form)
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)

  const read = () => (
    <DescriptionList
      items={[
        {
          term: m.teachers_field_mobile(),
          detail: card.profile.mobile ?? m.teachers_not_filled(),
        },
        ...(leader
          ? [
              {
                term: m.teachers_field_can_edit_contact(),
                detail: yesNo(card.profile.canEditContact),
              },
            ]
          : []),
      ]}
    />
  )

  if (!card.editable.contact) {
    return <ReadCard title={m.teachers_contact_heading()}>{read()}</ReadCard>
  }
  return (
    <EditableSection
      title={m.teachers_contact_heading()}
      isDirty={dirty}
      labels={{ edit: m.teachers_edit() }}
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <form.Field name="mobile">
            {(field) => (
              <Field
                label={m.teachers_field_mobile()}
                error={teacherFieldError(field.name, field.state.meta.errors)}
                className="max-w-xs"
              >
                <Input
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  name={field.name}
                  maxLength={20}
                  value={field.state.value ?? ''}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          {leader ? (
            <form.Field name="canEditContact">
              {(field) => (
                <SwitchField
                  field={field}
                  label={m.teachers_field_can_edit_contact()}
                />
              )}
            </form.Field>
          ) : null}
        </div>
      )}
      onSave={save}
      onKeepMine={save}
      onCancel={() => form.reset(startOf(card))}
    />
  )
}

const notice = () => (
  <InlineStatus tone="info">{m.teachers_employment_notice()}</InlineStatus>
)

// "Ansettelse" (AC-8, AC-9). "Sluttet" asks first: it deactivates the person and deletes the
// health date.
export function EmploymentSection({ schoolSlug, card }: SectionProps) {
  const stepUp = useStepUp()
  const router = useRouter()
  const [asking, setAsking] = useState<((yes: boolean) => void) | undefined>()
  const startOf = (
    c: TeacherCardView,
  ): z.input<typeof teacherEmploymentFields> => ({
    status: c.profile.employmentStatus,
    employedFrom: c.profile.employedFrom ?? '',
    employedTo: c.profile.employedTo ?? '',
  })
  const form = useForm({
    defaultValues: startOf(card),
    validators: { onSubmit: teacherEmploymentFields },
    onSubmit: async ({ value }) => {
      if (value.status === 'left') {
        const yes = await new Promise<boolean>((resolve) =>
          setAsking(() => resolve),
        )
        setAsking(undefined)
        if (!yes) {
          answer.current = { ok: false, kind: 'error', message: '' }
          return
        }
      }
      // "Sluttet" deactivates the member, so the server asks for step up (spec 0014, AC-8).
      const sent = await stepUp
        .withStepUp(() =>
          saveTeacherEmployment({
            data: {
              slug: schoolSlug,
              memberId: card.memberId,
              version: card.profileVersion,
              ...value,
            },
          }),
        )
        .catch(() => undefined)
      if (sent === stepUpCancelled) {
        answer.current = { ok: false, kind: 'error', message: '' }
        return
      }
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const { answer, save } = useSave(form)
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)
  const status = statusWord(card.profile.employmentStatus)

  const read = () => (
    <div className="flex flex-col gap-4">
      <DescriptionList
        items={[
          { term: m.teachers_field_status(), detail: status.text },
          {
            term: m.teachers_field_period(),
            detail: periodText(
              card.profile.employedFrom,
              card.profile.employedTo,
            ),
          },
        ]}
      />
      {notice()}
    </div>
  )

  if (!card.editable.employment) {
    return <ReadCard title={m.teachers_employment_heading()}>{read()}</ReadCard>
  }
  return (
    <>
      <EditableSection
        title={m.teachers_employment_heading()}
        isDirty={dirty}
        labels={{ edit: m.teachers_edit() }}
        renderRead={read}
        renderEdit={() => (
          <div className="flex flex-col gap-4">
            <form.Field name="status">
              {(field) => (
                <Field
                  label={m.teachers_field_status()}
                  required
                  className="max-w-xs"
                >
                  <Select
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) =>
                      field.handleChange(e.target.value as EmploymentStatus)
                    }
                  >
                    {employmentStatuses.map((s) => (
                      <option key={s} value={s}>
                        {statusWord(s).text}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </form.Field>
            <form.Field name="employedFrom">
              {(field) => (
                <DateField
                  field={field}
                  label={m.teachers_field_employed_from()}
                  today={card.today}
                />
              )}
            </form.Field>
            <form.Field name="employedTo">
              {(field) => (
                <DateField
                  field={field}
                  label={m.teachers_field_employed_to()}
                  today={card.today}
                />
              )}
            </form.Field>
            {notice()}
          </div>
        )}
        onSave={save}
        onKeepMine={save}
        onCancel={() => form.reset(startOf(card))}
      />
      <Dialog
        open={asking !== undefined}
        onOpenChange={(open) => {
          if (!open) asking?.(false)
        }}
        title={m.teachers_leave_title({ name: card.name })}
        description={m.teachers_leave_body()}
        footer={
          <>
            <Button variant="secondary" onClick={() => asking?.(false)}>
              {m.teachers_cancel()}
            </Button>
            <Button variant="danger" onClick={() => asking?.(true)}>
              {m.teachers_leave_confirm()}
            </Button>
          </>
        }
      />
      {stepUp.dialog}
    </>
  )
}

// "Helseattest" (AC-7, spec 0023 AC-3): the delivery date only, never the certificate. "Fjern
// datoen" asks first.
export function HealthSection({ schoolSlug, card }: SectionProps) {
  const router = useRouter()
  const [removing, setRemoving] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const startOf = (c: TeacherCardView) => ({
    deliveredOn: c.health?.deliveredOn ?? '',
  })
  const form = useForm({
    defaultValues: startOf(card),
    validators: { onSubmit: teacherHealthFields },
    onSubmit: async ({ value }) => {
      const sent = await saveTeacherHealth({
        data: {
          slug: schoolSlug,
          memberId: card.memberId,
          version: card.health?.version,
          deliveredOn: value.deliveredOn,
        },
      }).catch(() => undefined)
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const { answer, save } = useSave(form)
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)

  async function remove() {
    setFailure(undefined)
    const sent: Answer | undefined = await saveTeacherHealth({
      data: {
        slug: schoolSlug,
        memberId: card.memberId,
        version: card.health?.version,
      },
    }).catch(() => undefined)
    if (!sent?.ok) {
      setFailure(sent ? refusalText(sent.error) : m.admin_failed())
      return
    }
    setRemoving(false)
    form.reset({ deliveredOn: '' })
    await router.invalidate()
  }

  // Spec 0023, AC-3: with a period end, when the delivery is due.
  const period = card.approval?.period
  const note = () => (
    <div className="flex flex-col gap-2">
      {period ? (
        <p>
          {m.teachers_health_window({
            from: day(period.healthWindowStart),
            to: day(period.end),
          })}
        </p>
      ) : null}
      <p className="text-sm text-text-muted">{m.teachers_health_note()}</p>
    </div>
  )
  const read = () => (
    <div className="flex flex-col gap-4">
      <DescriptionList
        items={[
          {
            term: m.teachers_field_delivered_on(),
            detail: <HealthDate card={card} />,
          },
        ]}
      />
      {note()}
      {card.editable.health && card.health ? (
        <div>
          <Button variant="secondary" onClick={() => setRemoving(true)}>
            {m.teachers_health_remove()}
          </Button>
        </div>
      ) : null}
    </div>
  )

  if (!card.editable.health) {
    return (
      <ReadCard id="helseattest" title={m.teachers_health_heading()}>
        {read()}
      </ReadCard>
    )
  }
  return (
    <>
      <EditableSection
        id="helseattest"
        title={m.teachers_health_heading()}
        isDirty={dirty}
        labels={{ edit: m.teachers_edit() }}
        renderRead={read}
        renderEdit={() => (
          <div className="flex flex-col gap-4">
            <form.Field name="deliveredOn">
              {(field) => (
                <DateField
                  field={field}
                  label={m.teachers_field_delivered_on()}
                  required
                  today={card.today}
                  max={card.today}
                />
              )}
            </form.Field>
            {note()}
          </div>
        )}
        onSave={save}
        onKeepMine={save}
        onCancel={() => form.reset(startOf(card))}
      />
      <Dialog
        open={removing}
        onOpenChange={setRemoving}
        title={m.teachers_health_remove_title()}
        description={m.teachers_health_remove_body()}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(false)}>
              {m.teachers_cancel()}
            </Button>
            <Button variant="danger" onClick={() => void remove()}>
              {m.teachers_health_remove()}
            </Button>
          </>
        }
      >
        <InlineStatus tone="danger">{failure}</InlineStatus>
      </Dialog>
    </>
  )
}

const firstAidWarning = (card: TeacherCardView) =>
  card.firstAidMissing ? (
    <InlineStatus tone="warning">{m.teachers_first_aid_warning()}</InlineStatus>
  ) : null

// "Undervisning" (AC-10): three switches, and the first aid warning without blocking.
export function TeachingSection({ schoolSlug, card }: SectionProps) {
  const router = useRouter()
  const startOf = (c: TeacherCardView) => ({
    tgk: c.profile.teachesTgk,
    tim: c.profile.teachesTim,
    firstAid: c.profile.teachesFirstAid,
  })
  const form = useForm({
    defaultValues: startOf(card),
    validators: { onSubmit: teacherTeachingFields },
    onSubmit: async ({ value }) => {
      const sent = await saveTeacherTeaching({
        data: {
          slug: schoolSlug,
          memberId: card.memberId,
          version: card.profileVersion,
          ...value,
        },
      }).catch(() => undefined)
      answer.current = sectionResult(sent)
      if (answer.current.ok) {
        form.reset(value)
        await router.invalidate()
      }
    },
  })
  const { answer, save } = useSave(form)
  const dirty = useStore(form.store, (s) => !s.isDefaultValue)

  const read = () => (
    <div className="flex flex-col gap-4">
      <DescriptionList
        items={[
          {
            term: m.teachers_field_tgk(),
            detail: yesNo(card.profile.teachesTgk),
          },
          {
            term: m.teachers_field_tim(),
            detail: yesNo(card.profile.teachesTim),
          },
          {
            term: m.teachers_field_first_aid(),
            detail: yesNo(card.profile.teachesFirstAid),
          },
        ]}
      />
      {firstAidWarning(card)}
    </div>
  )

  if (!card.editable.teaching) {
    return <ReadCard title={m.teachers_teaching_heading()}>{read()}</ReadCard>
  }
  return (
    <EditableSection
      title={m.teachers_teaching_heading()}
      isDirty={dirty}
      labels={{ edit: m.teachers_edit() }}
      renderRead={read}
      renderEdit={() => (
        <div className="flex flex-col gap-4">
          <form.Field name="tgk">
            {(field) => (
              <SwitchField field={field} label={m.teachers_field_tgk()} />
            )}
          </form.Field>
          <form.Field name="tim">
            {(field) => (
              <SwitchField field={field} label={m.teachers_field_tim()} />
            )}
          </form.Field>
          <form.Field name="firstAid">
            {(field) => (
              <SwitchField field={field} label={m.teachers_field_first_aid()} />
            )}
          </form.Field>
          {firstAidWarning(card)}
        </div>
      )}
      onSave={save}
      onKeepMine={save}
      onCancel={() => form.reset(startOf(card))}
    />
  )
}
