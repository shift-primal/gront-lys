import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import type { CasePageData } from './actions'
import { caseErrorText } from './case-words'
import { sendFollowUpToControl } from './server'

// What a refused send shows: the words of a rule the server checked, else "try again".
const explained: readonly string[] = [
  'controller_is_owner',
  'member_not_found',
  'forbidden',
  'stale',
  'invalid_transition',
  'case_frozen',
]

// "Send til kontroll" (spec 0019, AC-6): the owner or a leader names the "Kontrollør", any
// active member but the owner, and the follow up moves to control with that one controller in a
// single save. Shown only when the page offers it (`offered.sendToControl`).
export function SendToControlButton({
  page,
  schoolSlug,
}: {
  readonly page: CasePageData
  readonly schoolSlug: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState('')
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  if (!page.offered.sendToControl) return null
  const options = page.controllerOptions ?? []

  function openDialog() {
    setChoice('')
    setMissing(false)
    setFailure(undefined)
    setOpen(true)
  }

  async function confirm() {
    setFailure(undefined)
    if (!choice) {
      setMissing(true)
      return
    }
    setBusy(true)
    try {
      const answer = await sendFollowUpToControl({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          seenEventId: page.seenEventId,
          expectedVersion: page.version,
          controllerMemberId: choice,
        },
      })
      if (!answer.ok) {
        setFailure(
          explained.includes(answer.error)
            ? caseErrorText(answer.error)
            : m.case_error_failed(),
        )
        // The page takes the newer version, so trying again goes through.
        if (answer.error === 'stale') await router.invalidate()
        return
      }
      setOpen(false)
      toast({ title: m.follow_up_sent_to_control() })
      await router.invalidate()
    } catch {
      setFailure(m.case_error_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="primary" onClick={openDialog}>
        {m.follow_up_send_to_control()}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={m.follow_up_send_to_control()}
        description={m.follow_up_send_to_control_description()}
        holdsUnsavedInput={choice !== ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {m.ui_cancel()}
            </Button>
            <Button onClick={() => void confirm()} disabled={busy}>
              {busy ? m.case_move_busy() : m.follow_up_send_to_control()}
            </Button>
          </>
        }
      >
        <Field
          label={m.follow_up_field_controller()}
          hint={m.follow_up_hint_controller()}
          error={missing && !choice ? m.form_error_required() : undefined}
          required
        >
          <Select
            name="controller"
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">{m.follow_up_controller_none()}</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </Field>
        <InlineStatus tone="danger">{failure}</InlineStatus>
      </Dialog>
    </>
  )
}
