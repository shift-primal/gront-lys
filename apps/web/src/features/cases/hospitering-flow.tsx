import {
  type HospiteringPeopleForm,
  hospiteringPeopleFormFor,
  type MoveHospiteringForm,
  moveHospiteringFormFor,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import {
  changeHospiteringPeople,
  moveHospitering,
} from '#/features/hospitering/server'
import type { CasePageData } from './actions'
import { caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'

// A hospitering's own flows on its page (spec 0026): "Flytt hospiteringen" (AC-5) and "Endre
// deltakere" (AC-4), each a dialog offered by the same check the server runs.

type Props = {
  readonly page: CasePageData
  readonly schoolSlug: string
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

// "Flytt hospiteringen" (AC-5): the date, with a reason when it changes ("Hvorfor flyttes
// hospiteringen?"), shown on the timeline as a moved date. Once observed, a date after today is
// refused (`hospitering_in_future`); while counted on a plan line the server refuses any move
// (`hospitering_counted`). Offered by `CasePageData.canMoveHospitering`.
export function MoveHospiteringButton({ page, schoolSlug }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const observed = page.step === 'observed'
  const schema = moveHospiteringFormFor({
    dueOn: page.dueOn,
    observed,
    today: page.today,
  })
  const defaults = (): MoveHospiteringForm => ({
    dueOn: page.dueOn ?? '',
    reason: '',
  })
  const form = useForm({
    defaultValues: defaults(),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const parsed = schema.parse(value)
      if (parsed.dueOn === page.dueOn) {
        setOpen(false)
        return
      }
      try {
        const answer = await moveHospitering({
          data: {
            slug: schoolSlug,
            caseId: page.caseId,
            seenEventId: page.seenEventId,
            expectedVersion: page.version,
            dueOn: parsed.dueOn,
            reason: parsed.reason,
          },
        })
        if (!answer.ok) {
          setFailure(
            answer.error === 'reason_required'
              ? m.form_error_required()
              : caseErrorText(answer.error),
          )
          if (answer.error === 'stale') await router.invalidate()
          return
        }
        // Reload first, so the page behind the dialog has the new version when it closes.
        await router.invalidate()
        setOpen(false)
        toast({ title: m.hospitering_move_done() })
      } catch {
        setFailure(m.case_error_failed())
      }
    },
  })

  function openDialog() {
    form.reset(defaults())
    setFailure(undefined)
    setOpen(true)
  }

  return (
    <>
      <Button variant="secondary" onClick={openDialog}>
        {m.hospitering_move()}
      </Button>
      <form.Subscribe
        selector={(s) =>
          [s.isSubmitting, !s.isDefaultValue, s.values.dueOn] as const
        }
      >
        {([busy, dirty, dueOn]) => (
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={m.hospitering_move()}
            description={
              observed
                ? m.hospitering_move_lead_observed()
                : m.hospitering_move_lead()
            }
            holdsUnsavedInput={dirty}
            footer={
              <>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {m.ui_cancel()}
                </Button>
                <Button
                  onClick={() => void form.handleSubmit()}
                  disabled={busy}
                >
                  {busy
                    ? m.hospitering_move_busy()
                    : m.hospitering_move_submit()}
                </Button>
              </>
            }
          >
            <form
              noValidate
              aria-label={m.hospitering_move()}
              className="flex flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault()
                void form.handleSubmit()
              }}
            >
              <form.Field name="dueOn">
                {(field) => (
                  <Field
                    label={m.hospitering_field_date()}
                    error={fieldMessage(field.state.meta.errors)}
                    required
                  >
                    <Input
                      type="date"
                      name={field.name}
                      max={observed ? page.today : undefined}
                      value={text(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
              {dueOn !== (page.dueOn ?? '') ? (
                <form.Field name="reason">
                  {(field) => (
                    <Field
                      label={m.hospitering_move_reason()}
                      hint={m.case_field_reason_hint()}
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
            </form>
            <InlineStatus tone="danger">{failure}</InlineStatus>
          </Dialog>
        )}
      </form.Subscribe>
    </>
  )
}

// "Endre deltakere" (AC-4): who is observed and who observes, by "Ny hospitering"'s rules, while
// planned. On the faglig leder's own the active faglig leder stays an observer, with an optional
// medansvarlig beside them; on a collegial one the one colleague observing. Offered by
// `CasePageData.hospiteringPeopleOptions`, only to a leader or the owner.
export function ChangeHospiteringPeopleButton({ page, schoolSlug }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const options = page.hospiteringPeopleOptions
  const leader = page.category === 'leader'
  const schema = hospiteringPeopleFormFor(page.category)
  const defaults = (): HospiteringPeopleForm => {
    const on = (role: string) =>
      page.people.filter((p) => p.role === role).map((p) => p.memberId)
    return {
      observedMemberId: on('observed')[0] ?? '',
      observerMemberId:
        on('observer').find((id) => id !== options?.leader?.id) ?? '',
    }
  }
  const form = useForm({
    defaultValues: defaults(),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const parsed = schema.parse(value)
      try {
        const answer = await changeHospiteringPeople({
          data: {
            slug: schoolSlug,
            caseId: page.caseId,
            seenEventId: page.seenEventId,
            observedMemberId: parsed.observedMemberId,
            observerMemberId: parsed.observerMemberId,
          },
        })
        if (!answer.ok) {
          setFailure(caseErrorText(answer.error))
          if (answer.error === 'stale') await router.invalidate()
          return
        }
        await router.invalidate()
        setOpen(false)
        toast({ title: m.hospitering_people_done() })
      } catch {
        setFailure(m.case_error_failed())
      }
    },
  })

  if (!options) return null

  function openDialog() {
    form.reset(defaults())
    setFailure(undefined)
    setOpen(true)
  }

  return (
    <>
      <div>
        <Button variant="secondary" onClick={openDialog}>
          {m.hospitering_people_change()}
        </Button>
      </div>
      <form.Subscribe
        selector={(s) =>
          [
            s.isSubmitting,
            !s.isDefaultValue,
            text(s.values.observedMemberId),
          ] as const
        }
      >
        {([busy, dirty, observed]) => (
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={m.hospitering_people_change()}
            description={m.hospitering_people_lead()}
            holdsUnsavedInput={dirty}
            footer={
              <>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {m.ui_cancel()}
                </Button>
                <Button
                  onClick={() => void form.handleSubmit()}
                  disabled={busy}
                >
                  {busy
                    ? m.hospitering_people_busy()
                    : m.hospitering_people_submit()}
                </Button>
              </>
            }
          >
            <form
              noValidate
              aria-label={m.hospitering_people_change()}
              className="flex flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault()
                void form.handleSubmit()
              }}
            >
              <form.Field name="observedMemberId">
                {(field) => (
                  <Field
                    label={m.hospitering_field_observed()}
                    error={fieldMessage(field.state.meta.errors)}
                    required
                  >
                    <Select
                      name={field.name}
                      value={text(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    >
                      <option value="">
                        {m.hospitering_observed_choose()}
                      </option>
                      {options.observable.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </form.Field>
              {leader && options.leader ? (
                <p>
                  {m.hospitering_observer_leader({
                    name: options.leader.name,
                  })}
                </p>
              ) : null}
              <form.Field name="observerMemberId">
                {(field) => (
                  <Field
                    label={
                      leader
                        ? m.hospitering_field_deputy()
                        : m.hospitering_field_observer()
                    }
                    hint={leader ? m.hospitering_hint_deputy() : undefined}
                    error={fieldMessage(field.state.meta.errors)}
                    required={!leader}
                  >
                    <Select
                      name={field.name}
                      value={text(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    >
                      <option value="">
                        {leader
                          ? m.hospitering_deputy_none()
                          : m.hospitering_observer_choose()}
                      </option>
                      {options.observers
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
            </form>
            <InlineStatus tone="danger">{failure}</InlineStatus>
          </Dialog>
        )}
      </form.Subscribe>
    </>
  )
}
