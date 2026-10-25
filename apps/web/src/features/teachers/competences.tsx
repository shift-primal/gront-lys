import {
  type CompetenceKind,
  competenceKinds,
  earliestCardDay,
  latestCardDay,
  teacherCompetenceFields,
} from '@gront-lys/core/people'
import type { CompetenceRow } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { Select } from '@gront-lys/ui/select'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import type { z } from 'zod'
import { draftKeys } from '#/features/drafts/keys'
import { useDraft } from '#/features/drafts/use-draft'
import { useDraftReopen } from '#/features/drafts/use-draft-reopen'
import type { TeacherCardView } from './actions'
import {
  addTeacherCompetence,
  removeTeacherCompetence,
  saveTeacherCompetence,
} from './server'
import { day, kindWord, refusalText, teacherFieldError } from './words'

// "Kompetanse" (spec 0013, AC-11): current rows first, expired ones under "Utløpt", each with
// its own "Endre" and "Fjern" for the leader. The dialogs stay open on a refusal, with its words
// beside the form, and close on success after the page reloads.

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

type Open =
  | { readonly kind: 'add' }
  | { readonly kind: 'edit'; readonly row: CompetenceRow }
  | { readonly kind: 'remove'; readonly row: CompetenceRow }

export function CompetenceSection({
  schoolSlug,
  card,
}: {
  readonly schoolSlug: string
  readonly card: TeacherCardView
}) {
  const [open, setOpen] = useState<Open | undefined>()
  // A new key per opening, so a dialog starts from its row without a flash while it closes.
  const [key, setKey] = useState(0)
  const editable = card.editable.competences
  const start = (next: Open) => {
    setKey((k) => k + 1)
    setOpen(next)
  }
  const close = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined)
  }
  const { current, expired } = card.competences
  // A competence dialog with a draft opens again after a reload (spec 0040, AC-4).
  useDraftReopen(
    `${draftKeys.teacherDialogs(card.memberId)}competence:`,
    ([id]) => {
      const row = [...current, ...expired].find((r) => r.id === id)
      if (id === 'new') start({ kind: 'add' })
      else if (row) start({ kind: 'edit', row })
      else return false
      return true
    },
    editable,
  )
  const list = (rows: readonly CompetenceRow[]) => (
    <ul className="flex flex-col divide-y divide-border border-y border-border">
      {rows.map((row) => (
        <li key={row.id}>
          <CompetenceItem
            row={row}
            editable={editable}
            onEdit={() => start({ kind: 'edit', row })}
            onRemove={() => start({ kind: 'remove', row })}
          />
        </li>
      ))}
    </ul>
  )
  return (
    <SectionBlock
      id="kompetanse"
      title={m.teachers_competence_heading()}
      action={
        editable ? (
          <Button variant="ghost" onClick={() => start({ kind: 'add' })}>
            {m.teachers_competence_add()}
          </Button>
        ) : undefined
      }
    >
      {current.length === 0 && expired.length === 0 ? (
        <p className="text-text-muted">{m.teachers_competence_empty()}</p>
      ) : null}
      {current.length > 0 ? list(current) : null}
      {expired.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-semibold">{m.teachers_competence_expired()}</h3>
          {list(expired)}
        </div>
      ) : null}
      {editable && open?.kind !== 'remove' ? (
        <CompetenceDialog
          key={key}
          schoolSlug={schoolSlug}
          memberId={card.memberId}
          today={card.today}
          row={open?.kind === 'edit' ? open.row : undefined}
          open={open !== undefined}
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
    </SectionBlock>
  )
}

