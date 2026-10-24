import {
  type AddAuthorisationsFields,
  addAuthorisationsFieldsOn,
  authorisationShown,
  type ConfirmAuthorisationFields,
  confirmAuthorisationFieldsOn,
  earliestCardDay,
  endAuthorisationFieldsOn,
  latestCardDay,
  periodEndHint,
  specialEducationFieldsOn,
  toAddAuthorisations,
  toConfirmAuthorisation,
} from '@gront-lys/core/people'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { useRouter } from '@tanstack/react-router'
import { type FormEvent, useId, useState } from 'react'
import type { z } from 'zod'
import type { AuthorisationView, TeacherCardView } from './actions'
import {
  addAuthorisations,
  confirmAuthorisation,
  endAuthorisation,
  removeAuthorisation,
  saveSpecialEducation,
} from './authorisations'
import {
  areaWord,
  authorisationRefusalText,
  authorisationStateWord,
  day,
  shownChoices,
  shownText,
} from './words'

// "Klassegodkjenninger" (spec 0015, AC-2 to AC-5, AC-7): current rows first, then "Historikk".
// The leader adds classes, confirms, ends and removes them; the card's own teacher or deputy reads
// it, checks included. The dialogs
// stay open on a refusal, with its words beside the form, and close once the page reloads.

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

type Open =
  | { readonly kind: 'add' }
  | { readonly kind: 'confirm'; readonly row: AuthorisationView }
  | { readonly kind: 'end'; readonly row: AuthorisationView }
  | { readonly kind: 'remove'; readonly row: AuthorisationView }
  | { readonly kind: 'checks'; readonly row: AuthorisationView }
  | { readonly kind: 'special'; readonly row: AuthorisationView }

export function AuthorisationSection({
  schoolSlug,
  card,
}: {
  readonly schoolSlug: string
  readonly card: TeacherCardView
}) {
  const [open, setOpen] = useState<Open | undefined>()
  // A new key per opening, so a dialog starts afresh.
  const [key, setKey] = useState(0)
  const editable = card.editable.authorisations
  const { current, history, addable } = card.authorisations
  const start = (next: Open) => {
    setKey((k) => k + 1)
    setOpen(next)
  }
  const close = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined)
  }
  const list = (rows: readonly AuthorisationView[]) => (
    <ul className="flex flex-col divide-y divide-border border-y border-border">
      {rows.map((row) => (
        <li key={row.id}>
          <AuthorisationItem
            row={row}
            editable={editable}
            onOpen={(kind) => start({ kind, row })}
          />
        </li>
      ))}
    </ul>
  )
  return (
    <SectionBlock
      id="klassegodkjenninger"
      title={m.teachers_auth_heading()}
      action={
        editable && addable.length > 0 ? (
          <Button variant="ghost" onClick={() => start({ kind: 'add' })}>
            {m.teachers_auth_add()}
          </Button>
        ) : undefined
      }
    >
      {current.length === 0 && history.length === 0 ? (
        <p className="text-text-muted">{m.teachers_auth_empty()}</p>
      ) : null}
      {current.length > 0 ? list(current) : null}
      {history.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-semibold">{m.teachers_auth_history()}</h3>
          {list(history)}
        </div>
      ) : null}
      {editable && open?.kind === 'add' ? (
        <AddDialog
          key={key}
          schoolSlug={schoolSlug}
          memberId={card.memberId}
          classes={addable}
          today={card.today}
          onOpenChange={close}
        />
      ) : null}
      {editable && open?.kind === 'confirm' ? (
        <ConfirmDialog
          key={key}
          schoolSlug={schoolSlug}
          row={open.row}
          today={card.today}
          onOpenChange={close}
        />
      ) : null}
      {editable && open?.kind === 'end' ? (
        <EndDialog
          key={key}
          schoolSlug={schoolSlug}
          name={card.name}
          row={open.row}
          today={card.today}
          onOpenChange={close}
        />
      ) : null}
      {editable && open?.kind === 'remove' ? (
        <RemoveDialog
          key={key}
          schoolSlug={schoolSlug}
          row={open.row}
          onOpenChange={close}
        />
      ) : null}
      {open?.kind === 'checks' ? (
        <ChecksDialog key={key} row={open.row} onOpenChange={close} />
      ) : null}
      {editable && open?.kind === 'special' ? (
        <SpecialEducationDialog
          key={key}
          schoolSlug={schoolSlug}
          row={open.row}
          today={card.today}
          onOpenChange={close}
        />
      ) : null}
    </SectionBlock>
  )
}

