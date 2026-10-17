import { moveCaseFormFor } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import type { z } from 'zod'
import type { CaseMove, CasePageData } from './actions'
import {
  caseErrorText,
  controlMove,
  leftCase,
  moveLabel,
  movesTo,
} from './case-words'
import { fieldMessage } from './form-errors'
import { sectionRequiredText } from './labels'
import { moveCase } from './server'

// The id of a section on the case page, so the move dialog can point to it (spec 0018, AC-11).
export function sectionAnchor(key: string): string {
  return `del-${key}`
}

// One move from "Neste steg" with an optional note (spec 0007, AC-10). The note id is made when
// the dialog opens, so a double click writes one note; the move and the note commit together.
// What the move needs comes with it (spec 0018, AC-11): while a required section is missing the
// dialog says so and links to it in place of the move button, and a move the type wants
// explained asks why. The dialog never reads the registry.
export function MoveButton({
  page,
  schoolSlug,
  move,
  primary,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly move: CaseMove
  readonly primary: boolean
}) {
  const router = useRouter()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [noteId, setNoteId] = useState('')
  const [failure, setFailure] = useState<string | undefined>()
  // Set when the dialog closes through its link, so focus lands on the section, not the button.
  const jumpTo = useRef<string | undefined>(undefined)
  const label = moveLabel(page, move)
  const closing = movesTo(move) === 'closed'
  const missing = move.missingSection
  // "Godkjenn og lukk" or "Send tilbake" out of a follow up's control (spec 0019, AC-6).
  const control = controlMove(page, move)
  const reasonLabel =
    control === 'send_back'
      ? m.follow_up_control_send_back_reason()
      : closing && page.stage === 'new'
        ? m.case_move_close_reason()
        : m.case_field_reason()
  const warning =
    control === 'approve'
      ? m.follow_up_control_approve_warning()
      : control === 'send_back'
        ? m.follow_up_control_send_back_warning()
        : closing
          ? m.case_move_close_warning()
          : undefined
  const done =
    control === 'approve'
      ? m.follow_up_control_approved()
      : control === 'send_back'
        ? m.follow_up_control_sent_back()
        : closing
          ? m.case_moved_closed()
          : m.case_moved_handling()

  const schema = moveCaseFormFor(move.needsReason)
  const defaultValues: z.input<typeof schema> = { note: '', reason: '' }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: schema },
    onSubmit: ({ value }) => {
      const parsed = schema.parse(value)
      return confirm(parsed.note ?? '', parsed.reason)
    },
  })

  function openDialog() {
    setNoteId(crypto.randomUUID())
    form.reset()
    setFailure(undefined)
    jumpTo.current = undefined
    setOpen(true)
  }

  function goToSection(key: string) {
    jumpTo.current = sectionAnchor(key)
    setOpen(false)
  }

  async function confirm(note: string, reason: string | undefined) {
    setFailure(undefined)
    try {
      const answer = await moveCase({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          seenEventId: page.seenEventId,
          expectedVersion: page.version,
          to: move.to,
          noteId,
          note,
          reason,
        },
      })
      if (!answer.ok && !leftCase(page, move, answer.error)) {
        setFailure(
          answer.error === 'reason_required'
            ? m.form_error_required()
            : caseErrorText(answer.error),
        )
        // The page takes the newer version, so trying again goes through.
        if (answer.error === 'stale' || answer.error === 'section_required') {
          await router.invalidate()
        }
        return
      }
      setOpen(false)
      toast({ title: done })
      // A controller's move takes them off the case, which they may then no longer see; a repeat
      // of it answers `not_found` for that reason (`leftCase`).
      if (!answer.ok || !answer.value.visible) {
        await navigate({ to: '/s/$schoolSlug/innboks', params: { schoolSlug } })
        return
      }
      await router.invalidate()
    } catch {
      setFailure(m.case_error_failed())
    }
  }

  const blocked = missing ? sectionRequiredText(page.type, missing) : undefined

  return (
    <>
      <Button variant={primary ? 'primary' : 'secondary'} onClick={openDialog}>
        {label}
      </Button>
      <form.Subscribe
        selector={(s) =>
          [
            s.isSubmitting,
            (s.values.note ?? '').trim() !== '' ||
              (s.values.reason ?? '').trim() !== '',
          ] as const
        }
      >
        {([busy, dirty]) => (
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={label}
            description={blocked ? undefined : warning}
            holdsUnsavedInput={dirty}
            onClosed={() => {
              const target = jumpTo.current
              jumpTo.current = undefined
              if (target) document.getElementById(target)?.focus()
            }}
            footer={
              <>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {m.ui_cancel()}
                </Button>
                {blocked ? null : (
                  <Button
                    onClick={() => void form.handleSubmit()}
                    disabled={busy}
                  >
                    {busy ? m.case_move_busy() : label}
                  </Button>
                )}
              </>
            }
          >
            {blocked && missing ? (
              <div className="flex flex-col gap-2">
                <p>{blocked.line}</p>
                <a
                  href={`#${sectionAnchor(missing)}`}
                  onClick={(event) => {
                    event.preventDefault()
                    goToSection(missing)
                  }}
                >
                  {blocked.link}
                </a>
              </div>
            ) : (
              <>
                {move.needsReason ? (
                  <form.Field name="reason">
                    {(field) => (
                      <Field
                        label={reasonLabel}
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
                ) : null}
                <form.Field name="note">
                  {(field) => (
                    <Field
                      label={m.case_move_note()}
                      hint={m.case_move_note_hint()}
                      error={fieldMessage(field.state.meta.errors)}
                    >
                      <Textarea
                        name={field.name}
                        rows={4}
                        value={field.state.value ?? ''}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
              </>
            )}
            <InlineStatus tone="danger">{failure}</InlineStatus>
          </Dialog>
        )}
      </form.Subscribe>
    </>
  )
}
