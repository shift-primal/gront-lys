import { moveCaseFormFor } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import type { z } from 'zod'
import type { CaseMove, CasePageData, MoveBlock } from './actions'
import {
  caseErrorText,
  controlMove,
  leftCase,
  moveLabel,
  movesTo,
} from './case-words'
import { fieldMessage } from './form-errors'
import { movedOpenLabel, sectionRequiredText } from './labels'
import { useReturnToList } from './return-to-list'
import { useCaseDialogDraft } from './section-draft'
import { moveCase } from './server'

// The id of a section on the case page, so the move dialog can point to it (spec 0018, AC-11).
export function sectionAnchor(key: string): string {
  return `del-${key}`
}

// The record's main action while the main move still needs a section written in this step: open
// that section's fold and start writing, in place of a move the dialog would only refuse. Focus
// lands on the section's first field, or its "Endre" opens it first; the fold opens when its
// anchor takes focus (`SectionAnchor` in case-page.tsx).
export function writeSection(key: string) {
  const anchor = document.getElementById(sectionAnchor(key))
  if (!anchor) return
  anchor.focus()
  let frames = 0
  let opened = false
  const next = () => {
    const field = anchor.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)',
    )
    if (field && field.offsetParent !== null) {
      // Centred, so the field never lands under the sticky action bar on a phone (usertest
      // 2026-10-24: the form opened below the fold and the tap looked like it did nothing).
      field.focus({ preventScroll: true })
      field.scrollIntoView({ block: 'center' })
      return
    }
    const edit = anchor.querySelector<HTMLElement>('[data-section-edit]')
    if (!opened && edit && edit.offsetParent !== null) {
      // Open the form, then keep looking for its first field to focus.
      edit.click()
      opened = true
    }
    if (frames++ < 20) requestAnimationFrame(next)
  }
  requestAnimationFrame(next)
}

// What the dialog says in place of the move button, and the section it links to, if any.
type BlockedText = {
  readonly line: string
  readonly link?: { readonly text: string; readonly section: string }
}

// The words for a type's `stepCheck` refusal (spec 0020, AC-7, AC-10; spec 0021, AC-7), from the
// page's data only.
function moveBlockText(page: CasePageData, block: MoveBlock): BlockedText {
  if (block === 'meeting_in_future') {
    return { line: m.case_error_meeting_in_future() }
  }
  if (block === 'hospitering_in_future') {
    return { line: m.case_error_hospitering_in_future() }
  }
  // A TEA deviation's own move rules (spec 0021, AC-7): cancel instead, or send back.
  if (block === 'triage_not_tea') {
    return { line: m.case_error_triage_not_tea() }
  }
  if (block === 'verification_failed') {
    return { line: m.case_error_verification_failed() }
  }
  const n = page.decisions?.filter((d) => d.open).length ?? 0
  return {
    line: m.case_error_decisions_open({ n }),
    link: { text: m.case_move_needs_decisions_link(), section: 'decisions' },
  }
}

// One move from "Neste steg" with an optional note (spec 0007, AC-10). The note id is made when
// the dialog opens, so a double click writes one note; the move and the note commit together.
// What the move needs comes with it (spec 0018, AC-11): while a required section is missing the
// dialog says so and links to it in place of the move button, and a move the type wants
// explained asks why. A move the type's `stepCheck` refuses (spec 0020, AC-10: open decisions, a
// meeting not held yet) says why in the same place. A section the move may skip with a reason
// (`orReason`, spec 0026 AC-5: a hospitering's joint closing) is named and linked above a required
// "why without it" field instead. The dialog never reads the registry.
type MoveBase = { readonly noteId: string; readonly version: number }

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
  const returnToList = useReturnToList(schoolSlug)
  const [open, setOpen] = useState(false)
  const [noteId, setNoteId] = useState('')
  const [failure, setFailure] = useState<string | undefined>()
  // Set when the dialog closes through its link, so focus lands on the section, not the button.
  const jumpTo = useRef<string | undefined>(undefined)
  const label = moveLabel(page, move)
  const closing = movesTo(move) === 'closed'
  const missing = move.missingSection
  const required = missing ? sectionRequiredText(page.type, missing) : undefined
  // The section may be skipped with a reason, so the move goes ahead with one.
  const skips = move.reasonForSection === true ? required : undefined
  // "Godkjenn og lukk" or "Send tilbake" out of a follow up's control (spec 0019, AC-6).
  const control = controlMove(page, move)
  const reasonLabel = skips
    ? skips.reason
    : control === 'send_back'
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
          : movedOpenLabel(page.type)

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

  // What was typed survives a reload, with the note id and the version it was typed against.
  const draft = useCaseDialogDraft<MoveBase>({
    page,
    dialog: `move:${move.to}`,
    form,
    open,
    onOpen: () => setOpen(true),
    base: { noteId, version: page.version },
    onRestore: (at) => {
      setNoteId(typeof at.noteId === 'string' ? at.noteId : crypto.randomUUID())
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
          expectedVersion: draft.base().version,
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
        // The page takes the newer version, so trying again goes through, or shows what blocks it.
        if (answer.error === 'stale') draft.againstNewest()
        if (
          answer.error === 'stale' ||
          answer.error === 'section_required' ||
          answer.error === 'decisions_open' ||
          answer.error === 'meeting_in_future' ||
          answer.error === 'hospitering_in_future' ||
          answer.error === 'triage_not_tea' ||
          answer.error === 'verification_failed'
        ) {
          await router.invalidate()
        }
        return
      }
      setOpen(false)
      toast({ title: done })
      // A controller's move takes them off the case, which they may then no longer see; a repeat
      // of it answers `not_found` for that reason (`leftCase`).
      if (!answer.ok || !answer.value.visible) {
        await returnToList()
        return
      }
      await router.invalidate()
    } catch {
      setFailure(m.case_error_failed())
    }
  }

  const blocked: BlockedText | undefined =
    required && missing && !skips
      ? {
          line: required.line,
          link: { text: required.link, section: missing },
        }
      : move.blocked
        ? moveBlockText(page, move.blocked)
        : undefined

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
            {blocked ? (
              <div className="flex flex-col gap-2">
                <p>{blocked.line}</p>
                {blocked.link ? (
                  <a
                    href={`#${sectionAnchor(blocked.link.section)}`}
                    onClick={(event) => {
                      event.preventDefault()
                      if (blocked.link) goToSection(blocked.link.section)
                    }}
                  >
                    {blocked.link.text}
                  </a>
                ) : null}
              </div>
            ) : (
              <>
                <InlineStatus tone="info">
                  {draft.restored ? m.draft_restored() : undefined}
                </InlineStatus>
                {skips && missing ? (
                  <div className="flex flex-col gap-2">
                    <p>{skips.line}</p>
                    <a
                      href={`#${sectionAnchor(missing)}`}
                      onClick={(event) => {
                        event.preventDefault()
                        goToSection(missing)
                      }}
                    >
                      {skips.link}
                    </a>
                  </div>
                ) : null}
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
