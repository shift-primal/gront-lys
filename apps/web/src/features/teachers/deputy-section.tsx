import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { useRouter } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { stepUpCancelled, useStepUp } from '#/features/account/step-up'
import type { DeputyAreaView, TeacherCardView } from './actions'
import { assignDeputyArea, endDeputyArea } from './deputy-areas'
import { areaWord, day, refusalText } from './words'

// "Faglig medansvarlig" (spec 0015, AC-8 to AC-11): the three areas, who holds each, and this
// member's earlier ones. The leader assigns ("Tildel", or "Ta over området" from another holder)
// and ends an area; both ask for step up. The card's own teacher or deputy reads it.

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

type Open =
  | { readonly kind: 'assign'; readonly area: DeputyAreaView }
  | { readonly kind: 'end'; readonly area: DeputyAreaView }

export function DeputySection({
  schoolSlug,
  card,
}: {
  readonly schoolSlug: string
  readonly card: TeacherCardView
}) {
  const [open, setOpen] = useState<Open | undefined>()
  const [key, setKey] = useState(0)
  const { deputy } = card
  const leader = card.editable.authorisations
  const canAssign = leader && deputy.canAssign
  const start = (next: Open) => {
    setKey((k) => k + 1)
    setOpen(next)
  }
  const close = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined)
  }
  if (!deputy.shown) return null
  return (
    <SectionBlock id="faglig-medansvarlig" title={m.teachers_deputy_heading()}>
      {deputy.noArea ? (
        <InlineStatus tone="info">{m.teachers_deputy_no_area()}</InlineStatus>
      ) : null}
      {deputy.areas.length === 0 ? (
        <p className="text-text-muted">{m.teachers_deputy_none()}</p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {deputy.areas.map((area) => (
          <li key={area.area}>
            <AreaItem
              area={area}
              canAssign={canAssign}
              canEnd={leader}
              onOpen={(kind) => start({ kind, area })}
            />
          </li>
        ))}
      </ul>
      {deputy.history.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">{m.teachers_deputy_history()}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {deputy.history.map((h) => (
              <li key={h.id}>
                {m.teachers_deputy_history_line({
                  omrade: areaWord(h.area),
                  from: day(h.assignedOn),
                  to: day(h.endedOn),
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {leader ? (
        <p className="text-sm text-text-muted">
          {m.teachers_deputy_report_note()}
        </p>
      ) : null}
      {canAssign && open?.kind === 'assign' ? (
        <AssignDialog
          key={key}
          schoolSlug={schoolSlug}
          memberId={card.memberId}
          name={card.name}
          area={open.area}
          onOpenChange={close}
        />
      ) : null}
      {leader && open?.kind === 'end' ? (
        <EndDialog
          key={key}
          schoolSlug={schoolSlug}
          name={card.name}
          area={open.area}
          onOpenChange={close}
        />
      ) : null}
    </SectionBlock>
  )
}

function AreaItem({
  area,
  canAssign,
  canEnd,
  onOpen,
}: {
  readonly area: DeputyAreaView
  readonly canAssign: boolean
  readonly canEnd: boolean
  readonly onOpen: (kind: 'assign' | 'end') => void
}) {
  const label = { omrade: areaWord(area.area) }
  const status = area.held
    ? m.teachers_deputy_held_since({ date: day(area.held.since) })
    : area.holder
      ? m.teachers_deputy_held_by({ name: area.holder.name })
      : m.teachers_deputy_none()
  const why = area.eligibility.ok
    ? undefined
    : area.eligibility.reason === 'missing'
      ? m.teachers_deputy_missing({
          klasser: area.eligibility.classes.join(', '),
        })
      : m.teachers_deputy_no_classes()
  return (
    // The text keeps at least 15rem and the buttons wrap below it, so a narrow card in the split
    // view never squeezes the text to one letter per line.
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-60 flex-1 flex-col gap-1">
        <p className="font-medium">{areaWord(area.area)}</p>
        <p className="text-sm">{status}</p>
        {canAssign && !area.held && why ? (
          <p className="text-sm text-text-muted">{why}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {canEnd && area.held ? (
          <Button
            variant="ghost"
            aria-label={m.teachers_deputy_end_label(label)}
            onClick={() => onOpen('end')}
          >
            {m.teachers_deputy_end()}
          </Button>
        ) : null}
        {canAssign && !area.held ? (
          <Button
            variant="secondary"
            disabled={!area.eligibility.ok}
            aria-label={m.teachers_deputy_assign_label(label)}
            onClick={() => onOpen('assign')}
          >
            {m.teachers_deputy_assign()}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

// Runs one write behind step up; a refusal's words land in `failure`, and a done write reloads
// the card and closes the dialog.
function useAreaSubmit(onOpenChange: (open: boolean) => void) {
  const router = useRouter()
  const stepUp = useStepUp()
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  async function run(send: () => Promise<Answer>) {
    setFailure(undefined)
    setBusy(true)
    try {
      const answer = await stepUp.withStepUp(send)
      if (answer === stepUpCancelled) return
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        return
      }
      await router.invalidate()
      onOpenChange(false)
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }
  return { failure, busy, run, stepUpDialog: stepUp.dialog }
}

// "Tildel <område>" (AC-10): the law, the required tick for the three years, and, when someone
// else holds the area, that their row ends ("Ta over området").
function AssignDialog({
  schoolSlug,
  memberId,
  name,
  area,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly memberId: string
  readonly name: string
  readonly area: DeputyAreaView
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, busy, run, stepUpDialog } = useAreaSubmit(onOpenChange)
  const [practice, setPractice] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!practice) {
      setError(m.teachers_deputy_error_practice_required())
      return
    }
    setError(undefined)
    void run(() =>
      assignDeputyArea({
        data: {
          slug: schoolSlug,
          memberId,
          area: area.area,
          expectedHolderId: area.holder?.id,
          practiceConfirmed: true,
        },
      }),
    )
  }
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_deputy_assign_title({ omrade: areaWord(area.area) })}
      description={m.teachers_deputy_law()}
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={submit}
      >
        {area.holder ? (
          <InlineStatus tone="warning">
            {m.teachers_deputy_takeover_note({ name: area.holder.name })}
          </InlineStatus>
        ) : null}
        {area.leaderCovers ? (
          <InlineStatus tone="info">
            {m.teachers_deputy_leader_covers()}
          </InlineStatus>
        ) : null}
        <Field
          layout="inline"
          required
          error={error}
          label={m.teachers_deputy_practice({
            name,
            klasser: area.offeredClasses.join(', '),
          })}
        >
          <Checkbox
            name="practiceConfirmed"
            checked={practice}
            onChange={(e) => setPractice(e.target.checked)}
          />
        </Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            {area.holder
              ? m.teachers_deputy_takeover()
              : m.teachers_deputy_assign()}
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
      {stepUpDialog}
    </Dialog>
  )
}

// "Avslutt" on a held area (AC-11): cases keep their people, but this member no longer leads them.
function EndDialog({
  schoolSlug,
  name,
  area,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly name: string
  readonly area: DeputyAreaView
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, busy, run, stepUpDialog } = useAreaSubmit(onOpenChange)
  const assignmentId = area.held?.assignmentId
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_deputy_end_title({
        omrade: areaWord(area.area),
        name,
      })}
      description={m.teachers_deputy_end_body({ name })}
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
            disabled={busy || !assignmentId}
            onClick={() => {
              if (!assignmentId) return
              void run(() =>
                endDeputyArea({ data: { slug: schoolSlug, assignmentId } }),
              )
            }}
          >
            {m.teachers_deputy_end()}
          </Button>
        </>
      }
    >
      <InlineStatus tone="danger">{failure}</InlineStatus>
      {stepUpDialog}
    </Dialog>
  )
}
