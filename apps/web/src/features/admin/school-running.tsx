import type { AdminSchool } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { toast } from '@gront-lys/ui/toast'
import { useRouter } from '@tanstack/react-router'
import { type FormEvent, useId, useState } from 'react'
import { stepUpCancelled, useStepUp } from '#/features/account/step-up'
import { checkDisplayName } from './form-words'
import { closeSchool, pauseSchool, renameSchool, resumeSchool } from './server'
import { changedText, refusalText } from './words'

// A new display name (spec 0008, AC-6), saved against the version the page loaded. A closed
// school keeps its name, so the form is gone then.
export function RenameSection({ school }: { readonly school: AdminSchool }) {
  const router = useRouter()
  const headingId = useId()
  const [displayName, setDisplayName] = useState(school.displayName)
  const [error, setError] = useState<string | undefined>()
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  if (school.status === 'closed') return null

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(undefined)
    const found = checkDisplayName(displayName)
    setError(found)
    if (found) return
    setBusy(true)
    try {
      const answer = await renameSchool({
        data: { schoolId: school.id, version: school.version, displayName },
      })
      if (!answer.ok) {
        const changed = changedText(answer.error)
        setFailure(changed ?? refusalText(answer.error))
        // The new version comes with the reload, so the typed name saves on a second try.
        if (changed) await router.invalidate()
        return
      }
      toast({ title: m.school_renamed() })
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-xl font-semibold">
        {m.school_rename_title()}
      </h2>
      <Card className="max-w-text">
        <form
          method="post"
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => void submit(event)}
        >
          <Field label={m.school_field_name()} error={error} required>
            <Input
              name="displayName"
              autoComplete="off"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Field>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? m.school_rename_busy() : m.school_rename_submit()}
            </Button>
          </div>
        </form>
      </Card>
    </section>
  )
}

const statusLead = {
  active: m.school_status_lead_active,
  suspended: m.school_status_lead_suspended,
  closed: m.school_status_lead_closed,
} as const

// "Sett på pause", "Gjenoppta" and "Avslutt skolen" (AC-14). Closing is final, so it asks for the
// school's address typed in full; the server checks it again. All three ask "Bekreft at det er
// deg" on a session not confirmed in the last 10 minutes (spec 0014, AC-8).
export function StatusSection({ school }: { readonly school: AdminSchool }) {
  const router = useRouter()
  const headingId = useId()
  const [busy, setBusy] = useState<'status' | 'close' | undefined>()
  const [failure, setFailure] = useState<string | undefined>()
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')
  const [closeFailure, setCloseFailure] = useState<string | undefined>()
  const closed = school.status === 'closed'
  const matches = typed.trim() === school.slug
  const stepUp = useStepUp()

  async function toggle() {
    setBusy('status')
    setFailure(undefined)
    try {
      const pausing = school.status === 'active'
      const data = { schoolId: school.id }
      const answer = await stepUp.withStepUp(() =>
        pausing ? pauseSchool({ data }) : resumeSchool({ data }),
      )
      if (answer === stepUpCancelled) return
      if (!answer.ok) {
        const changed = changedText(answer.error)
        setFailure(changed ?? refusalText(answer.error))
        if (changed) await router.invalidate()
        return
      }
      toast({
        title: pausing ? m.school_paused_done() : m.school_resumed_done(),
      })
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(undefined)
    }
  }

  async function close() {
    setBusy('close')
    setCloseFailure(undefined)
    try {
      const answer = await stepUp.withStepUp(() =>
        closeSchool({ data: { schoolId: school.id, confirmSlug: typed } }),
      )
      if (answer === stepUpCancelled) return
      if (!answer.ok) {
        const changed = changedText(answer.error)
        setCloseFailure(changed ?? refusalText(answer.error))
        if (changed) await router.invalidate()
        return
      }
      setConfirming(false)
      toast({ title: m.school_closed_done() })
      await router.invalidate()
    } catch {
      setCloseFailure(m.admin_failed())
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-xl font-semibold">
        {m.school_status_title()}
      </h2>
      <p className="max-w-text text-text-muted">
        {statusLead[school.status]()}
      </p>
      {closed ? null : (
        <>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              disabled={busy !== undefined}
              onClick={() => void toggle()}
            >
              {school.status === 'active'
                ? m.school_pause()
                : m.school_resume()}
            </Button>
            <Button
              variant="danger"
              disabled={busy !== undefined}
              onClick={() => {
                setTyped('')
                setCloseFailure(undefined)
                setConfirming(true)
              }}
            >
              {m.school_close()}
            </Button>
          </div>
          <Dialog
            open={confirming}
            onOpenChange={(open) => {
              if (busy !== 'close') setConfirming(open)
            }}
            holdsUnsavedInput
            title={m.school_close_title()}
            description={m.school_close_text({ slug: school.slug })}
            footer={
              <>
                <Button
                  variant="secondary"
                  disabled={busy === 'close'}
                  onClick={() => setConfirming(false)}
                >
                  {m.ui_cancel()}
                </Button>
                <Button
                  variant="danger"
                  disabled={!matches || busy !== undefined}
                  onClick={() => void close()}
                >
                  {m.school_close()}
                </Button>
              </>
            }
          >
            <Field label={m.school_close_label()} error={closeFailure}>
              <Input
                name="confirmSlug"
                autoComplete="off"
                spellCheck={false}
                maxLength={100}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </Field>
            {confirming ? stepUp.dialog : null}
          </Dialog>
          {confirming ? null : stepUp.dialog}
        </>
      )}
    </section>
  )
}
