import {
  hospiteringArenas,
  hospiteringAudiences,
  hospiteringDefaultAudience,
  hospiteringOrigins,
  type NewHospiteringForm,
  newHospiteringFormChecked,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { FieldMore } from '@gront-lys/ui/field-more'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { useForm, useStore } from '@tanstack/react-form'
import { useRef, useState } from 'react'
import { fieldMessage } from '#/features/cases/form-errors'
import { categoryLabel, numericDayText } from '#/features/cases/labels'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { MeldReceipt } from '#/features/meld/meld-receipt'
import type { HospiteringOptions } from './actions'
import { createHospitering } from './server'
import {
  arenaLabels,
  audienceLabels,
  hospiteringFailure,
  originLabels,
} from './words'

const text = (value: unknown) => (typeof value === 'string' ? value : '')

// "<Hva slags> <dato>", for example "Kollegahospitering 12.11.2026": never a name (AC-1).
function defaultTitle(category: string, dueOn: string): string {
  if (!category || !dueOn) return ''
  return m.hospitering_title_default({
    kind: categoryLabel('hospitering', category),
    date: numericDayText(dueOn),
  })
}

// The fields "Flere detaljer" holds (spec 0032, AC-20): the time, the class (unless a deputy's own
// hospitering needs it), what kind of driving and the place; on the faglig leder's own also the
// deputy who comes along.
const optionalFields = [
  'startsAt',
  'classCode',
  'arenaDetail',
  'place',
] as const

// /s/<slug>/meld/hospitering (spec 0026, AC-2): "Hva slags" (a teacher plans only a collegial one
// and is not asked), "Hvem observeres", "Observatør" (on the faglig leder's own the active faglig
// leder, shown, plus an optional "Medansvarlig som er med"; on a collegial one one member),
// "Dato" (may be past, for one recorded afterwards), "Klokkeslett", "Klasse" (the observed
// teacher's authorised classes first), "Arena", "Sted", "Formål og forventninger", "Hvordan kom
// den i stand" (a spot check asks why), "Hvem ser den?" (the kind's default until the creator
// picks) and "Tittel", filled in from the kind and the date until the creator types their own.
// The browser makes the case id when the form mounts, so a double click or a retry lands on the
// one hospitering it made. From a teacher card that teacher is filled in as observed.
export function NewHospiteringPage({
  schoolSlug,
  options,
  observedMemberId,
}: {
  readonly schoolSlug: string
  readonly options: HospiteringOptions
  readonly observedMemberId?: string
}) {
  const [receipt, setReceipt] = useState<string>()
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()
  // Once the creator types a title or picks an audience, the kind no longer changes it.
  const titleEdited = useRef(false)
  const audienceEdited = useRef(false)

  const only =
    options.categories.length === 1 ? options.categories[0] : undefined
  const startCategory = only ?? ''
  const prefilled = options.observable.some((o) => o.id === observedMemberId)
    ? observedMemberId
    : undefined
  const defaultValues: NewHospiteringForm = {
    id,
    category: startCategory,
    observedMemberId: prefilled ?? '',
    observerMemberId: '',
    dueOn: '',
    startsAt: '',
    classCode: '',
    arena: '',
    arenaDetail: '',
    place: '',
    purpose: '',
    origin: '',
    spotCheckReason: '',
    audience:
      startCategory === 'leader' || startCategory === 'collegial'
        ? hospiteringDefaultAudience(startCategory)
        : '',
    title: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: newHospiteringFormChecked },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const parsed = newHospiteringFormChecked.parse(value)
      const answer = await createHospitering({
        data: { ...parsed, id, slug: schoolSlug },
      }).catch(() => undefined)
      if (!answer?.ok) {
        setFailure(
          answer && 'error' in answer
            ? hospiteringFailure(answer.error)
            : m.hospitering_failed(),
        )
        return
      }
      // The next one from this page is a new case (spec 0032, AC-19: the receipt, then a new id).
      setId(crypto.randomUUID())
      titleEdited.current = false
      audienceEdited.current = false
      form.reset()
      setReceipt(answer.value.reference)
    },
  })
  // What was typed survives the phone dropping the page, with the id made when it opened, so
  // a submit after a reload still makes one case (spec 0040, AC-3).
  const draft = useDraft<typeof id>({
    formKey: draftKeys.newHospitering(observedMemberId ?? 'none'),
    form,
    base: id,
    onRestore: (at) => {
      if (typeof at === 'string') setId(at)
      titleEdited.current = true
      audienceEdited.current = true
    },
  })

  const category = useStore(form.store, (s) => text(s.values.category))
  const observed = useStore(form.store, (s) => text(s.values.observedMemberId))
  const origin = useStore(form.store, (s) => text(s.values.origin))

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

  const prefillAudience = (kind: string) => {
    if (audienceEdited.current) return
    if (kind === 'leader' || kind === 'collegial') {
      form.setFieldValue('audience', hospiteringDefaultAudience(kind))
    }
  }

  // "Klasse" (AC-2): the observed teacher's authorised classes first, then the rest.
  const authorised = new Set(options.authorisedClasses[observed] ?? [])
  const firstClasses = options.classes.filter((c) => authorised.has(c.code))
  const otherClasses = options.classes.filter((c) => !authorised.has(c.code))
  // A deputy's own hospitering needs a class in their area (AC-2), so "Klasse" is required then.
  const classRequired = options.classNeededForLeader && category === 'leader'
  const collegialObservers = options.collegialObservers.filter(
    (o) => o.id !== observed,
  )

  if (receipt) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.hospitering_new_title()} />
        <MeldReceipt
          schoolSlug={schoolSlug}
          type="hospitering"
          reference={receipt}
          heading={m.hospitering_done({ reference: receipt })}
          text={m.meld_receipt_saved()}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.hospitering_new_title()}
        lead={m.hospitering_new_lead()}
      />
      <div className="flex max-w-text flex-col gap-5">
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
          {only ? (
            <p>
              {only === 'collegial'
                ? m.hospitering_kind_collegial_only()
                : categoryLabel('hospitering', only)}
            </p>
          ) : (
            <form.Field name="category">
              {(field) => (
                <Field
                  label={m.hospitering_field_kind()}
                  hint={
                    options.leader
                      ? undefined
                      : m.hospitering_leader_unavailable()
                  }
                  error={fieldMessage(field.state.meta.errors, 'choice')}
                  required
                >
                  <Select
                    name={field.name}
                    value={text(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(e) => {
                      field.handleChange(e.target.value)
                      form.setFieldValue('observerMemberId', '')
                      prefillTitle()
                      prefillAudience(e.target.value)
                    }}
                  >
                    <option value="">{m.hospitering_kind_choose()}</option>
                    {options.categories.map((c) => (
                      <option key={c} value={c}>
                        {categoryLabel('hospitering', c)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </form.Field>
          )}
          {category === 'collegial' ? (
            <p className="text-sm text-text-muted">
              {m.hospitering_collegial_note()}
            </p>
          ) : null}
          <form.Field name="observedMemberId">
            {(field) => (
              <Field
                label={m.hospitering_field_observed()}
                error={fieldMessage(field.state.meta.errors, 'choice')}
                required
              >
                <Select
                  name={field.name}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.hospitering_observed_choose()}</option>
                  {options.observable.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          {category === 'leader' && options.leader ? (
            <p>
              {m.hospitering_observer_leader({ name: options.leader.name })}
            </p>
          ) : null}
          {category === 'collegial' ? (
            <form.Field name="observerMemberId">
              {(field) => (
                <Field
                  label={m.hospitering_field_observer()}
                  error={fieldMessage(field.state.meta.errors, 'choice')}
                  required
                >
                  <Select
                    name={field.name}
                    value={text(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  >
                    <option value="">{m.hospitering_observer_choose()}</option>
                    {collegialObservers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </form.Field>
          ) : null}
          <form.Field name="dueOn">
            {(field) => (
              <Field
                label={m.hospitering_field_date()}
                hint={m.hospitering_hint_date()}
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
          {classRequired ? (
            <form.Field name="classCode">
              {(field) => (
                <Field
                  label={m.hospitering_field_class()}
                  hint={
                    options.classNeededForLeader && category === 'leader'
                      ? m.hospitering_hint_class_deputy()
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
                    <option value="">{m.hospitering_class_none()}</option>
                    {firstClasses.length > 0 ? (
                      <>
                        <optgroup
                          label={m.hospitering_class_group_authorised()}
                        >
                          {firstClasses.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={m.hospitering_class_group_other()}>
                          {otherClasses.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </optgroup>
                      </>
                    ) : (
                      otherClasses.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))
                    )}
                  </Select>
                </Field>
              )}
            </form.Field>
          ) : null}
          <form.Field name="arena">
            {(field) => (
              <Field
                label={m.hospitering_field_arena()}
                error={fieldMessage(field.state.meta.errors, 'choice')}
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
                error={fieldMessage(field.state.meta.errors, 'choice')}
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
          <form.Field name="audience">
            {(field) => (
              <Field
                label={m.hospitering_field_audience()}
                error={fieldMessage(field.state.meta.errors, 'choice')}
                required
              >
                <Select
                  name={field.name}
                  value={text(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    audienceEdited.current = true
                    field.handleChange(e.target.value)
                  }}
                >
                  {text(field.state.value) === '' ? (
                    <option value="">{m.hospitering_origin_choose()}</option>
                  ) : null}
                  {hospiteringAudiences.map((a) => (
                    <option key={a} value={a}>
                      {audienceLabels[a]()}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="title">
            {(field) => (
              <Field
                label={m.hospitering_field_title()}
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
              [
                ...optionalFields,
                // The faglig leder's own: the deputy who comes along is optional too.
                ...(state.values.category === 'leader'
                  ? (['observerMemberId'] as const)
                  : []),
              ].some(
                (name) =>
                  text(state.values[name]) !== '' ||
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
                {category === 'leader' && options.leader ? (
                  <form.Field name="observerMemberId">
                    {(field) => (
                      <Field
                        label={m.hospitering_field_deputy()}
                        hint={m.hospitering_hint_deputy()}
                        error={fieldMessage(field.state.meta.errors, 'choice')}
                      >
                        <Select
                          name={field.name}
                          value={text(field.state.value)}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                        >
                          <option value="">
                            {m.hospitering_deputy_none()}
                          </option>
                          {options.deputies
                            .filter((o) => o.id !== observed)
                            .map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                        </Select>
                      </Field>
                    )}
                  </form.Field>
                ) : null}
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
                {classRequired ? null : (
                  <form.Field name="classCode">
                    {(field) => (
                      <Field
                        label={m.hospitering_field_class()}
                        hint={
                          options.classNeededForLeader && category === 'leader'
                            ? m.hospitering_hint_class_deputy()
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
                          <option value="">{m.hospitering_class_none()}</option>
                          {firstClasses.length > 0 ? (
                            <>
                              <optgroup
                                label={m.hospitering_class_group_authorised()}
                              >
                                {firstClasses.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {c.label}
                                  </option>
                                ))}
                              </optgroup>
                              <optgroup
                                label={m.hospitering_class_group_other()}
                              >
                                {otherClasses.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {c.label}
                                  </option>
                                ))}
                              </optgroup>
                            </>
                          ) : (
                            otherClasses.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))
                          )}
                        </Select>
                      </Field>
                    )}
                  </form.Field>
                )}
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
              </FieldMore>
            )}
          </form.Subscribe>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <div>
                <Button type="submit" disabled={submitting}>
                  {submitting ? m.hospitering_busy() : m.hospitering_submit()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </div>
    </div>
  )
}