function AuthorisationItem({
  row,
  editable,
  onOpen,
}: {
  readonly row: AuthorisationView
  readonly editable: boolean
  readonly onOpen: (
    kind: 'confirm' | 'end' | 'remove' | 'checks' | 'special',
  ) => void
}) {
  const state = authorisationStateWord(row.state, row.endedOn)
  const { latest } = row
  const again = row.state !== 'waiting'
  const current = row.state !== 'ended'
  const label = { klasse: row.classLabel }
  return (
    // The text keeps at least 15rem and the buttons wrap below it, so a narrow card in the split
    // view never squeezes the text to one letter per line.
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-60 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{row.classLabel}</p>
          <Badge tone={state.tone}>{state.text}</Badge>
        </div>
        {latest ? (
          <>
            <p className="text-sm">
              {m.teachers_auth_valid_until_text({
                date: day(latest.validUntil),
              })}
            </p>
            <p className="text-sm text-text-muted">
              {m.teachers_auth_checked_text({
                date: day(latest.checkedOn),
                name: latest.confirmedBy ?? m.teachers_auth_name_removed(),
                shown: shownText(latest.shown, latest.shownNote),
              })}
            </p>
          </>
        ) : null}
        {row.specialEducationOn ? (
          <p className="text-sm">
            {m.teachers_auth_special_text({
              date: day(row.specialEducationOn),
            })}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {editable && current ? (
          <Button
            variant="secondary"
            aria-label={
              again
                ? m.teachers_auth_confirm_again_label(label)
                : m.teachers_auth_confirm_label(label)
            }
            onClick={() => onOpen('confirm')}
          >
            {again
              ? m.teachers_auth_confirm_again()
              : m.teachers_auth_confirm()}
          </Button>
        ) : null}
        {row.checks.length > 0 ? (
          <Button
            variant="ghost"
            aria-label={m.teachers_auth_checks_label(label)}
            onClick={() => onOpen('checks')}
          >
            {m.teachers_auth_checks()}
          </Button>
        ) : null}
        {editable && current ? (
          <Button
            variant="ghost"
            aria-label={m.teachers_auth_special_label(label)}
            onClick={() => onOpen('special')}
          >
            {m.teachers_auth_special()}
          </Button>
        ) : null}
        {editable && current ? (
          <Button
            variant="ghost"
            aria-label={m.teachers_auth_end_label(label)}
            onClick={() => onOpen('end')}
          >
            {m.teachers_auth_end()}
          </Button>
        ) : null}
        {editable && current && row.checks.length === 0 ? (
          <Button
            variant="ghost"
            aria-label={m.teachers_auth_remove_label(label)}
            onClick={() => onOpen('remove')}
          >
            {m.teachers_auth_remove()}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

type Errors = Readonly<Record<string, string>>

// A schema's issues as words, keyed by the dotted path of their field.
function errorsOf(result: {
  readonly success: boolean
  readonly error?: z.ZodError
}): Errors {
  const errors: Record<string, string> = {}
  for (const issue of result.error?.issues ?? []) {
    const path = issue.path.map(String).join('.')
    errors[path] ??= authorisationRefusalText(issue.message)
  }
  return errors
}

// Runs one save and answers whether it went through; a refusal's words land in `failure`.
function useSubmit(onOpenChange: (open: boolean) => void) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  async function run(send: () => Promise<Answer>) {
    setFailure(undefined)
    setBusy(true)
    const answer = await send().catch(() => undefined)
    setBusy(false)
    if (!answer) {
      setFailure(m.admin_failed())
      return
    }
    if (!answer.ok) {
      setFailure(authorisationRefusalText(answer.error))
      return
    }
    await router.invalidate()
    onOpenChange(false)
  }
  return { failure, busy, run }
}

type CheckValues = {
  readonly shown: string
  readonly shownNote: string
  readonly checkedOn: string
  readonly attested: boolean
}

// "Hva ble vist", the description and "Kontrollert dato" (AC-4), shared by both dialogs.
function CheckInputs({
  values,
  errors,
  today,
  onChange,
}: {
  readonly values: CheckValues
  readonly errors: Errors
  readonly today: string
  readonly onChange: (next: Partial<CheckValues>) => void
}) {
  return (
    <>
      <Field
        layout="group"
        label={m.teachers_auth_field_shown()}
        required
        error={errors.shown}
      >
        <RadioGroup
          name="shown"
          value={values.shown}
          onValueChange={(shown) => onChange({ shown })}
        >
          {authorisationShown.map((shown) => (
            <Radio key={shown} value={shown} label={shownChoices[shown]()} />
          ))}
        </RadioGroup>
      </Field>
      {values.shown === 'other' ? (
        <Field
          label={m.teachers_auth_field_shown_note()}
          hint={m.teachers_auth_shown_note_hint()}
          required
          error={errors.shownNote}
        >
          <Textarea
            name="shownNote"
            maxLength={200}
            rows={2}
            value={values.shownNote}
            onChange={(e) => onChange({ shownNote: e.target.value })}
          />
        </Field>
      ) : null}
      <Field
        label={m.teachers_auth_field_checked_on()}
        required
        error={errors.checkedOn}
      >
        <Input
          type="date"
          name="checkedOn"
          min={earliestCardDay}
          max={today}
          value={values.checkedOn}
          onChange={(e) => onChange({ checkedOn: e.target.value })}
        />
      </Field>
    </>
  )
}

// One "Gyldig til" (AC-4): the help text, and a gentle word when it is not 31 December.
function ValidUntilInput({
  name,
  label,
  value,
  error,
  today,
  onChange,
}: {
  readonly name: string
  readonly label: string
  readonly value: string
  readonly error: string | undefined
  readonly today: string
  readonly onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <Field
        label={label}
        hint={m.teachers_auth_valid_until_hint()}
        required
        error={error}
      >
        <Input
          type="date"
          name={name}
          min={earliestCardDay}
          max={latestCardDay(today)}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
      <InlineStatus tone="warning">
        {!error && periodEndHint(value)
          ? m.teachers_auth_period_end_hint()
          : undefined}
      </InlineStatus>
    </div>
  )
}

function AttestInput({
  checked,
  error,
  onChange,
}: {
  readonly checked: boolean
  readonly error: string | undefined
  readonly onChange: (checked: boolean) => void
}) {
  return (
    <Field
      layout="inline"
      label={m.teachers_auth_field_attest()}
      required
      error={error}
    >
      <Checkbox
        name="attested"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </Field>
  )
}

function DialogButtons({
  busy,
  onCancel,
}: {
  readonly busy: boolean
  readonly onCancel: () => void
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button type="submit" disabled={busy}>
        {m.teachers_auth_save()}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={onCancel}>
        {m.teachers_cancel()}
      </Button>
    </div>
  )
}

// "Legg til klasser" (AC-3): one "Gyldig til" per ticked class, each filled with the first date
// typed until it is changed on its own.
function AddDialog({
  schoolSlug,
  memberId,
  classes,
  today,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly memberId: string
  readonly classes: readonly { readonly code: string; readonly label: string }[]
  readonly today: string
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, busy, run } = useSubmit(onOpenChange)
  const [values, setValues] = useState<AddAuthorisationsFields>({
    classes: [],
    when: 'now',
    shown: '',
    shownNote: '',
    checkedOn: today,
    validUntil: {},
    attested: false,
    specialEducationOn: '',
  })
  // The class whose "Gyldig til" was typed first: every other ticked class shows its current
  // value until its own is typed. The code, not the value, so a half typed date never sticks.
  const [firstCode, setFirstCode] = useState<string | undefined>()
  const [ownDates, setOwnDates] = useState<ReadonlySet<string>>(new Set())
  const [errors, setErrors] = useState<Errors>({})
  const classesErrorId = useId()
  const change = (next: Partial<AddAuthorisationsFields>) =>
    setValues((v) => ({ ...v, ...next }))
  type Code = AddAuthorisationsFields['classes'][number]
  // The dialog only lists classes core accepts (`addable` comes from `authorisableClasses`).
  const codes = classes.map((c) => c.code as Code)
  const toggle = (code: Code, on: boolean) =>
    setValues((v) => ({
      ...v,
      classes: codes.filter((c) => (c === code ? on : v.classes.includes(c))),
    }))
  const setDate = (code: Code, value: string) => {
    setFirstCode((first) => first ?? code)
    setOwnDates((own) => new Set(own).add(code))
    change({ validUntil: { ...values.validUntil, [code]: value } })
  }
  const dateOf = (code: Code) =>
    (ownDates.has(code) ? values.validUntil[code] : undefined) ??
    (firstCode ? values.validUntil[firstCode] : undefined) ??
    ''
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const filled = {
      ...values,
      validUntil: Object.fromEntries(
        values.classes.map((code) => [code, dateOf(code)]),
      ),
    }
    const checked = addAuthorisationsFieldsOn(today).safeParse(filled)
    setErrors(errorsOf(checked))
    if (!checked.success) return
    void run(() =>
      addAuthorisations({
        data: { ...toAddAuthorisations(memberId, filled), slug: schoolSlug },
      }),
    )
  }
  const labelOf = (code: string) =>
    classes.find((c) => c.code === code)?.label ?? code
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_auth_add_title()}
      holdsUnsavedInput
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={submit}
      >
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={errors.classes ? classesErrorId : undefined}
        >
          <legend className="mb-1 font-medium">
            {m.teachers_auth_field_classes()}
            <span className="ml-2 text-sm font-normal text-text-muted">
              {m.ui_required()}
            </span>
          </legend>
          <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
            {codes.map((code) => (
              <Field key={code} layout="inline" label={labelOf(code)}>
                <Checkbox
                  name="classes"
                  value={code}
                  checked={values.classes.includes(code)}
                  onChange={(e) => toggle(code, e.target.checked)}
                />
              </Field>
            ))}
          </div>
          <div id={classesErrorId}>
            <InlineStatus tone="danger">{errors.classes}</InlineStatus>
          </div>
        </fieldset>
        <Field layout="group" label={m.teachers_auth_field_when()} required>
          <RadioGroup
            name="when"
            value={values.when}
            onValueChange={(when) =>
              change({ when: when === 'later' ? 'later' : 'now' })
            }
          >
            <Radio value="now" label={m.teachers_auth_when_now()} />
            <Radio value="later" label={m.teachers_auth_when_later()} />
          </RadioGroup>
        </Field>
        {values.when === 'now' ? (
          <>
            <CheckInputs
              values={values}
              errors={errors}
              today={today}
              onChange={change}
            />
            {values.classes.length > 0 ? (
              <div className="flex flex-col gap-3">
                {values.classes.map((code) => (
                  <ValidUntilInput
                    key={code}
                    name={`validUntil.${code}`}
                    label={m.teachers_auth_field_valid_until_class({
                      klasse: labelOf(code),
                    })}
                    value={dateOf(code)}
                    error={errors[`validUntil.${code}`]}
                    today={today}
                    onChange={(value) => setDate(code, value)}
                  />
                ))}
              </div>
            ) : null}
            <AttestInput
              checked={values.attested}
              error={errors.attested}
              onChange={(attested) => change({ attested })}
            />
          </>
        ) : null}
        <SpecialEducationInput
          value={values.specialEducationOn}
          error={errors.specialEducationOn}
          today={today}
          onChange={(specialEducationOn) => change({ specialEducationOn })}
        />
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <DialogButtons busy={busy} onCancel={() => onOpenChange(false)} />
      </form>
    </Dialog>
  )
}

// "Spesialutdanning fullført" (spec 0023, AC-21): optional, not after today.
function SpecialEducationInput({
  value,
  error,
  today,
  onChange,
}: {
  readonly value: string
  readonly error: string | undefined
  readonly today: string
  readonly onChange: (value: string) => void
}) {
  return (
    <Field
      label={m.teachers_auth_field_special()}
      hint={m.teachers_auth_special_hint()}
      error={error}
    >
      <Input
        type="date"
        name="specialEducationOn"
        min={earliestCardDay}
        max={today}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  )
}

// "Spesialutdanning" on a current row (spec 0023, AC-21): sets, changes or clears the day.
function SpecialEducationDialog({
  schoolSlug,
  row,
  today,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly row: AuthorisationView
  readonly today: string
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, busy, run } = useSubmit(onOpenChange)
  const [specialEducationOn, setDay] = useState(row.specialEducationOn ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const checked = specialEducationFieldsOn(today).safeParse({
      specialEducationOn,
    })
    setErrors(errorsOf(checked))
    if (!checked.success) return
    void run(() =>
      saveSpecialEducation({
        data: {
          slug: schoolSlug,
          id: row.id,
          version: row.version,
          specialEducationOn: specialEducationOn || undefined,
        },
      }),
    )
  }
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_auth_special_title({ klasse: row.classLabel })}
      holdsUnsavedInput
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={submit}
      >
        <SpecialEducationInput
          value={specialEducationOn}
          error={errors.specialEducationOn}
          today={today}
          onChange={setDay}
        />
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <DialogButtons busy={busy} onCancel={() => onOpenChange(false)} />
      </form>
    </Dialog>
  )
}

