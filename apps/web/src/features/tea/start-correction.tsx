import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Textarea } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import type { CaseMove, CasePageData } from '#/features/cases/actions'
import { caseErrorText, moveLabel } from '#/features/cases/case-words'
import { startTeaCorrection } from './server'

// What a refused start shows: the words of a rule the server checked, else "try again".
const explained: readonly string[] = [
  'member_not_found',
  'reason_required',
  'triage_not_tea',
  'forbidden',
  'stale',
  'invalid_transition',
  'case_frozen',
]

// "Start retting" and "Send tilbake til retting" (spec 0035, AC-2): a leader or the owner names
// who fixes it in TSK, and the case moves to `correcting` with that one corrector in a single
// save. Back from "Til faglig leder" it asks why. Shown in place of the plain move to `correcting`.
export function StartCorrectionButton({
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
  const correctors = page.teaCorrectors
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState('')
  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const label = moveLabel(page, move)
  const sendsBack = page.step === 'verifying'

  function openDialog() {
    setChoice(correctors?.startWith ?? '')
    setReason('')
    setMissing(false)
    setFailure(undefined)
    setOpen(true)
  }

  async function confirm() {
    setFailure(undefined)
    const why = reason.trim()
    if (!choice || (move.needsReason && !why)) {
      setMissing(true)
      return
    }
    setBusy(true)
    try {
      const answer = await startTeaCorrection({
        data: {
          slug: schoolSlug,
          caseId: page.caseId,
          seenEventId: page.seenEventId,
          expectedVersion: page.version,
          correctorMemberId: choice,
          ...(move.needsReason ? { reason: why } : {}),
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
      toast({
        title: sendsBack
          ? m.tea_correction_sent_back()
          : m.tea_correction_started(),
      })
      await router.invalidate()
    } catch {
      setFailure(m.case_error_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant={primary ? 'primary' : 'secondary'} onClick={openDialog}>
        {label}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={
          sendsBack ? m.tea_send_back_description() : m.tea_start_description()
        }
        holdsUnsavedInput={reason.trim() !== ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {m.ui_cancel()}
            </Button>
            <Button onClick={() => void confirm()} disabled={busy}>
              {busy ? m.case_move_busy() : label}
            </Button>
          </>
        }
      >
        <Field
          label={m.tea_field_corrector()}
          hint={m.tea_hint_corrector()}
          error={missing && !choice ? m.form_error_required() : undefined}
          required
        >
          <Select
            name="corrector"
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">{m.tea_corrector_none()}</option>
            {(correctors?.options ?? []).map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </Field>
        {move.needsReason ? (
          <Field
            label={m.case_field_reason()}
            hint={m.case_field_reason_hint()}
            error={
              missing && !reason.trim() ? m.form_error_required() : undefined
            }
            required
          >
            <Textarea
              name="reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        ) : null}
        <InlineStatus tone="danger">{failure}</InlineStatus>
      </Dialog>
    </>
  )
}
