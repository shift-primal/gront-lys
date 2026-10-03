import { moveCaseForm } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import type { z } from 'zod'
import type { CasePageData } from './actions'
import { moveLabel, movesTo } from './case-words'
import { fieldMessage } from './form-errors'
import { moveCase } from './server'

// One move from "Neste steg" with an optional note (spec 0007, AC-10). The note id is made when
// the dialog opens, so a double click writes one note; the move and the note commit together.
export function MoveButton({
  page,
  schoolSlug,
  to,
  primary,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
  readonly to: string
  readonly primary: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [noteId, setNoteId] = useState('')
  const [failure, setFailure] = useState<string | undefined>()
  const label = moveLabel(page, to)
  const closing = movesTo(page, to) === 'closed'

  const defaultValues: z.input<typeof moveCaseForm> = { note: '' }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: moveCaseForm },
    onSubmit: ({ value }) => confirm(value.note ?? ''),
  })

  function openDialog() {
    setNoteId(crypto.randomUUID())
    form.reset()
    setFailure(undefined)
    setOpen(true)
  }

  async function confirm(note: string) {
    if (!page.seenEventId) return
    setFailure(undefined)
    try {
      const answer = await moveCase({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          seenEventId: page.seenEventId,
          expectedVersion: page.version,
          to,
          noteId,
          note,
        },
      })
      if (!answer.ok) {
        setFailure(
          answer.error === 'stale'
            ? m.case_error_stale()
            : answer.error === 'forbidden'
              ? m.case_error_forbidden()
              : m.case_error_failed(),
        )
        // The page takes the newer version, so trying again goes through.
        if (answer.error === 'stale') await router.invalidate()
        return
      }
      setOpen(false)
      toast({
        title: closing ? m.case_moved_closed() : m.case_moved_handling(),
      })
      await router.invalidate()
    } catch {
      setFailure(m.case_error_failed())
    }
  }

  return (
    <>
      <Button variant={primary ? 'primary' : 'secondary'} onClick={openDialog}>
        {label}
      </Button>
      <form.Subscribe
        selector={(s) =>
          [s.isSubmitting, (s.values.note ?? '').trim() !== ''] as const
        }
      >
        {([busy, dirty]) => (
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={label}
            description={closing ? m.case_move_close_warning() : undefined}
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
                  {busy ? m.case_move_busy() : label}
                </Button>
              </>
            }
          >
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
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field>
              )}
            </form.Field>
            <InlineStatus tone="danger">{failure}</InlineStatus>
          </Dialog>
        )}
      </form.Subscribe>
    </>
  )
}