// "Bekreft" and "Bekreft på nytt" (AC-4): again, "Gyldig til" starts from the latest check, so
// the same approval can be confirmed unchanged.
export function ConfirmDialog({
  schoolSlug,
  row,
  today,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly row: AuthorisationView
  readonly today: string
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, busy, run } = useSubmit(onOpenChange)
  const [values, setValues] = useState<ConfirmAuthorisationFields>({
    shown: '',
    shownNote: '',
    checkedOn: today,
    validUntil: row.latest?.validUntil ?? '',
    attested: false,
  })
  const [errors, setErrors] = useState<Errors>({})
  const change = (next: Partial<ConfirmAuthorisationFields>) =>
    setValues((v) => ({ ...v, ...next }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const checked = confirmAuthorisationFieldsOn(today).safeParse(values)
    setErrors(errorsOf(checked))
    if (!checked.success) return
    void run(() =>
      confirmAuthorisation({
        data: { ...toConfirmAuthorisation(row, values), slug: schoolSlug },
      }),
    )
  }
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_auth_confirm_title({ klasse: row.classLabel })}
      holdsUnsavedInput
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={submit}
      >
        <CheckInputs
          values={values}
          errors={errors}
          today={today}
          onChange={change}
        />
        <ValidUntilInput
          name="validUntil"
          label={m.teachers_auth_field_valid_until()}
          value={values.validUntil}
          error={errors.validUntil}
          today={today}
          onChange={(validUntil) => change({ validUntil })}
        />
        <AttestInput
          checked={values.attested}
          error={errors.attested}
          onChange={(attested) => change({ attested })}
        />
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <DialogButtons busy={busy} onCancel={() => onOpenChange(false)} />
      </form>
    </Dialog>
  )
}

