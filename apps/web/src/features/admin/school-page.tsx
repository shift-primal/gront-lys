import { inviteLeaderForm } from '@gront-lys/core/platform'
import type { AdminSchool } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { toast } from '@gront-lys/ui/toast'
import { Link, useRouter } from '@tanstack/react-router'
import { type FormEvent, useId, useState } from 'react'
import { DpaInputs } from './dpa-fields'
import { checkWith, type DpaValues, dpaErrors } from './form-words'
import { LeaderLine } from './school-list'
import { RenameSection, StatusSection } from './school-running'
import {
  inviteLeader,
  recordDpa,
  resendLeaderInvite,
  withdrawLeaderInvite,
} from './server'
import {
  changedText,
  dateText,
  leaderWords,
  refusalText,
  schoolStatusWord,
} from './words'

// /admin/skoler/<id> (spec 0008, AC-6 to AC-9, AC-14): the school's facts and name, its data
// processing agreement, the first faglig leder's invite with resend and withdraw while it waits,
// and pause, resume and close. The slug and org number are not editable here.
export function SchoolAdminPage({ school }: { readonly school: AdminSchool }) {
  const status = schoolStatusWord(school.status)
  return (
    <>
      <p>
        <Link to="/admin">{m.admin_back()}</Link>
      </p>
      <PageHeader title={school.displayName} />
      <Card className="max-w-text">
        <DescriptionList
          items={[
            { term: m.admin_col_slug(), detail: school.slug },
            { term: m.admin_col_org_number(), detail: school.orgNumber },
            {
              term: m.admin_col_status(),
              detail: <Badge tone={status.tone}>{status.text}</Badge>,
            },
          ]}
        />
      </Card>
      <RenameSection school={school} />
      <DpaSection school={school} />
      <LeaderSection school={school} />
      <StatusSection school={school} />
    </>
  )
}

