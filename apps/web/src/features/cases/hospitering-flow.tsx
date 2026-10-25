import {
  type HospiteringPeopleForm,
  hospiteringPeopleFormFor,
  type MoveHospiteringForm,
  moveHospiteringFormFor,
} from '@gront-lys/core/cases'
import {
  type CountHospiteringFormInput,
  countHospiteringForm,
  periodOf,
} from '@gront-lys/core/planning'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import {
  changeHospiteringPeople,
  countHospiteringForPlan,
  moveHospitering,
} from '#/features/hospitering/server'
import { periodText, refusalText } from '#/features/planning/words'
import type { CasePageData } from './actions'
import { caseErrorText, memberName } from './case-words'
import { fieldMessage } from './form-errors'
import { useCaseDialogDraft } from './section-draft'

// A hospitering's own flows on its page (spec 0026): "Flytt hospiteringen" (AC-5), "Endre
// deltakere" (AC-4) and "Tell for årsplanen" (AC-7), each a dialog offered by the same check the
// server runs.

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
            expectedVersion: draft.base(),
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
          if (answer.error === 'stale') {
            draft.againstNewest()
            await router.invalidate()
          }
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
  // The new date and reason survive a reload, and the dialog opens again (spec 0040).
  const draft = useCaseDialogDraft<number>({
    page,
    dialog: 'moveHospitering',
    form,
    open,
    onOpen: () => setOpen(true),
    base: page.version,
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
            <InlineStatus tone="info">
              {draft.restored ? m.draft_restored() : undefined}
            </InlineStatus>
            <form
              noValidate
              aria-label={m.hospitering_move()}
              className="flex flex-col gap-6"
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
  const draft = useCaseDialogDraft<undefined>({
    page,
    dialog: 'hospiteringPeople',
    form,
    open,
    onOpen: () => setOpen(true),
    enabled: options !== undefined,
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
            <InlineStatus tone="info">
              {draft.restored ? m.draft_restored() : undefined}
            </InlineStatus>
            <form
              noValidate
              aria-label={m.hospitering_people_change()}
              className="flex flex-col gap-6"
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

// "Tell for årsplanen" (AC-7) in "Neste steg" of a closed faglig leder's hospitering: the line it
// is counted on for that line's readers, or, for the active faglig leder observing it, the offer.
// With a closed plan it says so and offers nothing; with no plan or no line for the observed
// teacher it says so and links to the plan, filtered to them, where a line is added. The dialog
// picks one of the teacher's lines and confirms "Hva ble gjort", prefilled from the plan's purpose;
// spec 0025's `countHospitering` checks every rule again.
export function PlanCount({ page, schoolSlug }: Props) {
  const count = page.planCount
  if (!count) return null
  if (count.kind === 'counted') {
    return <p>{m.hospitering_counted({ topic: count.topic })}</p>
  }
  if (count.closed) {
    return <p>{m.hospitering_count_plan_closed({ year: count.year })}</p>
  }
  if (count.lines.length === 0) {
    return (
      <p>
        {count.hasPlan
          ? m.hospitering_count_no_line({
              name: memberName(page.names, count.teacherId),
              year: count.year,
            })
          : m.hospitering_count_no_plan({ year: count.year })}{' '}
        <Link
          to="/s/$schoolSlug/arsplan"
          params={{ schoolSlug }}
          search={{ ar: count.year, laerer: count.teacherId }}
        >
          {m.hospitering_count_add_line()}
        </Link>
      </p>
    )
  }
  return <CountDialog page={page} schoolSlug={schoolSlug} offer={count} />
}

type Offer = Extract<NonNullable<CasePageData['planCount']>, { kind: 'offer' }>

function CountDialog({
  page,
  schoolSlug,
  offer,
}: Props & { readonly offer: Offer }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  // Made once per opening, not per render: the draft watches the form, and a new default each
  // render would never settle.
  const [id, setId] = useState(() => crypto.randomUUID())
  const defaults = (fresh = id): CountHospiteringFormInput => ({
    id: fresh,
    lineId: offer.lines.length === 1 ? (offer.lines[0]?.id ?? '') : '',
    caseId: page.caseId,
    note: offer.note,
  })
  const form = useForm({
    defaultValues: defaults(),
    validators: { onSubmit: countHospiteringForm },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const parsed = countHospiteringForm.parse(value)
      try {
        const answer = await countHospiteringForPlan({
          data: { slug: schoolSlug, ...parsed },
        })
        if (!answer.ok) {
          setFailure(refusalText(answer.error, offer.year))
          return
        }
        await router.invalidate()
        setOpen(false)
        toast({ title: m.hospitering_count_done() })
      } catch {
        setFailure(m.case_error_failed())
      }
    },
  })
  // The id is one of the values, so a restored draft keeps it and a retry stays one count.
  const draft = useCaseDialogDraft<undefined>({
    page,
    dialog: 'countHospitering',
    form,
    open,
    onOpen: () => setOpen(true),
  })

  function openDialog() {
    const next = crypto.randomUUID()
    setId(next)
    form.reset(defaults(next))
    setFailure(undefined)
    setOpen(true)
  }

  return (
    <>
      <div>
        <Button onClick={openDialog}>{m.hospitering_count()}</Button>
      </div>
      <form.Subscribe
        selector={(s) => [s.isSubmitting, !s.isDefaultValue] as const}
      >
        {([busy, dirty]) => (
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={m.hospitering_count()}
            description={m.hospitering_count_lead({ year: offer.year })}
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
                    ? m.hospitering_count_busy()
                    : m.hospitering_count_submit()}
                </Button>
              </>
            }
          >
            <InlineStatus tone="info">
              {draft.restored ? m.draft_restored() : undefined}
            </InlineStatus>
            <form
              noValidate
              aria-label={m.hospitering_count()}
              className="flex flex-col gap-6"
              onSubmit={(event) => {
                event.preventDefault()
                void form.handleSubmit()
              }}
            >
              <form.Field name="lineId">
                {(field) => (
                  <Field
                    layout="group"
                    label={m.hospitering_count_line()}
                    error={fieldMessage(field.state.meta.errors)}
                    required
                  >
                    <RadioGroup
                      name={field.name}
                      value={text(field.state.value)}
                      onValueChange={(value) => field.handleChange(value)}
                    >
                      {offer.lines.map((line) => (
                        <Radio
                          key={line.id}
                          value={line.id}
                          label={m.hospitering_count_line_option({
                            topic: line.topic,
                            period: periodText(
                              periodOf({
                                start: line.periodStart,
                                end: line.periodEnd,
                              }),
                            ),
                          })}
                        />
                      ))}
                    </RadioGroup>
                  </Field>
                )}
              </form.Field>
              <form.Field name="note">
                {(field) => (
                  <Field
                    label={m.hospitering_count_note()}
                    hint={m.case_hint_health()}
                    error={fieldMessage(field.state.meta.errors)}
                    required
                  >
                    <Textarea
                      name={field.name}
                      rows={4}
                      maxLength={4000}
                      value={text(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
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