// "Avslutt" (AC-5): the end day, never after today, before the row was made or before its latest
// check. Allowed for a class a held deputy area needs, with the warning.
function EndDialog({
  schoolSlug,
  name,
  row,
  today,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly name: string
  readonly row: AuthorisationView
  readonly today: string
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, busy, run } = useSubmit(onOpenChange)
  const [endedOn, setEndedOn] = useState(today)
  const [errors, setErrors] = useState<Errors>({})
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const checked = endAuthorisationFieldsOn(today, {
      createdDay: row.createdDay,
      latestCheckedOn: row.latest?.checkedOn,
    }).safeParse({ endedOn })
    setErrors(errorsOf(checked))
    if (!checked.success) return
    void run(() =>
      endAuthorisation({
        data: { slug: schoolSlug, id: row.id, version: row.version, endedOn },
      }),
    )
  }
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_auth_end_title({ klasse: row.classLabel })}
      description={m.teachers_auth_end_body()}
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={submit}
      >
        {row.endWarnings.map((area) => (
          <InlineStatus key={area} tone="warning">
            {m.teachers_auth_end_warning({ name, omrade: areaWord(area) })}
          </InlineStatus>
        ))}
        <Field
          label={m.teachers_auth_field_ended_on()}
          required
          error={errors.endedOn}
        >
          <Input
            type="date"
            name="endedOn"
            min={row.createdDay}
            max={today}
            value={endedOn}
            onChange={(e) => setEndedOn(e.target.value)}
          />
        </Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="danger" disabled={busy}>
            {m.teachers_auth_end()}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {m.teachers_cancel()}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

