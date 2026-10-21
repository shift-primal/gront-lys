import type { AdminSchool } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { toast } from '@gront-lys/ui/toast'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { stepUpCancelled, useStepUp } from '#/features/account/step-up'
import { resetLeaderTwoFactor } from './server'
import { refusalText } from './words'

// Whether the school's active faglig leder has two factor on, and support's "Tilbakestill
// to-trinns" for a leader who lost both phone and recovery codes (spec 0014, AC-12): after a
// phone check, behind step up. It also removes the password, and the leader gets the reset email.
export function LeaderTwoFactor({ school }: { readonly school: AdminSchool }) {
  const router = useRouter()
  const stepUp = useStepUp()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  if (school.leader.kind !== 'active') return null
  const { twoFactorEnabled } = school.leader

  async function reset() {
    setBusy(true)
    setFailure(undefined)
    try {
      const answer = await stepUp.withStepUp(() =>
        resetLeaderTwoFactor({ data: { schoolId: school.id } }),
      )
      if (answer === stepUpCancelled) return
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        return
      }
      setConfirming(false)
      toast({ title: m.leader_reset_two_factor_done() })
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-text flex-col gap-3">
      <p className="text-text-muted">
        {twoFactorEnabled
          ? m.leader_two_factor_on()
          : m.leader_two_factor_off()}
      </p>
      {twoFactorEnabled ? (
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setFailure(undefined)
              setConfirming(true)
            }}
          >
            {m.leader_reset_two_factor()}
          </Button>
        </div>
      ) : null}
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!busy) setConfirming(open)
        }}
        title={m.leader_reset_two_factor_title()}
        description={m.leader_reset_two_factor_text()}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              {m.ui_cancel()}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void reset()}
            >
              {busy
                ? m.leader_reset_two_factor_busy()
                : m.leader_reset_two_factor()}
            </Button>
          </>
        }
      >
        <InlineStatus tone="warning">
          {m.leader_reset_two_factor_note()}
        </InlineStatus>
        <InlineStatus tone="danger">{failure}</InlineStatus>
        {confirming ? stepUp.dialog : null}
      </Dialog>
    </div>
  )
}