function CompetenceItem({
  row,
  editable,
  onEdit,
  onRemove,
}: {
  readonly row: CompetenceRow
  readonly editable: boolean
  readonly onEdit: () => void
  readonly onRemove: () => void
}) {
  const kind = kindWord(row.kind)
  const period = [
    m.teachers_competence_from({ date: day(row.validFrom) }),
    row.validTo
      ? m.teachers_competence_to({ date: day(row.validTo) })
      : m.teachers_competence_permanent(),
  ].join(' · ')
  return (
    // The text keeps at least 15rem and the buttons wrap below it, so a narrow card in the split
    // view never squeezes the text to one letter per line.
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-60 flex-1 flex-col gap-1">
        <p className="font-medium">{kind}</p>
        {row.description ? <p>{row.description}</p> : null}
        {row.issuer ? (
          <p className="text-sm text-text-muted">{row.issuer}</p>
        ) : null}
        <p className="text-sm text-text-muted">{period}</p>
        {row.note ? <p className="text-sm">{row.note}</p> : null}
      </div>
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            aria-label={m.teachers_competence_edit_label({ kind })}
            onClick={onEdit}
          >
            {m.teachers_competence_edit()}
          </Button>
          <Button
            variant="secondary"
            aria-label={m.teachers_competence_remove_label({ kind })}
            onClick={onRemove}
          >
            {m.teachers_competence_remove()}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

// Runs one save and answers whether it went through; a refusal's words land in `failure`.
// On a stale answer `onStale` lets a brought back draft save against the newest version next
// (spec 0040, AC-6), and the page takes that version.
function useSubmit(
  onOpenChange: (open: boolean) => void,
  onStale?: () => void,
) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  async function run(send: () => Promise<Answer>) {
    setFailure(undefined)
    const answer = await send().catch(() => undefined)
    if (!answer) {
      setFailure(m.admin_failed())
      return
    }
    if (!answer.ok) {
      setFailure(refusalText(answer.error))
      if (answer.error === 'stale' && onStale) {
        onStale()
        await router.invalidate()
      }
      return
    }
    await router.invalidate()
    onOpenChange(false)
  }
  return { failure, run }
}

// "Legg til kompetanse" and "Endre" (AC-11).
function CompetenceDialog({
  schoolSlug,
  memberId,
  today,
  row,
  open,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly memberId: string
  readonly today: string
  readonly row: CompetenceRow | undefined
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, run } = useSubmit(onOpenChange, () => draft.againstNewest())
  const defaults: z.input<typeof teacherCompetenceFields> = {
    kind: row?.kind ?? 'teacher_training',
    description: row?.description ?? '',
    issuer: row?.issuer ?? '',
    validFrom: row?.validFrom ?? '',
    validTo: row?.validTo ?? '',
    note: row?.note ?? '',
  }
  const form = useForm({
    defaultValues: defaults,
    validators: { onSubmit: teacherCompetenceFields },
    onSubmit: ({ value }) =>
      run(() =>
        row
          ? saveTeacherCompetence({
              data: {
                ...value,
                slug: schoolSlug,
                id: row.id,
                version: draft.base() ?? row.version,
              },
            })
          : addTeacherCompetence({
              data: { ...value, slug: schoolSlug, memberId },
            }),
      ),
  })
  // Kept while it is open, with the version it was read at (spec 0040).
  const draft = useDraft<number | undefined>({
    formKey: draftKeys.teacherDialog(memberId, 'competence', row?.id),
    form,
    base: row?.version,
    enabled: open,
  })
  const text = (
    name: 'description' | 'issuer',
    label: string,
    maxLength: number,
  ) => (
    <form.Field name={name}>
      {(field) => (
        <Field
          label={label}
          error={teacherFieldError(field.name, field.state.meta.errors)}
        >
          <Input
            name={field.name}
            autoComplete="off"
            maxLength={maxLength}
            value={field.state.value ?? ''}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        </Field>
      )}
    </form.Field>
  )
  const date = (
    name: 'validFrom' | 'validTo',
    label: string,
    required: boolean,
  ) => (
    <form.Field name={name}>
      {(field) => (
        <Field
          label={label}
          required={required}
          error={teacherFieldError(field.name, field.state.meta.errors)}
        >
          <Input
            type="date"
            name={field.name}
            min={earliestCardDay}
            max={name === 'validFrom' ? today : latestCardDay(today)}
            value={field.state.value ?? ''}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        </Field>
      )}
    </form.Field>
  )
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        row
          ? m.teachers_competence_edit_title()
          : m.teachers_competence_add_title()
      }
      holdsUnsavedInput
    >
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
        <form.Field name="kind">
          {(field) => (
            <Field label={m.teachers_field_kind()} required>
              <Select
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) =>
                  field.handleChange(e.target.value as CompetenceKind)
                }
              >
                {competenceKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {kindWord(kind)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form.Field>
        {text('description', m.teachers_field_description(), 200)}
        {text('issuer', m.teachers_field_issuer(), 120)}
        {date('validFrom', m.teachers_field_valid_from(), true)}
        {date('validTo', m.teachers_field_valid_to(), false)}
        <form.Field name="note">
          {(field) => (
            <Field
              label={m.teachers_field_note()}
              hint={m.teachers_field_note_hint()}
              error={teacherFieldError(field.name, field.state.meta.errors)}
            >
              <Textarea
                name={field.name}
                maxLength={500}
                rows={3}
                value={field.state.value ?? ''}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={submitting}>
                {m.teachers_competence_save()}
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                {m.teachers_cancel()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
    </Dialog>
  )
}

// "Fjern" (AC-11): only for a row registered by mistake.
function RemoveDialog({
  schoolSlug,
  row,
  onOpenChange,
}: {
  readonly schoolSlug: string
  readonly row: CompetenceRow
  readonly onOpenChange: (open: boolean) => void
}) {
  const { failure, run } = useSubmit(onOpenChange)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={m.teachers_competence_remove_title()}
      description={m.teachers_competence_remove_body()}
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
            onClick={async () => {
              setBusy(true)
              await run(() =>
                removeTeacherCompetence({
                  data: { slug: schoolSlug, id: row.id, version: row.version },
                }),
              )
              setBusy(false)
            }}
          >
            {m.teachers_competence_remove()}
          </Button>
        </>
      }
    >
      <p className="font-medium">{kindWord(row.kind)}</p>
      <InlineStatus tone="danger">{failure}</InlineStatus>
    </Dialog>
  )
}