// "Fjern" (AC-5): only a waiting row with no check, registered by mistake.
function RemoveDialog({
  schoolSlug,
  row,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly row: AuthorisationView
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, busy, run } = useSubmit(onOpenChange)
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_auth_remove_title({ klasse: row.classLabel })}
      description={m.teachers_auth_remove_body()}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {m.teachers_cancel()}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() =>
              void run(() =>
                removeAuthorisation({
                  data: { slug: schoolSlug, id: row.id, version: row.version },
                }),
              )
            }
          >
            {m.teachers_auth_remove()}
          </Button>
        </>
      }
    >
      <InlineStatus tone="danger">{failure}</InlineStatus>
    </Dialog>
  )
}

// "Vis kontroller" (AC-7): every check, newest first, read only.
function ChecksDialog({
  row,
  onOpenChange,
}: {
  readonly row: AuthorisationView
  readonly onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_auth_checks_title({ klasse: row.classLabel })}
      footer={
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          {m.ui_close()}
        </Button>
      }
    >
      <ol className="flex flex-col gap-3">
        {row.checks.map((check) => (
          <li
            key={check.id}
            className="flex flex-col gap-1 rounded-control border border-border p-3 text-sm"
          >
            <p className="font-medium">
              {m.teachers_auth_check_checked_on({ date: day(check.checkedOn) })}
            </p>
            <p>
              {m.teachers_auth_valid_until_text({
                date: day(check.validUntil),
              })}
            </p>
            <p>
              {m.teachers_auth_check_shown({
                shown: shownText(check.shown, check.shownNote),
              })}
            </p>
            <p className="text-text-muted">
              {m.teachers_auth_check_confirmed({
                name: check.confirmedBy ?? m.teachers_auth_name_removed(),
                date: day(check.confirmedOn),
              })}
            </p>
          </li>
        ))}
      </ol>
    </Dialog>
  )
}