function DpaSection({ school }: { readonly school: AdminSchool }) {
  const router = useRouter()
  const headingId = useId()
  const [values, setValues] = useState<DpaValues>(
    school.dpa ?? { signedOn: '', agreementVersion: '', signedBy: '' },
  )
  const [errors, setErrors] = useState<
    Partial<Record<keyof DpaValues, string>>
  >({})
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const closed = school.status === 'closed'

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(undefined)
    const found = dpaErrors(values, { optional: false })
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    setBusy(true)
    try {
      const answer = await recordDpa({
        data: { ...values, schoolId: school.id, version: school.version },
      })
      if (!answer.ok) {
        const changed = changedText(answer.error)
        if (answer.error === 'date_in_future') {
          setErrors({ signedOn: refusalText(answer.error) })
        } else setFailure(changed ?? refusalText(answer.error))
        if (changed) await router.invalidate()
        return
      }
      toast({ title: m.dpa_saved() })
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
        {m.dpa_title()}
      </h2>
      <p className="text-text-muted">
        {school.dpa
          ? m.dpa_summary({
              date: dateText(school.dpa.signedOn),
              signedBy: school.dpa.signedBy,
              version: school.dpa.agreementVersion,
            })
          : m.dpa_lead()}
      </p>
      {closed ? null : (
        <Card className="max-w-text">
          <form
            method="post"
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => void submit(event)}
          >
            <DpaInputs values={values} errors={errors} onChange={setValues} />
            <InlineStatus tone="danger">{failure}</InlineStatus>
            <div>
              <Button type="submit" disabled={busy}>
                {busy ? m.dpa_busy() : m.dpa_submit()}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </section>
  )
}

type InviteValues = {
  readonly givenName: string
  readonly familyName: string
  readonly email: string
}

const emptyInvite: InviteValues = { givenName: '', familyName: '', email: '' }

type Delivery = 'email' | 'link'

// What the last invite or resend answered: a link to copy once, or where the email was queued.
type Sent =
  | { readonly kind: 'link'; readonly link: string }
  | { readonly kind: 'emailed'; readonly email: string }

function LeaderSection({ school }: { readonly school: AdminSchool }) {
  const router = useRouter()
  const headingId = useId()
  const [values, setValues] = useState(emptyInvite)
  const [errors, setErrors] = useState<
    Partial<Record<keyof InviteValues, string>>
  >({})
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState<Delivery | undefined>()
  // The raw link lives only in this state: shown once, never stored (AC-8).
  const [sent, setSent] = useState<Sent | undefined>()
  const [keptOldName, setKeptOldName] = useState(false)
  const canInvite = school.leader.kind === 'none' && school.status !== 'closed'
  const waiting =
    school.leader.kind === 'invited' && school.status !== 'closed'
      ? school.leader
      : undefined

  // Email is the main way (spec 0009, AC-12); "Lag lenke i stedet" makes a link to copy.
  async function invite(delivery: Delivery) {
    setFailure(undefined)
    const shape = inviteLeaderForm.shape
    const found = {
      givenName: checkWith(shape.givenName, values.givenName),
      familyName: checkWith(shape.familyName, values.familyName),
      email: checkWith(shape.email, values.email),
    }
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    setBusy(delivery)
    try {
      const answer = await inviteLeader({
        data: { ...values, schoolId: school.id, delivery },
      })
      if (!answer.ok) {
        setFailure(refusalText(answer.error))
        return
      }
      setValues(emptyInvite)
      const { keptOldName: kept, ...shown } = answer.value
      setSent(shown)
      setKeptOldName(kept)
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-xl font-semibold">
        {m.leader_title()}
      </h2>
      <LeaderLine words={leaderWords(school.leader)} />
      {keptOldName ? (
        <InlineStatus tone="info" className="max-w-text">
          {m.leader_kept_old_name()}
        </InlineStatus>
      ) : null}
      {sent?.kind === 'link' ? <OnceLink link={sent.link} /> : null}
      {sent?.kind === 'emailed' ? (
        <InlineStatus tone="ok" className="max-w-text">
          {m.leader_queued({ email: sent.email })}
        </InlineStatus>
      ) : null}
      {waiting ? (
        <WaitingInvite
          schoolId={school.id}
          memberId={waiting.memberId}
          onSent={(next) => {
            setKeptOldName(false)
            setSent(next)
          }}
        />
      ) : null}
      {canInvite ? (
        <Card className="max-w-text">
          <form
            method="post"
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault()
              void invite('email')
            }}
          >
            <p className="text-text-muted">{m.leader_invite_lead()}</p>
            <Field
              label={m.leader_field_given_name()}
              error={errors.givenName}
              required
            >
              <Input
                name="givenName"
                autoComplete="off"
                maxLength={120}
                value={values.givenName}
                onChange={(e) =>
                  setValues({ ...values, givenName: e.target.value })
                }
              />
            </Field>
            <Field
              label={m.leader_field_family_name()}
              error={errors.familyName}
              required
            >
              <Input
                name="familyName"
                autoComplete="off"
                maxLength={120}
                value={values.familyName}
                onChange={(e) =>
                  setValues({ ...values, familyName: e.target.value })
                }
              />
            </Field>
            <Field label={m.leader_field_email()} error={errors.email} required>
              <Input
                name="email"
                type="email"
                autoComplete="off"
                maxLength={254}
                value={values.email}
                onChange={(e) =>
                  setValues({ ...values, email: e.target.value })
                }
              />
            </Field>
            <InlineStatus tone="info">
              {m.leader_approval_notice()}
            </InlineStatus>
            <InlineStatus tone="danger">{failure}</InlineStatus>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={busy !== undefined}>
                {busy === 'email'
                  ? m.leader_invite_email_busy()
                  : m.leader_invite_email_submit()}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy !== undefined}
                onClick={() => void invite('link')}
              >
                {busy === 'link'
                  ? m.leader_invite_busy()
                  : m.leader_invite_link_submit()}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
    </section>
  )
}

// "Send på e-post igjen", "Kopier ny lenke" and "Trekk tilbake" on a waiting invite (spec 0008,
// AC-9; spec 0009, AC-12). Each replaces what is on screen; withdrawing asks first, then drops
// any link still shown.
function WaitingInvite({
  schoolId,
  memberId,
  onSent,
}: {
  readonly schoolId: string
  readonly memberId: string
  readonly onSent: (sent: Sent | undefined) => void
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<Delivery | 'withdraw' | undefined>()
  const [confirming, setConfirming] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()

  const refused = (error: string) =>
    error === 'not_found' ? m.leader_error_gone() : refusalText(error)

  async function resend(delivery: Delivery) {
    setBusy(delivery)
    setFailure(undefined)
    try {
      const answer = await resendLeaderInvite({
        data: { schoolId, memberId, delivery },
      })
      if (!answer.ok) {
        setFailure(refused(answer.error))
        return
      }
      onSent(answer.value)
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(undefined)
    }
  }

  async function withdraw() {
    setBusy('withdraw')
    setFailure(undefined)
    try {
      const answer = await withdrawLeaderInvite({
        data: { schoolId, memberId },
      })
      setConfirming(false)
      if (!answer.ok) {
        setFailure(refused(answer.error))
        return
      }
      onSent(undefined)
      toast({ title: m.leader_withdrawn() })
      await router.invalidate()
    } catch {
      setFailure(m.admin_failed())
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <InlineStatus tone="danger">{failure}</InlineStatus>
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={busy !== undefined}
          onClick={() => void resend('email')}
        >
          {busy === 'email'
            ? m.leader_resend_email_busy()
            : m.leader_resend_email()}
        </Button>
        <Button
          variant="secondary"
          disabled={busy !== undefined}
          onClick={() => void resend('link')}
        >
          {busy === 'link'
            ? m.leader_resend_link_busy()
            : m.leader_resend_link()}
        </Button>
        <Button
          variant="secondary"
          disabled={busy !== undefined}
          onClick={() => setConfirming(true)}
        >
          {m.leader_withdraw()}
        </Button>
      </div>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={m.leader_withdraw_title()}
        description={m.leader_withdraw_text()}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              {m.ui_cancel()}
            </Button>
            <Button
              variant="danger"
              disabled={busy !== undefined}
              onClick={() => void withdraw()}
            >
              {m.leader_withdraw()}
            </Button>
          </>
        }
      />
    </div>
  )
}

// The link, once, with a copy button (AC-8). Leaving the page drops it for good.
function OnceLink({ link }: { readonly link: string }) {
  const [copyFailed, setCopyFailed] = useState(false)
  return (
    <Card className="flex max-w-text flex-col gap-4">
      <InlineStatus tone="warning">{m.leader_link_once()}</InlineStatus>
      <Field label={m.leader_link_label()}>
        <Input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
        />
      </Field>
      <InlineStatus tone="danger">
        {copyFailed ? m.leader_link_copy_failed() : undefined}
      </InlineStatus>
      <div>
        <Button
          type="button"
          onClick={() => {
            navigator.clipboard
              .writeText(link)
              .then(() => {
                setCopyFailed(false)
                toast({ title: m.leader_link_copied() })
              })
              .catch(() => setCopyFailed(true))
          }}
        >
          {m.leader_link_copy()}
        </Button>
      </div>
    </Card>
  )
}
